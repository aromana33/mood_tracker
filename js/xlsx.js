// Минимальное чтение .xlsx в браузере без библиотек: xlsx — это zip с XML-файлами.
// Читаем центральный каталог zip, распаковываем нужные файлы через DecompressionStream
// и превращаем каждый лист в массив строк. Формулы, стили и объединённые ячейки не поддерживаются —
// для выгрузок из таблиц с датами этого хватает.

const u16 = (v, o) => v.getUint16(o, true);
const u32 = (v, o) => v.getUint32(o, true);

function readZipEntries(buf) {
  const v = new DataView(buf);
  // Конец центрального каталога ищем с конца файла (после него может быть комментарий до 64 КБ).
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (u32(v, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Это не xlsx-файл');
  const count = u16(v, eocd + 10);
  let p = u32(v, eocd + 16);
  const entries = new Map();
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (u32(v, p) !== 0x02014b50) throw new Error('Повреждённый xlsx');
    const method = u16(v, p + 10);
    const size = u32(v, p + 20);
    const nameLen = u16(v, p + 28);
    const extraLen = u16(v, p + 30);
    const commentLen = u16(v, p + 32);
    const local = u32(v, p + 42);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    entries.set(name, { method, size, local });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readEntry(buf, entry) {
  const v = new DataView(buf);
  const start = entry.local + 30 + u16(v, entry.local + 26) + u16(v, entry.local + 28);
  const data = new Uint8Array(buf, start, entry.size);
  if (entry.method === 0) return new TextDecoder().decode(data);
  if (entry.method !== 8) throw new Error('Неподдерживаемое сжатие в xlsx');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

// BOM перед <?xml> ломает разбор, а теги бывают с префиксом (x:sheet) — ищем по локальному имени.
const parseXml = (text) => new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml');
const byTag = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];

// Номер столбца из адреса ячейки: "C12" → 2.
function colIndex(ref) {
  let n = 0;
  for (const ch of ref.match(/^[A-Z]+/)[0]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Возвращает [{ name, rows }], где rows — массив строк, ячейки — строки или числа.
export async function readXlsx(buf) {
  const entries = readZipEntries(buf);
  const text = async (path) => (entries.has(path) ? readEntry(buf, entries.get(path)) : null);

  const shared = [];
  const ssText = await text('xl/sharedStrings.xml');
  if (ssText) for (const si of byTag(parseXml(ssText), 'si')) shared.push(byTag(si, 't').map((t) => t.textContent).join(''));

  const rels = new Map();
  for (const r of byTag(parseXml(await text('xl/_rels/workbook.xml.rels')), 'Relationship')) {
    const target = r.getAttribute('Target').replace(/^\/?(xl\/)?/, '');
    rels.set(r.getAttribute('Id'), `xl/${target}`);
  }

  const sheets = [];
  for (const s of byTag(parseXml(await text('xl/workbook.xml')), 'sheet')) {
    const rid = s.getAttribute('r:id') ?? s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const xml = await text(rels.get(rid));
    if (!xml) continue;
    const rows = byTag(parseXml(xml), 'row').map((row) => {
      const out = [];
      for (const c of byTag(row, 'c')) {
        const type = c.getAttribute('t');
        const v = byTag(c, 'v')[0]?.textContent;
        let value;
        if (type === 's') value = shared[Number(v)];
        else if (type === 'inlineStr') value = byTag(c, 't').map((t) => t.textContent).join('');
        else if (type === 'str' || type === 'b') value = v;
        else value = v === undefined || v === '' ? '' : Number(v);
        out[colIndex(c.getAttribute('r'))] = value;
      }
      return Array.from(out, (x) => x ?? '');
    });
    sheets.push({ name: s.getAttribute('name'), rows });
  }
  return sheets;
}
