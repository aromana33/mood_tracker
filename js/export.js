import { FIELDS, WORK_FIELDS, SLOTS, sleepMinutes, settings } from './journal.js';
// Экспорт для аналитики (CSV) и полный бэкап (JSON).

import { addDays, diffDays, today } from './dates.js';
import { ALL_TAGS, FLOW_IDS, TOPICS, canonicalTag, isEmptyDay } from './schema.js';
import { phaseOf, stats } from './cycle.js';

export const BACKUP_FORMAT = 'tracker-backup';
export const BACKUP_VERSION = 2;

function csvCell(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCSV(header, rows) {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

// Для каждого дня: номер дня цикла, длина этого цикла и сколько дней до следующих месячных.
// Если следующие месячные уже отмечены, берём фактические значения, иначе — прогноз.
function cycleInfo(days) {
  const st = stats(days);
  const starts = st.periods.map((p) => p.start);
  return (date) => {
    let i = -1;
    for (let k = 0; k < starts.length; k++) if (starts[k] <= date) i = k;
    if (i < 0) return {};
    const dayN = diffDays(starts[i], date) + 1;
    const actualNext = starts[i + 1];
    const len = actualNext ? diffDays(starts[i], actualNext) : st.cycleLen;
    const next = actualNext ?? addDays(starts[i], st.cycleLen);
    return {
      cycle_index: i + 1,
      cycle_day: dayN,
      cycle_length: len,
      cycle_length_is_actual: actualNext ? 1 : 0,
      days_to_next_period: diffDays(date, next),
      phase: phaseOf(dayN, len, st.periodLen),
    };
  };
}

const officeTags = new Set(TOPICS.work.flatMap(([,tags]) => tags.split(' ')));
officeTags.delete('stress');
officeTags.add('c_trudogolizm');
officeTags.add('work_disconnect');
function derivedValues(d) {
  if (!d) return ['', '', '', ''];
  const home = d.tags.includes('c_rabotala_iz_doma');
  const working = d.workload !== 'none' && (WORK_FIELDS.some(k => d[k]) || d.tags.some(id => officeTags.has(id)));
  // Только в аналитике. Импортированные даты цикла сами по себе не считаются заполненным дневником.
  const filled = !isEmptyDay({...d,period:null,period_auto:false,tags:d.tags.filter(id => id !== 'sex')});
  const scores = SLOTS.map(([slot]) => ({low:1,normal:2,high:3})[d['mood_'+slot]]).filter(Boolean);
  return [
    sleepMinutes(d.sleep_bedtime,d.sleep_wake_time),
    working ? (home ? 'home' : 'office') : '',
    d.libido ?? (filled ? 'none' : ''),
    scores.length === 3 ? (scores.reduce((a,b) => a+b,0)/3).toFixed(2) : '',
  ];
}

// Одна строка — один день, сплошной диапазон от первой записи до сегодня.
// Незаполненные дни тоже есть (logged=0), чтобы в анализе не путать «не было» и «не отметила».
export function daysCSV(days) {
  const header = [
    'date', 'logged', 'period', 'is_period', 'period_auto',
    'cycle_index', 'cycle_day', 'cycle_length', 'cycle_length_is_actual', 'days_to_next_period', 'phase',
    ...ALL_TAGS.map((t) => t.id),
    'appetite', 'libido', 'food_amount', 'water_glasses',
    'workouts_count', 'workout_minutes', 'workout_max_intensity', 'workout_types',
    'history_added','anxiety_any','couple_time_any',
    ...Object.keys(FIELDS), 'sleep_bedtime', 'sleep_wake_time', 'medications', 'symptom_details', 'extra_tags', 'note',
    'time_in_bed_minutes', 'work_location', 'libido_effective', 'mood_mean_1_3',
  ];
  if (!days.length) return toCSV(header, []);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const info = cycleInfo(days);
  const last = days[days.length - 1].date > today() ? days[days.length - 1].date : today();
  const rows = [];
  for (let date = days[0].date; date <= last; date = addDays(date, 1)) {
    const d = byDate.get(date);
    const c = info(date);
    const w = d?.workouts ?? [];
    rows.push([
      date, d ? 1 : 0, d?.period ?? '', d ? (FLOW_IDS.includes(d.period) ? 1 : 0) : '', d ? (d.period_auto ? 1 : 0) : '',
      c.cycle_index, c.cycle_day, c.cycle_length, c.cycle_length_is_actual, c.days_to_next_period, c.phase,
      ...ALL_TAGS.map((t) => (d ? (d.tags.includes(t.id) ? 1 : 0) : '')),
      d?.appetite ?? '', d?.libido ?? '', d?.food_amount ?? '', d ? d.water : '',
      d ? w.length : '', d ? w.reduce((s, x) => s + (Number(x.minutes) || 0), 0) : '',
      w.length ? Math.max(...w.map((x) => Number(x.intensity) || 0)) : '',
      [...new Set(w.map((x) => x.type))].join('|'),
      d && Array.isArray(d.history_added) ? d.history_added.filter(x => x && typeof x.field === "string").map(x => x.field+'='+x.value).join('|') : '',
      d ? Number(d.tags.some(id => ['anxiety','c_trevozhnost'].includes(id))) : '',
      d ? Number(d.tags.some(id => ['couple_time','home_together','date_night'].includes(id))) : '',
      ...Object.keys(FIELDS).map(key => d?.[key] ?? (key === 'alcohol_amount' && d?.tags.includes('food_alcohol') ? 'unknown' : '')),
      d?.sleep_bedtime ?? '', d?.sleep_wake_time ?? '',
      d ? JSON.stringify(d.medications || {}) : '', d ? JSON.stringify(d.symptom_details || {}) : '',
      d ? d.tags.filter(id => !ALL_TAGS.some(t => t.id === id)).join('|') : '', d?.note ?? '',
      ...derivedValues(d),
    ]);
  }
  return toCSV(header, rows);
}

export function workoutsCSV(days) {
  const header = ['date', 'type', 'minutes', 'intensity', 'feel'];
  const rows = days.flatMap((d) => d.workouts.map((w) => [d.date, w.type, w.minutes, w.intensity, w.feel]));
  return toCSV(header, rows);
}

// custom_tags — свои варианты из настроек, чтобы после переноса на другое устройство отметки не потеряли подписи.
export function backupJSON(days, customTags = []) {
  return JSON.stringify({ ...JSON.parse(localStorage.getItem('backup_extra') || '{}'), settings: settings(), format: BACKUP_FORMAT, version: BACKUP_VERSION, exported_at: new Date().toISOString(), custom_tags: customTags, days }, null, 2);
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Принимает наш бэкап или просто массив дней. Возвращает массив дней или бросает понятную ошибку.
export function parseBackup(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object') throw new Error('Неверный формат бэкапа');
  if (data.format && data.format !== BACKUP_FORMAT) throw new Error('Это не бэкап трекера');
  const days = Array.isArray(data) ? data : data.days;
  if (!Array.isArray(days)) throw new Error('В файле нет списка дней');
  const seen = new Set();
  for (const d of days) {
    if (!ISO.test(d?.date ?? '') || !Number.isFinite(Date.parse(d.date)) || new Date(d.date).toISOString().slice(0,10) !== d.date) throw new Error(`Неверная дата: ${JSON.stringify(d?.date)}`);
    if (seen.has(d.date)) throw new Error(`Повтор даты: ${d.date}`);
    seen.add(d.date);
    for (const field of ['tags','workouts']) if (field in d && !Array.isArray(d[field])) throw new Error(`Неверное поле ${field}: ${d.date}`);
    if (d.tags?.some(t => typeof t !== 'string')) throw new Error('Неверный список тегов');
    if ('note' in d && typeof d.note !== 'string') throw new Error('Неверный текст заметки');
    for (const field of ['medications','symptom_details']) if (field in d && (!d[field] || typeof d[field] !== 'object' || Array.isArray(d[field]))) throw new Error(`Неверное поле ${field}`);
    if (d.workouts?.some(w => !w || typeof w !== 'object')) throw new Error('Неверный список тренировок');
    if (Object.values(d.medications || {}).some(m => !m || typeof m !== 'object' || !Number.isFinite(m.amount) || m.amount < 0 || (m.plan != null && (!Number.isFinite(m.plan) || m.plan <= 0)))) throw new Error('Неверная запись приёма препарата');
  }
  return days;
}

// Месячные длиннее этого не бывают, а цикл — не короче. По этому порогу конец
// отличается: конец месячных или конец цикла (во втором случае он не нужен).
const MAX_PERIOD_SPAN = 14;

// Названия колонок, которые понимает импорт (без учёта регистра).
const COLS = {
  start: ['start_date', 'начало месячных'],
  end: ['end_date', 'конец месячных'],
  sex: ['sex_date', 'дата секса'],
};

// Дата из ячейки: YYYY-MM-DD строкой или число Excel (дни с 30.12.1899).
function cellDate(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v ?? '').trim();
  return ISO.test(s) ? s : null;
}

// Разбирает таблицы (листы xlsx или один CSV) в историю: месячные и даты секса.
// Таблица без нужных колонок пропускается; ошибка — только если не нашлось ничего.
export function tablesToHistory(tables) {
  const byStart = new Map();
  const sex = new Set();
  for (const rows of tables) {
    if (!rows.length) continue;
    const header = rows[0].map((h) => String(h ?? '').trim().toLowerCase());
    const col = (names) => header.findIndex((h) => names.includes(h));
    const [startCol, endCol, sexCol] = [col(COLS.start), col(COLS.end), col(COLS.sex)];
    rows.slice(1).forEach((cells, i) => {
      if (cells.every((c) => String(c ?? '').trim() === '')) return;
      if (startCol >= 0) {
        const start = cellDate(cells[startCol]);
        if (!start) throw new Error(`Строка ${i + 2}: неверная дата начала «${cells[startCol]}»`);
        const end = endCol >= 0 ? cellDate(cells[endCol]) : null;
        const span = end ? diffDays(start, end) + 1 : 0;
        byStart.set(start, { start, end: span >= 1 && span <= MAX_PERIOD_SPAN ? end : null });
      }
      if (sexCol >= 0) {
        const d = cellDate(cells[sexCol]);
        if (d) sex.add(d);
      }
    });
  }
  if (!byStart.size && !sex.size) {
    throw new Error('Не нашла колонки start_date / «Начало месячных» или sex_date / «Дата секса»');
  }
  return {
    periods: [...byStart.values()].sort((a, b) => (a.start < b.start ? -1 : 1)),
    sexDates: [...sex].sort(),
  };
}

const csvRows = (text) => text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(/[,;]/).map((c) => c.trim()));

// Дополнения хранят только предлагаемые отметки. Они не могут заменить день,
// изменить настройки или создать запись на отсутствующую дату.
const addFields = new Set([...SLOTS.flatMap(([slot]) => ['mood_'+slot,'energy_'+slot]), ...WORK_FIELDS, 'recovery']);
function readAdditions(data) {
  if (data.version !== 1 || !Array.isArray(data.items) || !data.items.length)
    throw new Error('Проверь формат дополнений');
  const seen = new Set();
  for (const item of data.items) {
    const {date,field,value,hint,review} = item || {};
    const validDate = typeof date === 'string' && ISO.test(date) && Number.isFinite(Date.parse(date))
      && new Date(date).toISOString().slice(0,10) === date;
    const validValue = typeof value === 'string' && (field === 'tag'
      ? ALL_TAGS.some(t => t.id === value)
      : addFields.has(field) && FIELDS[field][1].some(([id]) => id === value) && value !== 'none');
    if (!validDate || !validValue || typeof hint !== 'string' || typeof review !== 'boolean')
      throw new Error('Неверная дата, поле или тег в дополнениях');
    const key = date+'|'+field+(field === 'tag' ? '|'+value : '');
    if (seen.has(key)) throw new Error('Повтор отметки в дополнениях');
    seen.add(key);
  }
  return {additions:data.items};
}

export function pendingAdditions(days, items) {
  const byDate = new Map(days.map(d => [d.date,d]));
  return items.filter(({date,field,value}) => {
    const d = byDate.get(date);
    if (!d) return false;
    if (d.workload === 'none' && (WORK_FIELDS.includes(field) || (field === 'tag' && officeTags.has(value)))) return false;
    if (field !== 'tag') return d[field] == null || d[field] === '';
    return !d.tags.some(id => canonicalTag(id) === canonicalTag(value));
  });
}

export function supplementDays(days, items) {
  const byDate = new Map(days.map(d => [d.date,d]));
  const changed = new Map();
  for (const {date,field,value} of pendingAdditions(days,items)) {
    const d = changed.get(date) || structuredClone(byDate.get(date));
    if (field === 'tag') d.tags.push(value);
    else d[field] = value;
    if (!Array.isArray(d.history_added)) d.history_added = [];
    d.history_added.push({field,value});
    changed.set(date,d);
  }
  return [...changed.values()];
}


// Определяет формат файла по содержимому: JSON-бэкап или CSV с историей.
export function parseImport(text) {
  const t = text.replace(/^\uFEFF/, '').trimStart();
  if (t.startsWith('{') || t.startsWith('[')) {
    const data = JSON.parse(t);
    if (data?.format === 'tracker-additions') return readAdditions(data);
    const days = parseBackup(t);
    if (data.settings != null && (typeof data.settings !== 'object' || Array.isArray(data.settings))) throw new Error('Неверные настройки');
    if (data.settings?.section_order && (!Array.isArray(data.settings.section_order) || data.settings.section_order.some(id => typeof id !== 'string'))) throw new Error('Неверный порядок секций');
    if (data.settings?.sections && (typeof data.settings.sections !== 'object' || Array.isArray(data.settings.sections))) throw new Error('Неверные настройки карточек');
    if (data.settings?.hidden_fields != null && (!Array.isArray(data.settings.hidden_fields) ||
        data.settings.hidden_fields.some(k => typeof k !== 'string'))) throw new Error('Неверные настройки полей');
    if (data.settings?.medications && (!Array.isArray(data.settings.medications) || data.settings.medications.some(m => !m || typeof m.id !== 'string' || typeof m.name !== 'string' || (m.plan != null && (!Number.isFinite(m.plan) || m.plan <= 0))))) throw new Error('Неверные настройки препаратов');
    const extra = Array.isArray(data) ? {} : Object.fromEntries(Object.entries(data).filter(([k]) => !['days','custom_tags','format','version','exported_at','settings'].includes(k)));
    return { days, custom: Array.isArray(data.custom_tags) ? data.custom_tags : [], settings: data.settings, extra };
  }
  return tablesToHistory([csvRows(t)]);
}

// На iPhone в режиме «на экране Домой» обычное скачивание работает ненадёжно,
// поэтому сначала пробуем системное меню «Поделиться» (→ «Сохранить в Файлы»).
export async function saveFile(name, content, type) {
  const file = new File([content], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
