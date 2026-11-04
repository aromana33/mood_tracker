import * as db from './db.js';
import { addDays, diffDays, human, MONTHS, parse, toISO, today, weekday } from './dates.js';
import {
  APPETITE, AUTO_PERIOD_DAYS, FLOW_IDS, FOOD_AMOUNT, LIBIDO, PERIOD_FLOW, PERIOD_NORMAL,
  TAG_GROUPS, WORKOUT_FEEL, WORKOUT_TYPES,
} from './schema.js';
import { dayInfo, fertilityOf, forecast, position, stats } from './cycle.js';
import { backupJSON, daysCSV, parseImport, saveFile, tablesToHistory, workoutsCSV } from './export.js';
import { readXlsx } from './xlsx.js';
import { addCustom, customTags, loadCustom, mergeCustom, removeCustom } from './custom.js';

const view = document.getElementById('view');
const state = {
  tab: 'today',
  date: today(),
  calBack: 6, // сколько месяцев назад показывает календарь
  workoutForm: null, // черновик новой тренировки, пока форма открыта
  custom: { group: 'mood', label: '', icon: '' }, // форма «Свои варианты» в настройках
};

// Быстрый выбор иконки для своего варианта; можно вписать и любой другой эмодзи.
const EMOJI = ['😌', '😊', '🥰', '😤', '😶', '🥱', '🫠', '🤒', '🤧', '🌡️', '💊', '🧠', '💤', '🌙', '☀️', '🔥', '💧', '🍰', '🥤', '🥦', '🧘‍♀️', '❤️', '✨', '⭐️'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const labelOf = (list, id) => list.find((x) => x.id === id)?.label ?? id;
const isFlow = (day) => FLOW_IDS.includes(day?.period);
const SEX_TAGS = ['sex', 'sex_protected', 'sex_unprotected'];
const hadSex = (day) => !!day?.tags.some((t) => SEX_TAGS.includes(t));
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-8-5-8-11.2A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8C20 16 12 21 12 21z"/></svg>';

// Оформление даты в стиле Flo: класс (месячные, прогноз, овуляция, фертильные дни),
// номер дня цикла (у месячных, прогноза и овуляции — бейджем) и метка снизу (сердце — секс, точка — есть запись).
function dateLook(date, d, st, fc, t) {
  const info = dayInfo(date, st, t);
  const cls = [];
  if (isFlow(d)) cls.push('period');
  else if (date > t && fc.period.has(date)) cls.push('predicted');
  else {
    const f = fertilityOf(info);
    if (f) cls.push(f);
  }
  if (d?.period_auto) cls.push('auto');
  if (date === t) cls.push('today');
  const badge = cls.some((c) => ['period', 'predicted', 'ovulation'].includes(c));
  const cd = info ? `<span class="cd ${badge ? 'badge' : ''}">${info.dayN}</span>` : '';
  const mark = hadSex(d) ? `<i class="mark heart">${HEART}</i>` : d && !isFlow(d) ? '<i class="mark dot"></i>' : '<i class="mark"></i>';
  return { cls, cd, mark };
}

function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
// Неразрывный пробел: «3 дня» не разрывается между строками.
const daysWord = (n) => `${n}\u00a0${plural(n, 'день', 'дня', 'дней')}`;

function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), 2200);
}

// Контурные иконки для шапки и быстрых кнопок.
const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  calendar: svg('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
};

// ---------- Сегодня ----------

// Тона чипов чередуются сверху вниз, чтобы соседние секции различались.
const GROUP_TONE = { mood: 'tone-3', body: 'tone-2', sex: 'tone-1', food: 'tone-3' };
const WEEK_LETTERS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function chip({ id, label, icon }, on, act, extra = '') {
  return `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-val="${id}" ${extra}>${icon ? `<span class="ci">${icon}</span>` : ''}${esc(label)}</button>`;
}

// Варианты с одним значением на день (аппетит, желание, сколько съела).
function choiceChips(field, options, value) {
  return `<div class="chips">${options.map((o) => chip(o, value === o.id, 'choice', `data-field="${field}"`)).join('')}</div>`;
}

function segmented(name, options, value) {
  return `<div class="seg" data-seg="${name}">${options
    .map((o) => `<button data-val="${o.id}" class="${o.id === value ? 'on' : ''}">${o.icon ? `${o.icon} ` : ''}${esc(o.label)}</button>`)
    .join('')}</div>`;
}

function topBar() {
  const isToday = state.date === today();
  return `<header class="top">
    <div>
      <div class="top-title">${isToday ? 'Сегодня' : human(state.date)}</div>
      <div class="muted small">${isToday ? `${human(state.date)}, ` : ''}${weekday(state.date)}
        ${isToday ? '' : ' · <button class="link-inline" data-act="to-today">к сегодня</button>'}</div>
    </div>
    <button class="icon-btn" data-act="open-cal" aria-label="Календарь">${ICON.calendar}</button>
  </header>`;
}

// Неделя, в которой выбранный день. Прошлые дни можно выбрать, будущие — только посмотреть прогноз
// (кроме автоматически продлённых месячных: их можно открыть и отменить).
function weekStrip(st, fc, byDate) {
  const t = today();
  const monday = addDays(state.date, -((parse(state.date).getDay() + 6) % 7));
  const cells = WEEK_LETTERS.map((letter, i) => {
    const date = addDays(monday, i);
    const d = byDate.get(date);
    const { cls, cd, mark } = dateLook(date, d, st, fc, t);
    if (date === state.date) cls.push('selected');
    return `<button class="day-cell wd ${cls.join(' ')}" ${date > t && !d ? 'disabled' : `data-act="pick" data-date="${date}"`}>
      <span class="wd-name">${date === t ? 'сегодня' : letter}</span>
      <span class="num">${cd}${parse(date).getDate()}</span>${mark}
    </button>`;
  }).join('');
  const canNext = addDays(monday, 7) <= t;
  return `<div class="week">
    <button class="wk-nav" data-act="week" data-val="-7" aria-label="Прошлая неделя">‹</button>
    ${cells}
    <button class="wk-nav" data-act="week" data-val="7" aria-label="Следующая неделя" ${canNext ? '' : 'disabled'}>›</button>
  </div>`;
}

// Круг цикла: одна дорожка. Пройденная часть цикла (с 1-го дня до сегодня) темнее,
// поверх — месячные, фертильное окно и точка овуляции; на сегодняшнем дне — пузырь «День N».
const RING = { size: 300, r: 128, w: 18 };

function ringPoint(n, L, radius) {
  const angle = ((n - 1) / L) * 2 * Math.PI - Math.PI / 2;
  const c = RING.size / 2;
  return [c + radius * Math.cos(angle), c + radius * Math.sin(angle)];
}

// Дуга с дня a по день b включительно; скруглённые концы не вылезают за границы дней.
function ringArc(a, b, L, color) {
  const { size, r, w } = RING;
  const c = size / 2;
  const C = 2 * Math.PI * r;
  const len = ((b - a + 1) / L) * C;
  const offset = ((a - 1) / L) * C;
  return `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"
    stroke-dasharray="${Math.max(len - w, 0.1)} ${C}" stroke-dashoffset="${-offset - w / 2}" transform="rotate(-90 ${c} ${c})"/>`;
}

function cycleRing(st, pos) {
  const { size, r, w } = RING;
  const c = size / 2;
  const L = st.cycleLen;
  const ovu = L - 14;
  const pct = ([x, y]) => `left:${(x / size) * 100}%;top:${(y / size) * 100}%`;
  const [ox, oy] = ringPoint(ovu + 0.5, L, r);
  const n = pos ? Math.min(pos.dayN, L) : 0;
  const day = pos ? `<div class="ring-day" style="${pct(ringPoint(n + 0.5, L, r))}"><span>День</span><b>${pos.dayN}</b></div>` : '';
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--ring-soft)" stroke-width="${w}"/>
      ${pos ? ringArc(1, n, L, 'var(--ring-passed)') : ''}
      ${ringArc(1, st.periodLen, L, 'var(--t1)')}
      ${ringArc(ovu - 5, ovu + 1, L, 'var(--t2-bg)')}
      <circle cx="${ox}" cy="${oy}" r="${w / 2 - 1}" fill="var(--t2)"/>
    </svg>${day}`;
}

function hero(st, day) {
  const pos = position(state.date, st);
  const isToday = state.date === today();
  let main;
  if (!pos) main = 'Отметь первый день месячных';
  else if (isFlow(day)) main = `Месячные: день ${pos.dayN}`;
  else if (pos.late) main = `Месячные опаздывают на ${daysWord(pos.dayN - st.cycleLen)}`;
  else if (pos.daysToNext === 0) main = 'Месячные ожидаются сегодня';
  else main = `Месячные через ${daysWord(pos.daysToNext)}`;
  const sub = pos ? '' : 'Или импортируй историю в настройках';
  const next = pos && !pos.late
    ? `<p class="hero-next">Следующие месячные: ${human(pos.nextStart)}${st.spread ? ` ± ${st.spread} дн.` : ''}</p>` : '';
  const hint = pos && !st.reliable ? '<p class="muted small center">Пока циклов меньше двух, считаю по 28 дням.</p>' : '';
  return `<section class="hero">
    <div class="ring-wrap">${cycleRing(st, pos)}
      <div class="ring-text">
        <div class="rt-date">${isToday ? 'Сегодня, ' : ''}${human(state.date)}</div>
        <div class="rt-main">${main}</div>
        ${sub ? `<div class="rt-sub">${sub}</div>` : ''}
      </div>
    </div>${next}${hint}
  </section>`;
}

function periodCard(day) {
  const on = isFlow(day);
  const toggle = on
    ? `${chip({ id: 'on', label: 'Месячные идут' }, true, 'noop')}${chip({ id: 'off', label: 'Месячных нет' }, false, 'period-off')}`
    : chip({ id: 'on', label: 'Отметить месячные' }, false, 'toggle-period');
  const flow = on
    ? `<div class="label">Сколько выделений</div><div class="chips">${PERIOD_FLOW.map((o) => chip(o, day.period === o.id, 'flow')).join('')}</div>`
    : '';
  const auto = day.period_auto ? '<p class="muted small">Продлено автоматически. Если месячных нет, нажми «Месячных нет».</p>' : '';
  return `<section class="card tone-1" id="sec-period">
    <h2>Месячные</h2>
    <div class="chips">${toggle}</div>${flow}${auto}
  </section>`;
}

function tagSection(g, day) {
  const shown = g.tags.filter((t) => !t.hidden || day.tags.includes(t.id));
  const chips = `<div class="chips">${shown.map((t) => chip(t, day.tags.includes(t.id), 'tag')).join('')}</div>`;
  let body = chips;
  if (g.id === 'body') body += `<div class="label">Аппетит</div>${choiceChips('appetite', APPETITE, day.appetite)}`;
  if (g.id === 'sex') body += `<div class="label">Желание</div>${choiceChips('libido', LIBIDO, day.libido)}`;
  if (g.id === 'food') {
    body = `${choiceChips('food_amount', FOOD_AMOUNT, day.food_amount)}<div class="label">Было сегодня</div>${chips}
      <div class="water"><span>💧 Вода, стаканы</span>
        <button class="round" data-act="water" data-val="-1" aria-label="Меньше">−</button>
        <b>${day.water}</b>
        <button class="round" data-act="water" data-val="1" aria-label="Больше">+</button></div>`;
  }
  return `<section class="card ${GROUP_TONE[g.id]}" id="sec-${g.id}"><h2>${g.title}</h2>${body}</section>`;
}

function workoutsBlock(day) {
  const list = day.workouts
    .map(
      (w, i) => `<li class="row">
        <span>${WORKOUT_TYPES.find((x) => x.id === w.type)?.icon ?? ''} <b>${esc(labelOf(WORKOUT_TYPES, w.type))}</b> · ${w.minutes} мин · ${w.intensity}/5 · ${esc(labelOf(WORKOUT_FEEL, w.feel))}</span>
        <button class="icon-btn small" data-act="del-workout" data-i="${i}" aria-label="Удалить">✕</button>
      </li>`,
    )
    .join('');
  const f = state.workoutForm;
  const form = f
    ? `<div class="workout-form">
        ${segmented('w-type', WORKOUT_TYPES, f.type)}
        <div class="minutes">
          <input id="w-min" type="number" inputmode="numeric" min="1" max="600" value="${f.minutes}" aria-label="Минуты">
          <span class="muted">мин</span>
          ${[20, 30, 45, 60].map((m) => `<button class="chip small" data-act="w-min" data-val="${m}">${m}</button>`).join('')}
        </div>
        <div class="label">Интенсивность</div>
        ${segmented('w-int', [1, 2, 3, 4, 5].map((n) => ({ id: String(n), label: n })), String(f.intensity))}
        <div class="label">Как шло</div>
        ${segmented('w-feel', WORKOUT_FEEL, f.feel)}
        <div class="actions">
          <button class="btn ghost" data-act="w-cancel">Отмена</button>
          <button class="btn" data-act="w-save">Сохранить</button>
        </div>
      </div>`
    : `<button class="btn add" data-act="w-open">+ Тренировка</button>`;
  return `<ul class="list">${list}</ul>${form}`;
}

function renderToday() {
  const days = db.all();
  const st = stats(days);
  const fc = forecast(st, today());
  const byDate = new Map(days.map((d) => [d.date, d]));
  const day = db.get(state.date);

  view.innerHTML = `
    ${topBar()}
    ${weekStrip(st, fc, byDate)}
    ${hero(st, day)}
    ${periodCard(day)}
    ${TAG_GROUPS.map((g) => tagSection(g, day)).join('')}
    <section class="card tone-2">
      <h2>Тренировки</h2>
      ${workoutsBlock(day)}
    </section>
    <section class="card">
      <h2>Заметка</h2>
      <textarea id="note" rows="3" placeholder="Необязательно">${esc(day.note)}</textarea>
    </section>`;
}

async function updateDay(fn, rerender = true, date = state.date) {
  const day = db.get(date);
  fn(day);
  await db.put(day);
  if (rerender) render();
}

function onSegment(name, val) {
  const f = state.workoutForm;
  if (name === 'w-type') f.type = val;
  if (name === 'w-int') f.intensity = Number(val);
  if (name === 'w-feel') f.feel = val;
  render();
}

function readMinutes() {
  const el = document.getElementById('w-min');
  if (el) state.workoutForm.minutes = Number(el.value) || 0;
}

const selectDate = (date) => { state.date = date; state.workoutForm = null; render(); };

// Отметка месячных. Если это начало (в предыдущие дни месячных не было), следующие
// AUTO_PERIOD_DAYS дней тоже отмечаются — с пометкой period_auto, их можно снять по одному.
async function periodOn(date) {
  const day = db.get(date);
  day.period = PERIOD_NORMAL;
  day.period_auto = false;
  const changed = [day];
  const continues = [1, 2, 3].some((k) => isFlow(db.get(addDays(date, -k))));
  if (!continues) {
    for (let k = 1; k <= AUTO_PERIOD_DAYS; k++) {
      const next = db.get(addDays(date, k));
      if (isFlow(next)) break; // дальше месячные уже отмечены
      if (next.period) continue; // мажущие и т.п. не перезаписываем
      next.period = PERIOD_NORMAL;
      next.period_auto = true;
      changed.push(next);
    }
  }
  await db.putMany(changed);
  render();
}

// «Месячных нет» в этот день: снимаем отметку и автоматически продлённые дни после него —
// раз сегодня месячных нет, завтрашний автопрогноз тоже неверен. Отмеченные вручную дни остаются.
async function periodOff(date) {
  const clear = (d) => { d.period = null; d.period_auto = false; return d; };
  await db.put(clear(db.get(date)));
  for (let k = 1; k <= AUTO_PERIOD_DAYS + 1; k++) {
    const next = db.get(addDays(date, k));
    if (!(isFlow(next) && next.period_auto)) break;
    await db.put(clear(next));
  }
  render();
}

const actions = {
  pick: (el) => selectDate(el.dataset.date),
  week: (el) => {
    const next = addDays(state.date, Number(el.dataset.val));
    selectDate(next > today() ? today() : next);
  },
  'to-today': () => selectDate(today()),
  'open-cal': () => setTab('calendar'),
  jump: (el) => document.getElementById(el.dataset.val)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
  tag: (el) => updateDay((d) => {
    const id = el.dataset.val;
    d.tags = d.tags.includes(id) ? d.tags.filter((t) => t !== id) : [...d.tags, id];
    // Уточнила защиту — импортированная отметка «секс без уточнения» больше не нужна.
    if (id === 'sex_protected' || id === 'sex_unprotected') d.tags = d.tags.filter((t) => t !== 'sex' || !d.tags.includes(id));
  }),
  choice: (el) => updateDay((d) => {
    const { field, val } = el.dataset;
    d[field] = d[field] === val ? null : val;
  }),
  'toggle-period': () => (isFlow(db.get(state.date)) ? periodOff(state.date) : periodOn(state.date)),
  'period-off': () => periodOff(state.date),
  noop: () => {},
  flow: (el) => updateDay((d) => {
    d.period = d.period === el.dataset.val ? PERIOD_NORMAL : el.dataset.val;
    d.period_auto = false;
  }),
  'go-settings': () => setTab('settings'),
  water: (el) => updateDay((d) => (d.water = Math.max(0, d.water + Number(el.dataset.val)))),
  'w-open': () => { state.workoutForm = { type: 'strength', minutes: 45, intensity: 3, feel: 'ok' }; render(); },
  'w-cancel': () => { state.workoutForm = null; render(); },
  'w-min': (el) => { state.workoutForm.minutes = Number(el.dataset.val); render(); },
  'w-save': () => {
    readMinutes();
    const w = state.workoutForm;
    if (!(w.minutes > 0)) return toast('Укажи длительность');
    state.workoutForm = null;
    updateDay((d) => d.workouts.push(w));
  },
  'del-workout': (el) => updateDay((d) => d.workouts.splice(Number(el.dataset.i), 1)),
  'cal-day': (el) => { state.date = el.dataset.date; state.workoutForm = null; setTab('today'); },
  'export-days': () => saveFile(`tracker-days-${today()}.csv`, daysCSV(db.all()), 'text/csv'),
  'export-workouts': () => saveFile(`tracker-workouts-${today()}.csv`, workoutsCSV(db.all()), 'text/csv'),
  'export-json': () => saveFile(`tracker-backup-${today()}.json`, backupJSON(db.all(), customTags()), 'application/json'),
  'custom-group': (el) => { readCustomForm(); state.custom.group = el.dataset.val; render(); },
  'custom-emoji': (el) => { const input = document.getElementById('c-icon'); input.value = el.dataset.val; state.custom.icon = el.dataset.val; },
  'custom-add': () => {
    readCustomForm();
    const { group, label, icon } = state.custom;
    if (!label.trim()) return toast('Напиши название');
    addCustom(group, label, icon);
    state.custom = { group, label: '', icon: '' };
    render();
    toast(`Добавлено в «${TAG_GROUPS.find((g) => g.id === group).title}»`);
  },
  'custom-del': (el) => {
    const t = customTags().find((x) => x.id === el.dataset.val);
    if (!t || !confirm(`Удалить «${t.label}»? Отметки в прошлых днях останутся в данных, но вариант пропадёт из списка и из CSV.`)) return;
    removeCustom(t.id);
    render();
  },
  import: () => document.getElementById('import-file').click(),
  theme: (el) => { applyTheme(el.dataset.val); render(); },
};

// ---------- Календарь ----------

function shiftMonth(ym, n) {
  const d = parse(`${ym}-01`);
  d.setMonth(d.getMonth() + n);
  return toISO(d).slice(0, 7);
}

function monthGrid(ym, byDate, st, fc, t) {
  const first = `${ym}-01`;
  const lead = (parse(first).getDay() + 6) % 7; // понедельник — первый
  const total = diffDays(first, `${shiftMonth(ym, 1)}-01`);
  let cells = '<div></div>'.repeat(lead);
  for (let i = 0; i < total; i++) {
    const date = addDays(first, i);
    const d = byDate.get(date);
    const { cls, cd, mark } = dateLook(date, d, st, fc, t);
    if (date > t) cls.push('future');
    cells += `<button class="day-cell ${cls.join(' ')}" ${date > t && !d ? 'disabled' : `data-act="cal-day" data-date="${date}"`}>
      <span class="num">${cd}${i + 1}</span>${mark}</button>`;
  }
  const [y, m] = ym.split('-').map(Number);
  return `<section class="card month" id="m-${ym}">
    <h2>${MONTHS[m - 1]} ${y}</h2>
    <div class="cal-grid">${cells}</div>
  </section>`;
}

function renderCalendar() {
  const days = db.all();
  const st = stats(days);
  const t = today();
  const fc = forecast(st, t);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cur = t.slice(0, 7);
  // Листать назад можно до первой записи (или на два года, если записей нет).
  const earliest = days.length ? days[0].date.slice(0, 7) : shiftMonth(cur, -24);
  const months = [];
  for (let k = -state.calBack; k <= 3; k++) {
    const ym = shiftMonth(cur, k);
    if (ym >= earliest || k >= 0) months.push(ym);
  }
  const recent = st.lengths.slice(-6);
  view.innerHTML = `
    <header class="top"><div class="top-title">Календарь</div></header>
    <div class="cal-sticky">
      <div class="cal-grid wd">${WEEK_LETTERS.map((w) => `<div>${w}</div>`).join('')}</div>
      <div class="legend">
        <span><i class="sw period"></i>Месячные</span>
        <span><i class="sw predicted"></i>Прогноз</span>
        <span><i class="sw fertile"></i>Фертильное окно</span>
        <span><i class="sw ovulation"></i>Овуляция</span>
        <span><i class="sw heart">${HEART}</i>Секс</span>
      </div>
    </div>
    ${st.periods.length ? '' : `<section class="card tone-1">
      <h2>Месячных пока нет</h2>
      <p class="muted small">В этом браузере ещё нет отмеченных месячных. Каждый браузер и телефон хранят записи
      отдельно, поэтому историю нужно импортировать здесь: «Настройки» → «Импорт» → таблица из Flo (.xlsx или .csv).</p>
      <button class="btn" data-act="go-settings">Открыть настройки</button>
    </section>`}
    ${months[0] > earliest ? '<div id="cal-top"></div>' : ''}
    ${months.map((ym) => monthGrid(ym, byDate, st, fc, t)).join('')}
    <section class="card">
      <h2>Статистика</h2>
      <ul class="list">
        <li class="row"><span>Длина цикла</span><b>${st.reliable ? daysWord(st.cycleLen) : '—'}</b></li>
        <li class="row"><span>Длительность месячных</span><b>${st.periods.length ? daysWord(st.periodLen) : '—'}</b></li>
        <li class="row"><span>Последние циклы</span><b>${recent.length ? recent.join(', ') : '—'}</b></li>
        <li class="row"><span>Циклов в истории</span><b>${st.periods.length}</b></li>
      </ul>
    </section>`;
  watchCalendarTop({ byDate, st, fc, t, earliest });
}

// Бесконечная прокрутка вверх: когда метка над первым месяцем подходит к экрану,
// дорисовываем ещё год перед ним и сдвигаем прокрутку, чтобы картинка не прыгнула.
let calObserver;
function watchCalendarTop(ctx) {
  calObserver?.disconnect();
  const top = document.getElementById('cal-top');
  if (!top) return;
  calObserver = new IntersectionObserver((entries) => {
    if (!entries[0].isIntersecting) return;
    const first = view.querySelector('.month')?.id.slice(2);
    const add = [];
    for (let k = 12; k >= 1; k--) {
      const ym = shiftMonth(first, -k);
      if (ym >= ctx.earliest) add.push(ym);
    }
    const height = document.documentElement.scrollHeight;
    top.insertAdjacentHTML('afterend', add.map((ym) => monthGrid(ym, ctx.byDate, ctx.st, ctx.fc, ctx.t)).join(''));
    window.scrollBy(0, document.documentElement.scrollHeight - height);
    state.calBack += add.length;
    if (!add.length || add[0] <= ctx.earliest) {
      calObserver.disconnect();
      top.remove();
    }
  }, { rootMargin: '800px 0px 0px 0px' });
  calObserver.observe(top);
}

// ---------- Настройки ----------

function readCustomForm() {
  const label = document.getElementById('c-label');
  const icon = document.getElementById('c-icon');
  if (label) state.custom.label = label.value;
  if (icon) state.custom.icon = icon.value;
}

function customCard() {
  const { group, label, icon } = state.custom;
  const mine = customTags();
  const list = mine.length
    ? `<ul class="list custom-list">${mine.map((t) => `<li class="row">
        <span>${esc(t.icon)} ${esc(t.label)} <span class="muted small">· ${esc(TAG_GROUPS.find((g) => g.id === t.group)?.title ?? '')}</span></span>
        <button class="icon-btn small" data-act="custom-del" data-val="${t.id}" aria-label="Удалить">✕</button>
      </li>`).join('')}</ul>`
    : '';
  return `<section class="card tone-3" id="custom">
    <h2>Свои варианты</h2>
    <p class="muted small">Добавь свой вариант в любой блок. Иконка — любой эмодзи.</p>
    <div class="chips">${TAG_GROUPS.map((g) => chip({ id: g.id, label: g.title }, g.id === group, 'custom-group')).join('')}</div>
    <div class="custom-form">
      <input id="c-icon" class="c-icon" maxlength="8" placeholder="✨" value="${esc(icon)}" aria-label="Иконка">
      <input id="c-label" maxlength="40" placeholder="Название" value="${esc(label)}" aria-label="Название">
    </div>
    <div class="emoji-pick">${EMOJI.map((e) => `<button data-act="custom-emoji" data-val="${e}">${e}</button>`).join('')}</div>
    <button class="btn" data-act="custom-add">Добавить</button>
    ${list}
  </section>`;
}

function renderSettings() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  view.innerHTML = `
    <header class="top"><div class="top-title">Настройки</div></header>
    <section class="card">
      <h2>Тема</h2>
      <div class="themes">${THEMES.map((t) => `<button class="theme-opt ${t.id === currentTheme() ? 'on' : ''}" data-act="theme" data-val="${t.id}" data-theme="${t.id}">
        <span class="dots"><i style="background: var(--t1)"></i><i style="background: var(--t2)"></i><i style="background: var(--t3)"></i></span>
        <span>${esc(t.name)}</span>
      </button>`).join('')}</div>
    </section>
    ${customCard()}
    <section class="card tone-1">
      <h2>Экспорт</h2>
      <p class="muted small">Дни в CSV: одна строка на день, теги колонками 0/1, плюс день цикла и фаза. JSON — полный бэкап.</p>
      <div class="stack">
        <button class="btn" data-act="export-days">Дни (CSV)</button>
        <button class="btn" data-act="export-workouts">Тренировки (CSV)</button>
        <button class="btn" data-act="export-json">Бэкап (JSON)</button>
      </div>
    </section>
    <section class="card tone-2">
      <h2>Импорт</h2>
      <p class="muted small">Подходит таблица из Flo (.xlsx или .csv) с колонками «Начало месячных», «Конец месячных»
      и «Дата секса» (или start_date, end_date, sex_date), а также JSON-бэкап этого приложения.
      Уже отмеченные дни импорт не меняет, повторный импорт ничего не дублирует.</p>
      <ol class="steps small">
        <li>На маке: правой кнопкой по файлу → «Поделиться» → AirDrop → свой айфон.</li>
        <li>На айфоне файл сохранится в «Файлы» → «Загрузки».</li>
        <li>Здесь нажми «Выбрать файл» и выбери его.</li>
      </ol>
      <button class="btn" data-act="import">Выбрать файл</button>
      <input id="import-file" type="file" accept=".json,.csv,.xlsx,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
    </section>
    <section class="card tone-3">
      <h2>Напоминание вечером</h2>
      <ol class="steps">
        <li>Открой «Команды» → «Автоматизация» → «+».</li>
        <li>Выбери «Время суток», например 21:00, «Ежедневно», «Запускать сразу».</li>
        <li>Добавь действие «Показать уведомление» с текстом «Отметь день в Цикле».</li>
      </ol>
      <p class="muted small">Открыть это приложение из «Команд» напрямую iOS не даёт, поэтому заходи по иконке
      на экране Домой. Не открывай его через Safari: там своё хранилище, и данных не будет видно.</p>
    </section>
    ${standalone ? '' : `<section class="card">
      <h2>Установка на iPhone</h2>
      <p class="muted small">В Safari нажми «Поделиться» → «На экран Домой». Так приложение откроется на весь экран и будет работать офлайн.</p>
    </section>`}
    <section class="card">
      <h2>Данные</h2>
      <p class="small"><b>В этом браузере:</b> ${dataSummary()}</p>
      <p class="muted small">Все записи хранятся только на этом устройстве и никуда не отправляются.
      У каждого браузера и телефона своё хранилище: импорт в одном не появится в другом.
      Если удалить приложение с экрана Домой, данные удалятся вместе с ним, поэтому иногда делай бэкап.</p>
    </section>`;

  document.getElementById('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = /\.xlsx$/i.test(file.name)
        ? tablesToHistory((await readXlsx(await file.arrayBuffer())).map((sh) => sh.rows))
        : parseImport(await file.text());
      if (data.days) {
        mergeCustom(data.custom);
        await db.putMany(data.days);
        toast(`Импортировано дней: ${data.days.length}`);
      } else {
        await importHistory(data);
      }
      render();
    } catch (err) {
      toast(`Не получилось: ${err.message}`);
    }
    e.target.value = '';
  });
}

// Импорт истории. Дни месячных отмечаем без интенсивности, даты секса — тегом «секс без уточнения».
// Уже отмеченное не трогаем: свои отметки важнее импорта. Если конец месячных неизвестен, отмечаем первый день.
async function importHistory({ periods, sexDates }) {
  const changed = new Map();
  const get = (date) => changed.get(date) ?? db.get(date);
  let periodDays = 0;
  for (const { start, end } of periods) {
    for (let date = start; date <= (end ?? start); date = addDays(date, 1)) {
      const day = get(date);
      if (isFlow(day)) continue;
      day.period = 'unknown';
      changed.set(date, day);
      periodDays++;
    }
  }
  let sexDays = 0;
  for (const date of sexDates) {
    const day = get(date);
    if (hadSex(day)) continue;
    day.tags = [...day.tags, 'sex'];
    changed.set(date, day);
    sexDays++;
  }
  await db.putMany([...changed.values()]);
  const parts = [];
  if (periods.length) parts.push(`месячных ${periods.length} (новых дней ${periodDays})`);
  if (sexDates.length) parts.push(`секс ${sexDates.length} (новых ${sexDays})`);
  toast(`Импорт: ${parts.join(', ')}`);
}

function dataSummary() {
  const days = db.all();
  if (!days.length) return 'пока пусто';
  const st = stats(days);
  return `${days.length} ${plural(days.length, 'день', 'дня', 'дней')} с записями, ${st.periods.length} ${plural(st.periods.length, 'цикл', 'цикла', 'циклов')}, с ${human(days[0].date)} ${days[0].date.slice(0, 4)}`;
}

// ---------- Тема ----------

// Цвета тем — в styles.css ([data-theme="…"]). Тема хранится в localStorage, а не в базе:
// это настройка устройства, а не данные дня. Начальную тему ставит скрипт в index.html до отрисовки.
const THEMES = [
  { id: 'b1', name: 'Клубника и фисташка' },
  { id: 'b2', name: 'Персик и лаванда' },
  { id: 'b3', name: 'Мята и коралл' },
  { id: 'b4', name: 'Черничный йогурт' },
  { id: 'b5', name: 'Малиновый лимонад' },
  { id: 'b6', name: 'Сакура и шалфей' },
];

const currentTheme = () => document.documentElement.dataset.theme;

function applyTheme(id) {
  if (!THEMES.some((t) => t.id === id)) return;
  document.documentElement.dataset.theme = id;
  localStorage.setItem('theme', id);
  syncThemeColor();
}

// Цвет статус-бара берём из фона текущей темы.
function syncThemeColor() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
}

// ---------- Общее ----------

function render() {
  if (state.tab !== 'calendar') calObserver?.disconnect();
  ({ today: renderToday, calendar: renderCalendar, settings: renderSettings })[state.tab]();
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  render();
  if (tab === 'calendar') {
    // Календарь — лента месяцев; открываем на месяце выбранного дня.
    document.getElementById(`m-${state.date.slice(0, 7)}`)?.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -90);
  } else {
    window.scrollTo(0, 0);
  }
}

view.addEventListener('click', (e) => {
  // Перерисовка пересоздаёт поле минут, поэтому введённое значение забираем до любого действия.
  if (state.workoutForm) readMinutes();
  const seg = e.target.closest('.seg button');
  if (seg) return onSegment(seg.parentElement.dataset.seg, seg.dataset.val);
  const el = e.target.closest('[data-act]');
  if (el) actions[el.dataset.act]?.(el);
});

// Заметку сохраняем без перерисовки, чтобы не сбивать фокус и клавиатуру.
// Дату фиксируем сразу: за время задержки можно успеть переключить день.
let noteTimer;
view.addEventListener('input', (e) => {
  if (e.target.id !== 'note') return;
  const { value } = e.target;
  const date = state.date;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => updateDay((d) => (d.note = value), false, date), 400);
});

document.querySelector('.tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) setTab(b.dataset.tab);
});

// Если приложение висело в фоне со вчера, при возвращении показываем новый день.
let openedOn = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || today() === openedOn) return;
  if (state.date === openedOn) state.date = today();
  openedOn = today();
  render();
});

loadCustom();
await db.open();
syncThemeColor();
render();

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js');
}
