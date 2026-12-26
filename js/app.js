import { startSection, markedSections, morningTags, fillMissing, SLOTS, WORK_FIELDS, asNeeded, isMale, variantLabel, FEMALE_SPECIFIC_TAGS, FIELDS, SECTIONS, sectionOrder, settings, setSettings, configuredMedications, medicationList, medRecord, sleepMinutes } from './journal.js';
import * as db from './db.js';
import { addDays, diffDays, human, MONTHS, parse, toISO, today, weekday } from './dates.js';
import {
  APPETITE, AUTO_PERIOD_DAYS, FLOW_IDS, FOOD_AMOUNT, LIBIDO, PERIOD_FLOW, PERIOD_NORMAL,
  TOPICS, TAG_GROUPS, ALL_TAGS, TAG_LABEL, WORKOUT_FEEL, WORKOUT_TYPES,
} from './schema.js';
import { dayInfo, fertilityOf, forecast, position, stats } from './cycle.js';
import { backupJSON, daysCSV, parseImport, pendingAdditions, supplementDays, saveFile, tablesToHistory, workoutsCSV } from './export.js';
import { readXlsx } from './xlsx.js';
import { addCustom, customTags, loadCustom, mergeCustom, removeCustom, updateCustom, moveCustom } from './custom.js';

const view = document.getElementById('view');
const state = {
  tab: 'today',
  date: today(),
  page: null,
  calBack: 6, // сколько месяцев назад показывает календарь
  workoutForm: null, // черновик новой тренировки, пока форма открыта
  openTopics: new Map(),
  tagManagerOpen: false,
  sectionOrderOpen: false,
  tagFilter: 'mood',
  custom: { group: 'mood', label: '', icon: '' }, // форма «Свои варианты» в настройках
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const labelOf = (list, id) => variantLabel(list.find((x) => x.id === id)?.label ?? id);
const isFlow = (day) => FLOW_IDS.includes(day?.period);
const SEX_TAGS = ['sex', 'sex_protected', 'sex_unprotected'];
const hadSex = (day) => !!day?.tags.some((t) => SEX_TAGS.includes(t));
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-8-5-8-11.2A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8C20 16 12 21 12 21z"/></svg>';

// Оформление даты в стиле Flo: класс (месячные, прогноз, овуляция, фертильные дни),
// номер дня цикла (у месячных, прогноза и овуляции — бейджем) и метка снизу (сердце — секс, точка — есть запись).
function dateLook(date, d, st, fc, t) {
  if (isMale()) {
    const cls = date === t ? ['today'] : [];
    const mark = hadSex(d) ? `<i class="mark heart">${HEART}</i>` : d ? '<i class="mark dot"></i>' : '<i class="mark"></i>';
    return { cls, cd:'', mark };
  }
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

const WEEK_LETTERS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function chip({ id, label, icon }, on, act, extra = '') {
  return `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-val="${esc(id)}" aria-pressed="${!!on}" ${extra}>${icon ? `<span class="ci">${icon}</span>` : ''}${esc(variantLabel(label))}</button>`;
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

function cycleCaption(pos) {
  if (isMale() || !pos) return weekday(state.date);
  const date = human(pos.nextStart).replace(' ', '\u00a0');
  let next = `Месячные около ${date}`;
  if (pos.recordedNext) next = `Следующие месячные с ${date}`;
  else if (pos.late) next = `Прогноз был на ${date}`;
  else if (pos.daysToNext === 0) next = 'Месячные ожидаются сегодня';
  return `<span>${pos.dayN}-й день цикла</span><span>${next}</span>`;
}

function topBar(day,pos) {
  const current = state.date === today();
  return `<header class="top">
    <div class="date-caption">
      <div class="top-title">${current ? 'Сегодня, ' : ''}${human(state.date)}</div>
      ${current ? '' : '<button class="link-inline" data-act="to-today">Сегодня</button>'}
    </div>
    <button class="icon-btn note-trigger ${day.note?.trim() ? 'marked' : ''}" data-act="note-open" aria-label="Заметка дня">
      ${svg('<path d="M14 5l5 5M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15z"/>')}
    </button>
    <button class="icon-btn" data-act="open-cal" aria-label="Календарь">${ICON.calendar}</button>
    <div class="cycle-caption">${cycleCaption(pos)}</div>
  </header>`;
}

// Горизонтальная лента недель. Листание не меняет выбранный день, тап — меняет.
function weekPage(monday, st, fc, byDate) {
  const t = today();
  return `<div class="week-page" data-monday="${monday}">${WEEK_LETTERS.map((letter,i) => {
    const date = addDays(monday,i);
    const d = byDate.get(date);
    const {cls,mark} = dateLook(date,d,st,fc,t);
    if (date === state.date) cls.push('selected');
    return `<button class="day-cell wd ${cls.join(' ')}" aria-label="${human(date)} ${date.slice(0,4)}${date === state.date ? ', выбранный день' : ''}" aria-pressed="${date === state.date}" ${date > t && !d ? 'disabled' : `data-act="pick" data-date="${date}"`}>
      <span class="wd-name">${letter}</span><span class="num">${parse(date).getDate()}</span>${mark}</button>`;
  }).join('')}</div>`;
}
function weekStrip(st,fc,byDate) {
  const monday = addDays(state.date,-((parse(state.date).getDay()+6)%7));
  return `<section class="day-picker" aria-label="Выбор дня">
    <div class="week-context" hidden><span></span>${state.date === today() ? '<button class="link-inline" data-act="to-today">Сегодня</button>' : ''}</div>
    <div class="week-carousel">
    <button class="wk-nav" data-act="scroll-week" data-val="-1" aria-label="Прошлая неделя">‹</button>
    <div class="week-scroll" aria-label="Недели, прокрутка влево и вправо">${Array.from({length:5},(_,i)=>weekPage(addDays(monday,(i-2)*7),st,fc,byDate)).join('')}</div>
    <button class="wk-nav" data-act="scroll-week" data-val="1" aria-label="Следующая неделя">›</button></div></section>`;
}
function setupWeekStrip(st,fc,byDate) {
  const strip = view.querySelector('.week-scroll');
  const context = view.querySelector('.week-context');
  const label = context.querySelector('span');
  let lastMonday;
  strip.scrollLeft = strip.clientWidth*2;
  let frame;
  const refresh = () => {
    const width = strip.clientWidth;
    if (!strip.isConnected || !width) return;
    const pages = [...strip.children];
    const index = Math.max(0,Math.min(pages.length-1,Math.round(strip.scrollLeft/width)));
    const monday = pages[index].dataset.monday;
    // Подсказка о месяце нужна только при просмотре другой недели.
    if (monday !== lastMonday) {
      lastMonday = monday;
      const sunday = addDays(monday,6);
      context.hidden = monday <= state.date && state.date <= sunday;
      if (!context.hidden) {
        const month = iso => MONTHS[parse(iso).getMonth()];
        const year = iso => iso.slice(0,4);
        const first = year(monday) === year(sunday) ? '' : ' ' + year(monday);
        const end = month(monday) === month(sunday) ? '' : ' / ' + month(sunday);
        label.textContent = month(monday) + first + end + ' ' + year(sunday);
      }
    }
    // Добавляем недели по мере приближения к краям, не ограничивая историю.
    if (strip.scrollLeft < width) {
      const first = pages[0].dataset.monday;
      const left = strip.scrollLeft;
      strip.insertAdjacentHTML('afterbegin',Array.from({length:4},(_,i)=>weekPage(addDays(first,(i-4)*7),st,fc,byDate)).join(''));
      strip.scrollLeft = left+width*4;
    } else if (strip.scrollLeft > strip.scrollWidth-width*2) {
      const last = pages[pages.length-1].dataset.monday;
      strip.insertAdjacentHTML('beforeend',Array.from({length:4},(_,i)=>weekPage(addDays(last,(i+1)*7),st,fc,byDate)).join(''));
    }
  };
  strip.addEventListener('scroll',()=>{ cancelAnimationFrame(frame); frame=requestAnimationFrame(refresh); },{passive:true});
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
  else if (pos.recordedNext) main = `До следующих месячных ${daysWord(pos.daysToNext)}`;
  else if (pos.late) main = `С даты прогноза прошло ${daysWord(-pos.daysToNext)}`;
  else if (pos.daysToNext === 0) main = 'Месячные ожидаются сегодня';
  else main = `Месячные через ${daysWord(pos.daysToNext)}`;
  const sub = pos ? '' : 'Или импортируй историю в настройках';
  const next = pos && !pos.late
    ? `<p class="hero-next">Следующие месячные: ${human(pos.nextStart)}${!pos.recordedNext && st.spread ? ` ± ${st.spread} дн.` : ''}</p>` : '';
  const hint = pos && !pos.recordedNext && !st.reliable ? '<p class="muted small center">Пока циклов меньше двух, считаю по 28 дням.</p>' : '';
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

function field(key, day) {
  if (settings().hidden_fields?.includes(key) && day[key] == null &&
      !(key === 'alcohol_amount' && day.tags.includes('food_alcohol'))) return '';
  const [title, options] = FIELDS[key];
  const value = day[key] ?? (key === 'alcohol_amount' && day.tags.includes('food_alcohol') ? 'unknown' : null);
  const visible = options.filter(([id]) => !(key === 'workload' && id === 'none')
    && !(key === 'alcohol_amount' && id === 'unknown' && value !== 'unknown'));
  return `<div class="label">${variantLabel(title)}</div>${choiceChips(key, visible.map(([id,label]) => ({id,label})), value)}`;
}
function scale(group, day, morning = false) {
  const slots = morning ? SLOTS.slice(0,1) : SLOTS;
  const hasEmpty = slots.some(([slot]) => day[group+'_'+slot] == null);
  const title = group === 'mood' ? 'Настроение' : 'Энергия';
  const fill = !morning && hasEmpty ? `<button data-act="fill-normal" data-val="${group}">Пропуски → ${group === 'mood' ? 'нормально' : 'норма'}</button>` : '';
  const mood = group === 'mood';
  const options = FIELDS[group+'_morning'][1];
  const short = mood ? ['Плохо','Нормально','Хорошо'] : ['Нет сил','Мало','Норма','Бодро','Много'];
  const header = options.map(([id,label],i) =>
    `<span title="${variantLabel(label)}">${short[i]}</span>`).join('');
  return `<div class="scale-title"><b>${title}</b>${fill}</div><div class="ratings ${group}"><div class="rating-head"><span></span>${header}</div>${slots.map(([slot,title]) => {
    const key = group+'_'+slot;
    return `<div class="rating-row" role="group" aria-label="${FIELDS[key][0]}">
      <span>${title}</span>${options.map(([id,label],i) =>
        `<button data-act="choice" data-field="${key}" data-val="${id}" aria-label="${variantLabel(label)}"
          aria-pressed="${day[key] === id}">${mood ? ['🙁','😐','🙂'][i] : i+1}</button>`).join('')}
    </div>`;
  }).join('')}</div>`;
}

function tagChips(group, day, part) {
  const night = group === 'energy' ? morningTags(TOPICS.energy) : null;
  const g = TAG_GROUPS.find(g => g.id === group);
  const shown = g.tags.filter(t => (!night || night.has(t.id) === (part === 'morning')) && t.id !== 'c_trevozhnost' && t.id !== 'food_alcohol'
    && (!isMale() || !FEMALE_SPECIFIC_TAGS.has(t.id)) && (isMale() || !t.maleOnly || day.tags.includes(t.id))
    && (!t.hidden || day.tags.includes(t.id)));
  const tags = shown.filter((t,i) => shown.findIndex(x => x.label.toLowerCase() === t.label.toLowerCase()) === i);
  const chips = list => `<div class="chips">${list.map(t => {
    const aliases = g.tags.filter(x => x.label.toLowerCase() === t.label.toLowerCase()).map(x => x.id);
    if (t.id === 'anxiety') aliases.push('c_trevozhnost');
    const preferred = aliases.find(id => customTags().some(x => x.id === id)) || t.id;
    return chip({...t,id:preferred,icon:group === 'food' ? t.icon : ''}, aliases.some(id => day.tags.includes(id)), 'tag', `data-aliases="${esc(aliases.join(','))}"`);
  }).join('')}</div>`;
  if (!TOPICS[group]) return chips(tags);
  const topics = TOPICS[group].map(([title,ids]) => [title,ids.split(' ')]);
  if (group === 'energy') {
    topics[0][1] = topics[0][1].filter(id => id !== 'hard_waking');
    topics[1][1].push('hard_waking');
  }
  const assigned = new Set(topics.flatMap(([,ids]) => ids));
  topics.push(['Ещё',tags.filter(t => !assigned.has(t.id)).map(t => t.id)]);
  return topics.map(([title,ids],i) => {
    const list = tags.filter(t => ids.includes(t.id));
    if (!list.length) return '';
    if (isMale() && title === 'Цикл и грудь') title = 'Живот';
    const key = (part || group)+'-'+i;
    const selected = list.filter(t => day.tags.includes(t.id) || (t.id === 'anxiety' && day.tags.includes('c_trevozhnost')));
    const open = state.openTopics.get(key) ?? (group === 'mood' || (i === 0 && group === 'rest') || (group !== 'energy' && selected.length > 0));
    return `<details class="topic" data-topic="${key}" ${open ? 'open' : ''}>
      <summary>${title}${selected.length ? `<span>${selected.length}</span>` : ''}</summary>${chips(list)}</details>`;
  }).join('');
}

function workBlock(day) {
  const off = day.workload === 'none';
  const toggle = chip({id:'none',label:'Не работала'},off,'day-off');
  if (off) return toggle;
  return toggle + WORK_FIELDS.map(k => field(k,day)).join('') + tagChips('work',day);
}

function foodBlock(day) {
  const opts = APPETITE.filter(o => o.id !== 'normal' || day.appetite === o.id);
  const amount = FOOD_AMOUNT.filter(o => o.id === 'over' || day.food_amount === o.id);
  return `<div class="chips food-flags">
    ${opts.map(o => chip(o,day.appetite === o.id,'choice','data-field="appetite"')).join('')}
    ${amount.map(o => chip(o,day.food_amount === o.id,'choice','data-field="food_amount"')).join('')}
  </div>` + tagChips('food',day) + field('alcohol_amount',day);
}

function medsBlock(day) {
  return medicationList(day,state.date).map(m => {
    const record = day.medications[m.id];
    const n = record?.amount;
    const attr = `data-id="${esc(m.id)}"`;
    const button = (label, action, disabled = false) => `<button class="chip" data-act="${action}" ${attr} ${disabled ? 'disabled' : ''}>${esc(variantLabel(label))}</button>`;
    if (asNeeded(m)) {
      return `<div class="medication"><div class="med-title"><b>${esc(m.name)}</b>
        <span>${record ? esc(n)+' '+esc(m.unit) : 'По необходимости'}</span></div>
        <div class="chips">${button(record ? 'Уточнить количество' : 'Отметить приём','med-edit')}
        ${record ? button('Снять отметку','med-clear') : ''}</div></div>`;
    }
    return `<div class="medication"><div class="med-title"><b>${esc(m.name)}</b><span>${n == null ? 'Не отмечено' : n === 0 ? variantLabel('Не принимала') : m.plan == null ? variantLabel('Приняла') : `${n} / ${m.plan} ${esc(m.unit)}`}</span></div>
      ${m.plan == null ? `<div class="chips">${button('Приняла','med-taken')}${button('Не принимала','med-no')}</div>` : `<div class="med-progress" role="progressbar" aria-label="${esc(m.name)}" aria-valuemin="0" aria-valuemax="${Math.max(m.plan,n || 0)}" aria-valuenow="${n || 0}"><span style="width:${Math.min(100,((n || 0)/m.plan)*100)}%"></span></div><div class="chips">${button('−','med-minus',n == null || n === 0)}${button('+','med-plus',n >= m.plan)}${n >= m.plan ? '<span class="muted small">План отмечен</span>' : button(`${isMale() ? 'Принял' : 'Приняла'} ${m.plan}`,'med-full')}${button('Не принимала','med-no')}${button('Исправить','med-edit')}</div>`}
      ${record ? button('Снять отметку','med-clear') : ''}</div>`;
  }).join('') || '<p class="muted">Нет активных препаратов. Добавь их в настройках.</p>';
}
const CLOCKS = {
  sleep_bedtime: ['Легла', 23*60+30],
  sleep_wake_time: ['Встала', 8*60+15],
};
function timeLabel(value) {
  const m = (value % 1440 + 1440) % 1440;
  return [Math.floor(m/60),m%60].map(n => String(n).padStart(2,'0')).join(':');
}
function sleepTimeFields(day) {
  const minutes = sleepMinutes(day.sleep_bedtime,day.sleep_wake_time);
  return `<div class="sleep-times" role="group" aria-label="Сон прошлой ночью">${Object.entries(CLOCKS).map(([key,[title,start]]) =>
      `<button data-act="clock" data-val="${key}" class="${day[key] ? 'filled' : ''}">
       <span>${variantLabel(title)}</span><strong>${esc(day[key] || timeLabel(start))}</strong>
       <small>${day[key] ? 'Изменить' : 'Выбрать'}</small></button>`).join('')}</div>
    <p class="muted small">${minutes == null ? 'Время сохранится после нажатия «Готово»' :
      `Между отметками · ${Math.floor(minutes/60)} ч ${minutes%60} мин`}</p>`;
}

// Одна прокрутка для часов и минут, включая переход через полночь.
// Старое произвольное время доступно без округления до первого изменения.
function openClock(key) {
  const date = state.date;
  const old = db.get(date)[key];
  const [title,start] = CLOCKS[key];
  const base = sleepMinutes('00:00',old) ?? start;
  const values = Array.from({length:144},(_,i) => timeLabel(base+(i-72)*10));
  const dialog = document.createElement('dialog');
  dialog.className = 'clock';
  dialog.setAttribute('aria-labelledby','clock-title');
  dialog.innerHTML = `<div class="clock-nav"><button data-cancel>Отмена</button>
    <b id="clock-title">${variantLabel(title)}</b><button data-done>Готово</button></div>
    <div class="wheel-frame"><div class="wheel" tabindex="0" role="spinbutton"
      aria-label="${variantLabel(title)}" aria-valuemin="0" aria-valuemax="${values.length-1}">
      ${values.map((time,i) => `<div aria-hidden="true" data-index="${i}">${time}</div>`).join('')}
    </div></div>
    <div class="clock-nav"><button data-step="-1">−10 мин</button>
    ${old ? '<button data-clear>Сбросить</button>' : ''}<button data-step="1">+10 мин</button></div>`;
  document.body.append(dialog);
  const wheel = dialog.querySelector('.wheel');
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  dialog.showModal();
  const height = wheel.firstElementChild.offsetHeight;
  const limit = i => Math.max(0,Math.min(values.length-1,i));
  const index = () => limit(Math.round(wheel.scrollTop/height));
  function sync() {
    wheel.setAttribute('aria-valuenow',index());
    wheel.setAttribute('aria-valuetext',values[index()]);
  }
  function select(i) { wheel.scrollTop = limit(i)*height; sync(); }
  select(72);
  wheel.addEventListener('scroll',sync,{passive:true});
  wheel.addEventListener('keydown',e => {
    if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    select(index()+(e.key === 'ArrowDown' ? 1 : -1));
  });
  dialog.addEventListener('click',e => {
    const target = e.target.dataset;
    if ('index' in target) select(Number(target.index));
    if ('step' in target) select(index()+Number(target.step));
    if ('cancel' in target) dialog.close();
    if ('clear' in target || 'done' in target) {
      const value = 'clear' in target ? null : values[index()];
      dialog.close();
      enqueue(() => updateDay(d => { d[key] = value; }, true, date));
    }
  });
}

function morningBlock(day) {
  const outlook = day.workload === 'none'
    ? chip({id:'none',label:'Не работала'},true,'day-off')
    : field('work_outlook',day);
  return sleepTimeFields(day) + field('sleep_quality',day) +
    scale('mood',day,true) + scale('energy',day,true) + outlook +
    tagChips('energy',day,'morning');
}

function summaryBlock(day) {
  const unknown = day.tags.filter(id => !ALL_TAGS.some(t => t.id === id));
  const old = day.mood_score == null ? '' : `<p class="muted small">Прежняя оценка дня · ${esc(day.mood_score)}/5</p>`;
  return scale('mood',day) + scale('energy',day) + old +
    `<label class="note-label" for="note">Заметка дня</label>
    <textarea id="note" rows="2" placeholder="Что запомнилось?">${esc(day.note || '')}</textarea>` +
    tagChips('energy',day,'summary') +
    (day.tags.includes('c_spala_dnem') || day.nap_duration_range ? field('nap_duration_range',day) : '') +
    (unknown.length ? `<p class="muted small">Другие сохранённые теги</p><div class="chips">${unknown.map(id => chip({id,label:TAG_LABEL[id] || id},true,'tag')).join('')}</div>` : '');
}

// У заметки один текст и одна очередь сохранения даже при вводе из другой вкладки.
function openNote() {
  const date = state.date;
  const dialog = document.createElement('dialog');
  dialog.className = 'quick-note';
  dialog.setAttribute('aria-labelledby','note-label');
  dialog.innerHTML = `<div><b id="note-label">Заметка · ${human(date)}</b>
    <button class="link-inline">Закрыть</button></div><textarea rows="6" autofocus aria-labelledby="note-label"></textarea>`;
  const input = dialog.querySelector('textarea');
  input.value = view.querySelector('#note').value;
  input.oninput = () => {
    if (date === state.date && state.tab === 'today') view.querySelector('#note').value = input.value;
    saveNote(input.value,date);
  };
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  document.body.append(dialog);
  dialog.showModal();
  input.focus();
  input.setSelectionRange(input.value.length,input.value.length);
}

function saveNote(value,date) {
  enqueue(async () => {
    await updateDay(d => { d.note = value; }, false, date);
    if (date !== state.date || state.tab !== 'today') return;
    const marks = markedSections(db.get(date),TAG_GROUPS,TOPICS.energy);
    view.querySelector('#tab-summary').classList.toggle('marked',marks.has('summary'));
    view.querySelector('.note-trigger').classList.toggle('marked',!!value.trim());
  });
}

function bodyBlock(day,st) {
  const pain = day.tags.includes('pain_lower_abdomen') ? `<details class="pain-details" data-topic="pain"><summary>Уточнить ${isMale() ? 'боль в животе' : 'боль внизу живота'} · необязательно</summary><label>Интенсивность (0–10)<input id="pain-intensity" type="number" min="0" max="10" inputmode="numeric" value="${esc(day.symptom_details.pain_lower_abdomen?.intensity ?? '')}" placeholder="Не отмечено"></label><div class="label">Локализация</div><div class="chips">${[['left','Слева'],['right','Справа'],['center','По центру'],['other','Другая']].map(([id,label]) => chip({id,label},day.symptom_details.pain_lower_abdomen?.location === id,'pain-location')).join('')}</div></details>` : '';
  const circle = isMale() ? '' : `<details class="topic compact-cycle" data-topic="cycle">
    <summary>Календарь цикла</summary>${hero(st,day)}</details>`;
  const first = settings().cycle_placement !== 'inside';
  return (first ? circle : '') + (isMale() ? '' : periodCard(day)) + tagChips('body',day) + pain + (first ? '' : circle);
}

function dayPanels(day,st) {
  return {
    morning: morningBlock(day),
    summary: summaryBlock(day),
    mood: tagChips('mood',day),
    work: workBlock(day),
    rest: field('recovery',day)+tagChips('rest',day),
    body: bodyBlock(day,st),
    medications: medsBlock(day),
    sex: '<div class="label">Желание</div>'+choiceChips('libido',LIBIDO,day.libido)+
      '<div class="label">Активность</div>'+tagChips('sex',day),
    food: foodBlock(day),
    activity: workoutsBlock(day),
  };
}

function sectionTabs(order,marked) {
  const names = Object.fromEntries(SECTIONS);
  return `<nav class="diary-tabs" role="tablist" aria-label="Разделы дня">${order.map(id =>
    `<button role="tab" id="tab-${id}" data-page="${id}" aria-controls="panel-${id}"
      aria-selected="${state.page === id}" tabindex="${state.page === id ? 0 : -1}"
      class="${marked.has(id) ? 'marked' : ''}">${names[id]}</button>`
  ).join('')}</nav>`;
}

// Нативная прокрутка по горизонтали не перехватывает вертикальный жест в карточке.
// Лента недель и лента названий имеют свои независимые области прокрутки.
function bindPager(order,positions) {
  const rail = view.querySelector('.diary-tabs');
  const pages = view.querySelector('.diary-pages');
  const tabs = [...rail.querySelectorAll('[role=tab]')];
  const panels = [...pages.children];
  function select(index,animate) {
    const next = tabs[index];
    if (!next) return;
    state.page = next.dataset.page;
    tabs.forEach((tab,i) => {
      tab.setAttribute('aria-selected',String(index === i));
      tab.tabIndex = index === i ? 0 : -1;
      panels[i].inert = index !== i;
    });
    const center = next.offsetLeft + next.offsetWidth/2 - rail.clientWidth/2;
    rail.scrollTo({left:center,behavior:animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto'});
  }
  function jump(index,focus = false,animate = true) {
    select(index,animate);
    pages.scrollLeft = index*pages.clientWidth;
    if (focus) tabs[index].focus({preventScroll:true});
  }
  panels.forEach(panel => { panel.scrollTop = positions.get(panel.dataset.section) || 0; });
  jump(order.indexOf(state.page),false,false);
  rail.addEventListener('click',e => {
    const tab = e.target.closest('[role=tab]');
    if (tab) jump(tabs.indexOf(tab));
  });
  rail.addEventListener('keydown',e => {
    const index = tabs.indexOf(e.target);
    const target = {ArrowLeft:Math.max(index-1,0),ArrowRight:Math.min(index+1,tabs.length-1),Home:0,End:tabs.length-1}[e.key];
    if (typeof target === 'number') { e.preventDefault(); jump(target,true); }
  });
  pages.addEventListener('scroll',() => {
    if (!pages.isConnected || !pages.clientWidth) return;
    const index = Math.round(pages.scrollLeft/pages.clientWidth);
    if (tabs[index] && order[index] !== state.page) select(index,true);
  },{passive:true});
}

function renderToday() {
  const day = db.get(state.date);
  const days = db.all();
  const st = stats(days);
  const fc = forecast(st,today());
  const byDate = new Map(days.map(d=>[d.date,d]));
  const pos = position(state.date, st);
  const order = sectionOrder();
  const positions = new Map();
  if (state.page && view.querySelector('.diary-pages')?.dataset.date === state.date) {
    for (const panel of view.querySelectorAll('[data-section]')) positions.set(panel.dataset.section,panel.scrollTop);
  }
  if (!order.includes(state.page)) state.page = startSection(state.date,today(),new Date().getHours());
  const panels = dayPanels(day,st);
  const marked = markedSections(day,TAG_GROUPS,TOPICS.energy);
  const tones = {mood:3,work:3,food:3,sex:1,rest:3,summary:1};
  view.innerHTML = `${topBar(day,pos)}${weekStrip(st,fc,byDate)}${sectionTabs(order,marked)}
    <div class="diary-pages" data-date="${state.date}">${order.map(id =>
      `<section class="day-page" id="panel-${id}" role="tabpanel" aria-labelledby="tab-${id}" data-section="${id}">
        <div class="card diary-section tone-${tones[id]||2}"><div class="section-body">${panels[id]}</div></div>
      </section>`).join('')}</div>`;
  for (const topic of view.querySelectorAll('details[data-topic]')) {
    if (state.openTopics.has(topic.dataset.topic)) topic.open = state.openTopics.get(topic.dataset.topic);
    topic.addEventListener('toggle', () => {
      if (topic.isConnected) state.openTopics.set(topic.dataset.topic,topic.open);
    });
  }
  setupWeekStrip(st,fc,byDate);
  bindPager(order,positions);
}


async function updateDay(fn, rerender = true, date = state.date) {
  const day = db.get(date);
  fn(day);
  if (Array.isArray(day.history_added)) {
    day.history_added = day.history_added.filter(x => x && (x.field === 'tag'
      ? day.tags.includes(x.value) : day[x.field] === x.value));
    if (!day.history_added.length) delete day.history_added;
  }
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

function selectDate(date) {
  state.date = date;
  state.page = null;
  state.workoutForm = null;
  state.openTopics.clear();
  if (state.tab !== 'today') setTab('today');
  else render();
}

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
  'scroll-week': el => {
    const strip=view.querySelector('.week-scroll');
    strip.scrollBy({left:strip.clientWidth*Number(el.dataset.val),behavior:'smooth'});
  },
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
    if (el.dataset.aliases) {
      const aliases = el.dataset.aliases.split(',');
      d.tags = aliases.some(id => d.tags.includes(id)) ? d.tags.filter(id => !aliases.includes(id)) : [...d.tags,id];
      return;
    }
    if (id === 'anxiety' && d.tags.includes('c_trevozhnost')) { d.tags = d.tags.filter(t => !['anxiety','c_trevozhnost'].includes(t)); return; }
    d.tags = d.tags.includes(id) ? d.tags.filter((t) => t !== id) : [...d.tags, id];

  }),
  clock: el => openClock(el.dataset.val),
  'fill-normal': el => updateDay(d => fillMissing(d,el.dataset.val)),
  'day-off': () => updateDay(d => {
    if (d.workload === 'none') { d.workload = null; return; }
    const workIds = TAG_GROUPS.find(g => g.id === 'work').tags.map(t => t.id);
    if ((WORK_FIELDS.some(k => d[k]) || d.tags.some(id => workIds.includes(id))) &&
        !confirm('Убрать рабочие оценки и теги за этот день?')) return;
    for (const k of WORK_FIELDS) d[k] = null;
    d.tags = d.tags.filter(id => !workIds.includes(id));
    d.workload = 'none';
  }),
  choice: (el) => updateDay((d) => {
    const { field, val } = el.dataset;
    d[field] = d[field] === val ? null : val;
    if (field === 'alcohol_amount') {
      d.tags = d.tags.filter(t => t !== 'food_alcohol');
      if (d[field] && d[field] !== 'none') d.tags.push('food_alcohol');
    }
  }),
  'toggle-period': () => (isFlow(db.get(state.date)) ? periodOff(state.date) : periodOn(state.date)),
  'period-off': () => periodOff(state.date),
  noop: () => {},
  flow: (el) => updateDay((d) => {
    d.period = d.period === el.dataset.val ? PERIOD_NORMAL : el.dataset.val;
    d.period_auto = false;
  }),
  'go-settings': () => setTab('settings'),
  'w-open': () => { state.workoutForm = { type: 'strength', minutes: 45, intensity: 3, feel: 'ok' }; render(); },
  'w-cancel': () => { state.workoutForm = null; render(); },
  'w-min': (el) => { state.workoutForm.minutes = Number(el.dataset.val); render(); },
  'w-save': () => {
    readMinutes();
    const w = state.workoutForm;
    if (!(w.minutes > 0)) return toast('Укажи длительность');
    state.workoutForm = null;
    return updateDay((d) => d.workouts.push(w));
  },
  'del-workout': (el) => updateDay((d) => d.workouts.splice(Number(el.dataset.i), 1)),
  'cal-day': el => selectDate(el.dataset.date),
  'export-days': () => saveFile(`tracker-days-${today()}.csv`, daysCSV(db.all()), 'text/csv'),
  'export-workouts': () => saveFile(`tracker-workouts-${today()}.csv`, workoutsCSV(db.all()), 'text/csv'),
  'export-json': () => saveFile(`tracker-backup-${today()}.json`, backupJSON(db.all(), customTags()), 'application/json'),
  'custom-group': (el) => { readCustomForm(); state.custom.group = el.dataset.val; render(); },
  'custom-add': () => {
    readCustomForm();
    const { group, label, icon } = state.custom;
    if (!label.trim()) return toast('Напиши название');
    try { addCustom(group, label, icon); } catch (e) { return toast(e.message); }
    state.custom = { group, label: '', icon: '' };
    render();
    toast(`Добавлено в «${TAG_GROUPS.find((g) => g.id === group).title}»`);
  },
  'custom-del': el => { removeCustom(el.dataset.val); render(); },
  'custom-rename': el => {
    const t = ALL_TAGS.find(t => t.id === el.dataset.val);
    const label = prompt('Название тега',t.label);
    if (label?.trim()) { updateCustom(t.id,{label:label.trim()}); render(); }
  },
  'custom-up': el => { moveCustom(el.dataset.val,-1); render(); },
  'custom-down': el => { moveCustom(el.dataset.val,1); render(); },
  variant: el => {
    if (el.dataset.val === settings().variant) return;
    if (el.dataset.val === 'male') {
      setSettings({variant:'male',female_theme:currentTheme()});
      applyTheme(settings().male_theme || 'b7');
    } else { setSettings({variant:'female'}); applyTheme(settings().female_theme || 'b1'); }
    document.title = isMale() ? 'Дневник самочувствия' : 'Мой цикл';
    render();
  },
  'cycle-placement': el => { setSettings({cycle_placement:el.dataset.val}); render(); },
  'section-reset': () => { setSettings({section_order:[]}); render(); },
  'section-up': el => changeSectionOrder(el.dataset.val,-1),
  'section-down': el => changeSectionOrder(el.dataset.val,1),
  'refresh-app': async () => { await navigator.serviceWorker?.getRegistration().then(r => r?.update()); location.reload(); },
  'med-mode': el => {
    setSettings({ medications: settings().medications.map(m => m.id === el.dataset.id
      ? {...m,mode:asNeeded(m) ? 'regular' : 'as_needed',user_configured:true} : m) });
    render();
  },
  'med-add': () => editMedication(),
  'med-config': el => editMedication(el.dataset.id),
  'med-archive': el => { setSettings({ medications: settings().medications.map(m => m.id === el.dataset.id ? {...m,archived:!m.archived} : m) }); render(); },
  'pain-location': el => updateDay(d => {
    const old = d.symptom_details.pain_lower_abdomen || {};
    d.symptom_details.pain_lower_abdomen = {...old,location:old.location === el.dataset.val ? null : el.dataset.val};
  }),
  'recovery-export': async el => {
    const backup = await db.recovery(el.dataset.val);
    if (!backup) return toast('Такой копии пока нет');
    await saveFile(`tracker-recovery-${el.dataset.val}.json`,JSON.stringify(backup,null,2),'application/json');
  },
  import: () => document.getElementById('import-file').click(),
  theme: (el) => { applyTheme(el.dataset.val); render(); },
};

async function medicationAction(el, action) {
  const m = medicationList(db.get(state.date),state.date).find(m => m.id === el.dataset.id);
  if (!m) return;
  let value;
  if (action === 'med-edit') {
    const answer = prompt('Фактически принято за этот день',db.get(state.date).medications[m.id]?.amount ?? '');
    if (answer === null || answer.trim() === '') return;
    value = Number(answer);
    if (!Number.isFinite(value) || value < 0) return toast('Нужно число не меньше нуля');
  }
  await updateDay(d => {
    const n = d.medications[m.id]?.amount;
    if (action === 'med-clear') { delete d.medications[m.id]; return; }
    if (action === 'med-plus') value = Math.min(m.plan,(n ?? 0)+1);
    if (action === 'med-minus') value = Math.max(0,(n ?? 0)-1);
    if (action === 'med-full') value = m.plan;
    if (action === 'med-no') value = 0;
    if (action === 'med-taken') value = 1;
    d.medications[m.id] = medRecord(m,value);
  });
}
for (const action of ['med-edit','med-clear','med-plus','med-minus','med-full','med-no','med-taken']) actions[action] = el => medicationAction(el,action);
function editMedication(id) {
  const meds = settings().medications;
  const m = meds.find(m => m.id === id) || {id:crypto.randomUUID(),name:'',plan:null,unit:''};
  const name = prompt('Название препарата',m.name); if (!name?.trim()) return;
  const optional = asNeeded({...m,name:name.trim()});
  const raw = optional ? String(m.plan ?? '') : prompt('План на день. Оставь пустым для отметки факта приёма',m.plan ?? ''); if (raw === null) return;
  const plan = raw.trim() === '' ? null : Number(raw);
  if (plan != null && (!Number.isFinite(plan) || plan <= 0)) return toast('План должен быть больше нуля');
  const unit = plan == null && !optional ? '' : prompt('Единица измерения',m.unit || 'табл.'); if (unit === null) return;
  const start = prompt('Начало курса (ГГГГ-ММ-ДД), можно оставить пустым',m.start || ''); if (start === null) return;
  const end = prompt('Конец курса (ГГГГ-ММ-ДД), можно оставить пустым',m.end || ''); if (end === null) return;
  const validDate = d => !d || (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d);
  if (!validDate(start) || !validDate(end) || (start && end && end < start)) return toast('Проверь даты курса');
  const updated = {...m,name:name.trim(),plan,unit,start,end,mode:optional ? 'as_needed' : 'regular',user_configured:true};
  setSettings({medications:[...meds.filter(x => x.id !== m.id),updated]}); render();
}
function changeSectionOrder(id, direction) {
  const order = sectionOrder(); const index = order.indexOf(id); const next = index+direction;
  if (index < 0 || next < 0 || next >= order.length) return;
  [order[index],order[next]] = [order[next],order[index]];
  setSettings({section_order:order}); render();
}
function fieldSettings() {
  const hidden = settings().hidden_fields || [];
  const keys = ['sleep_quality','nap_duration_range',...WORK_FIELDS,'recovery','alcohol_amount'];
  return `<details class="settings-details"><summary>Поля дневника</summary>
    <p class="muted small">Убери галочку, чтобы скрыть вопрос. Прежние ответы останутся видны в дни с отметками.</p>
    ${keys.map(k => `<label class="field-visibility"><input type="checkbox" data-show-field="${k}" ${hidden.includes(k) ? '' : 'checked'}>${FIELDS[k][0]}</label>`).join('')}
  </details>`;
}
function displaySettings() {
  const order = sectionOrder();
  return `<section class="card"><h2>Главный экран</h2><div class="label">Вариант дневника</div><div class="chips">${chip({id:'female',label:'Женский'},!isMale(),'variant')}${chip({id:'male',label:'Мужской'},isMale(),'variant')}</div>${isMale() ? '<p class="muted small">Цикл скрыт. Исторические записи сохраняются.</p>' : ''}<div class="cycle-options" ${isMale() ? 'hidden' : ''}><div class="label">Расположение круга</div><div class="chips">${chip({id:'top',label:'В начале «Тела»'},settings().cycle_placement !== 'inside','cycle-placement')}${chip({id:'inside',label:'В конце «Тела»'},settings().cycle_placement === 'inside','cycle-placement')}</div></div>
    <details class="settings-details" id="section-order" ${state.sectionOrderOpen ? 'open' : ''}><summary>Порядок вкладок</summary><ul class="list">${order.map((id,i) => `<li class="row"><span>${variantLabel(SECTIONS.find(([key]) => key === id)[1])}</span><div class="tag-tools"><button class="icon-btn small" data-act="section-up" data-val="${id}" ${i===0?'disabled':''} aria-label="${variantLabel(SECTIONS.find(([key]) => key === id)[1])} выше">↑</button><button class="icon-btn small" data-act="section-down" data-val="${id}" ${i===order.length-1?'disabled':''} aria-label="${variantLabel(SECTIONS.find(([key]) => key === id)[1])} ниже">↓</button></div></li>`).join('')}</ul><button class="btn ghost" data-act="section-reset">Порядок по умолчанию</button></details>
    ${fieldSettings()}<p class="muted small">Порядок вкладок сохраняется и входит в JSON-бэкап. До 13:00 дневник открывается на «Утре», позже — на «Итогах».</p></section>`;
}
function medicationSettings() {
  return `<section class="card tone-2"><h2>Препараты</h2><p class="muted small">План — твоя настройка для учёта. Приложение не назначает дозировки. Изменения плана не меняют сохранённые приёмы.</p>${configuredMedications().map(m => `<div class="medication"><b>${esc(m.name)}</b><p class="muted small">${asNeeded(m) ? 'По необходимости' : m.plan == null ? 'Факт приёма' : `${m.plan} ${esc(m.unit)} в день`}${m.archived ? ' · в архиве' : ''}${m.start ? ` · с ${esc(m.start)}` : ''}${m.end ? ` · до ${esc(m.end)}` : ''}</p><div class="chips"><button class="chip" data-act="med-mode" data-id="${esc(m.id)}">${asNeeded(m) ? 'Сделать регулярным' : 'По необходимости'}</button><button class="chip" data-act="med-config" data-id="${esc(m.id)}">Изменить</button><button class="chip" data-act="med-archive" data-id="${esc(m.id)}">${m.archived ? 'Вернуть' : 'В архив'}</button></div></div>`).join('')}<button class="btn" data-act="med-add">Добавить препарат</button></section>`;
}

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
  const earliest = days.length && days[0].date.slice(0,7) < shiftMonth(cur,-24) ? days[0].date.slice(0,7) : shiftMonth(cur,-24);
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
      <div class="legend" ${isMale() ? 'hidden' : ''}>
        <span><i class="sw period"></i>Месячные</span>
        <span><i class="sw predicted"></i>Прогноз</span>
        <span><i class="sw fertile"></i>Фертильное окно</span>
        <span><i class="sw ovulation"></i>Овуляция</span>
        <span><i class="sw heart">${HEART}</i>Секс</span>
      </div>
    </div>
    ${isMale() || st.periods.length ? '' : `<section class="card tone-1">
      <h2>Месячных пока нет</h2>
      <p class="muted small">В этом браузере ещё нет отмеченных месячных. Каждый браузер и телефон хранят записи
      отдельно, поэтому историю нужно импортировать здесь: «Настройки» → «Импорт» → таблица из Flo (.xlsx или .csv).</p>
      <button class="btn" data-act="go-settings">Открыть настройки</button>
    </section>`}
    ${months[0] > earliest ? '<div id="cal-top"></div>' : ''}
    ${months.map((ym) => monthGrid(ym, byDate, st, fc, t)).join('')}
    <section class="card" ${isMale() ? 'hidden' : ''}>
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
  const mine = [...ALL_TAGS, ...customTags().filter(t => !ALL_TAGS.some(x => x.id === t.id))];
  const filtered = mine.filter(t => (!isMale() || !FEMALE_SPECIFIC_TAGS.has(t.id)) && (isMale() || !t.maleOnly)).filter(t => state.tagFilter === 'unmapped' ? !TAG_GROUPS.some(g => g.id === t.group) : t.group === state.tagFilter);
  const list = filtered.length
    ? `<ul class="list custom-list">${filtered.map((t) => `<li class="row">
        <span>${['mood','energy','work','sex','body'].includes(t.group) || t.icon?.startsWith('<svg') ? '' : esc(t.icon || '')} ${esc(variantLabel(t.label))} <span class="muted small">· ${esc(variantLabel(TAG_GROUPS.find((g) => g.id === t.group)?.title ?? t.group))}</span></span>
        <div class="tag-tools"><button class="link-inline" data-act="custom-rename" data-val="${esc(t.id)}">Название</button><select data-tag-group="${esc(t.id)}" aria-label="Секция тега">${!TAG_GROUPS.some(g=>g.id===t.group) ? '<option value="" selected disabled>Выбери секцию</option>' : ''}${TAG_GROUPS.map(g => `<option value="${g.id}" ${g.id === t.group ? 'selected' : ''}>${variantLabel(g.title)}</option>`).join('')}</select><button class="icon-btn small" data-act="custom-up" data-val="${esc(t.id)}" aria-label="Выше">↑</button><button class="icon-btn small" data-act="custom-down" data-val="${esc(t.id)}" aria-label="Ниже">↓</button><button class="link-inline" data-act="custom-del" data-val="${esc(t.id)}">${t.hidden ? 'Вернуть' : 'Скрыть'}</button></div>
      </li>`).join('')}</ul>`
    : '';
  return `<details class="card tone-3 tag-manager" id="custom" ${state.tagManagerOpen ? 'open' : ''}>
    <summary>Теги и свои варианты</summary><div class="tag-manager-body">
    <label class="import-mode">Секция<select id="tag-filter">${[...TAG_GROUPS.map(g=>({id:g.id,title:g.title})),{id:'unmapped',title:'Из старых категорий'}].map(g=>`<option value="${g.id}" ${g.id===state.tagFilter?'selected':''}>${variantLabel(g.title)}</option>`).join('')}</select></label>
    <p class="muted small">Добавь свой вариант в любой блок. Иконка — любой эмодзи.</p>

    <div class="custom-form">
      <input id="c-icon" class="c-icon" maxlength="8" placeholder="✨" value="${esc(icon)}" aria-label="Иконка">
      <input id="c-label" maxlength="40" placeholder="Название" value="${esc(label)}" aria-label="Название">
    </div>

    <button class="btn" data-act="custom-add" ${state.tagFilter==='unmapped'?'disabled':''}>Добавить в эту секцию</button>
    ${list || '<p class="muted small">Здесь пока нет тегов.</p>'}
    </div></details>`;
}

function reviewAdditions(items) {
  const current = db.all();
  const dates = new Set(current.map(d => d.date));
  const pending = pendingAdditions(current,items);
  const missing = new Set(items.filter(item => !dates.has(item.date)).map(item => item.date));
  if (!pending.length) {
    alert(missing.size ? 'Подходящих записей нет. Открой дневник с прежней иконки и проверь, что история на месте.'
      : 'Дополнять нечего. Все отметки уже есть или заполнены иначе.');
    return;
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'history-review';
  dialog.setAttribute('aria-labelledby','history-title');
  let previous = '';
  const rows = pending.map(({date,field,value,hint,review},i) => {
    const heading = date === previous ? '' : `<h3>${date.split('-').reverse().join('.')}</h3>`;
    previous = date;
    const label = field === 'tag' ? variantLabel(TAG_LABEL[value]) :
      FIELDS[field][0]+' · '+variantLabel(FIELDS[field][1].find(([id]) => id === value)[1]);
    return `${heading}<label><input type="checkbox" value="${i}" ${review ? '' : 'checked'}>
      <span>${esc(label)}<small>${review ? 'Проверь · ' : ''}${esc(hint)}</small></span></label>`;
  }).join('');
  dialog.innerHTML = `<h2 id="history-title">Дополнить историю</h2>
    <div class="history-scroll"><p class="small">Только новые теги и пустые поля. Проверь отметки по заметкам и убери лишние.
    Существующие ответы и настройки сохранятся независимо от режима импорта.</p>
    ${missing.size ? `<p>Пропущено дат без записи на устройстве · ${missing.size}</p>` : ''}${rows}</div>
    <div class="history-actions"><button type="button">Отмена</button><button type="button" class="btn"></button></div>`;
  const boxes = [...dialog.querySelectorAll('input')];
  const [cancel,apply] = dialog.querySelectorAll('button');
  const selected = () => boxes.filter(box => box.checked).map(box => pending[Number(box.value)]);
  function refresh() {
    const count = selected().length;
    apply.disabled = !count;
    apply.textContent = 'Добавить · '+count;
  }
  refresh();
  dialog.addEventListener('change',refresh);
  dialog.addEventListener('close', () => dialog.remove(),{once:true});
  cancel.onclick = () => dialog.close();
  apply.onclick = () => {
    const selection = selected();
    dialog.close();
    enqueue(async () => {
      const updated = supplementDays(db.all(),selection);
      if (!updated.length) return toast('Новых отметок нет');
      await db.snapshot();
      await db.putMany(updated);
      render();
      toast('Дополнено дней · '+updated.length);
    });
  };
  document.body.append(dialog);
  dialog.showModal();
}


function renderSettings() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  view.innerHTML = `
    <header class="top"><div class="top-title">Настройки</div></header>
    <section class="card">
      <h2>Тема</h2>
      <div class="themes">${(isMale() ? [...THEMES.filter(t=>['b7','b8'].includes(t.id)),...THEMES.filter(t=>!['b7','b8'].includes(t.id))] : THEMES).map((t) => `<button class="theme-opt ${t.id === currentTheme() ? 'on' : ''}" data-act="theme" data-val="${t.id}" data-theme="${t.id}">
        <span class="dots"><i style="background: var(--t1)"></i><i style="background: var(--t2)"></i><i style="background: var(--t3)"></i></span>
        <span>${esc(t.name)}</span>
      </button>`).join('')}</div>
    </section>
    ${displaySettings()}
    ${medicationSettings()}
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
      <p class="small"><b>Дополнить историю</b> · выбери JSON с дополнениями. Перед сохранением можно проверить каждую отметку. Настройки ниже относятся только к полным копиям.</p>
      <p class="muted small">Подходит таблица из Flo (.xlsx или .csv) с колонками «Начало месячных», «Конец месячных»
      и «Дата секса» (или start_date, end_date, sex_date), а также JSON-бэкап этого приложения.
      По умолчанию добавляются только отсутствующие даты. Для восстановления изменённых дней выбери замену. Перед импортом сохраняется локальная копия.</p>
      <label class="import-mode">Совпадающие даты<select id="import-mode"><option value="keep">Оставить записи на телефоне</option><option value="replace">Заменить днями из файла</option></select></label>
      <label class="import-mode"><input type="checkbox" id="import-settings"> Восстановить настройки и названия тегов из файла</label>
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
      <h2>Данные · v13</h2><button class="btn ghost" data-act="refresh-app">Проверить обновление</button>
      <div class="stack"><button class="btn ghost" data-act="recovery-export" data-val="before-v2">Скачать копию до версии 2</button><button class="btn ghost" data-act="recovery-export" data-val="before-import">Скачать копию до последнего импорта</button></div>
      <p class="small"><b>В этом браузере:</b> ${dataSummary()}</p>
      <p class="muted small">Все записи хранятся только на этом устройстве и никуда не отправляются.
      У каждого браузера и телефона своё хранилище: импорт в одном не появится в другом.
      Если удалить приложение с экрана Домой, данные удалятся вместе с ним, поэтому иногда делай бэкап.</p>
    </section>`;

  document.getElementById('section-order').addEventListener('toggle', e => { if(e.target.isConnected) state.sectionOrderOpen=e.target.open; });
  document.getElementById('custom').addEventListener('toggle', e => { if(e.target.isConnected) state.tagManagerOpen=e.target.open; });
  document.getElementById('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      await saving;
      const data = /\.xlsx$/i.test(file.name)
        ? tablesToHistory((await readXlsx(await file.arrayBuffer())).map((sh) => sh.rows))
        : parseImport(await file.text());
      if (data.additions) {
        reviewAdditions(data.additions);
        return;
      }
      if (data.days) {
        const replace = document.getElementById('import-mode').value === 'replace';
        const restoreSettings = document.getElementById('import-settings').checked;
        await db.snapshot();
        const existing = new Set(db.all().map(d => d.date));
        const incoming = data.days.filter(d => replace || !existing.has(d.date));
        await db.putMany(incoming);
        if (restoreSettings) {
          for (const t of data.custom) updateCustom(t.id,t);
          if (data.settings) { setSettings(data.settings); applyTheme(isMale() ? settings().male_theme || 'b7' : settings().female_theme || 'b1'); }
        } else if (data.settings?.medications) {
          const meds = settings().medications;
          setSettings({medications:[...meds,...data.settings.medications.filter(m => !meds.some(x => x.id === m.id))]});
        }
        mergeCustom(data.custom);
        localStorage.setItem('backup_extra',JSON.stringify({...JSON.parse(localStorage.getItem('backup_extra') || '{}'),...data.extra}));
        toast(`Импортировано: ${incoming.length}; оставлено: ${data.days.length-incoming.length}`);
      } else {
        await db.snapshot();
        await importHistory(data);
      }
      render();
    } catch (err) {
      toast(`Не получилось: ${err.message}`);
    } finally {
      e.target.value = '';
    }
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
  { id: 'b7', name: 'Чёрный и голубой' },
  { id: 'b8', name: 'Белый и голубой' },
];

const currentTheme = () => document.documentElement.dataset.theme;

function applyTheme(id) {
  if (!THEMES.some((t) => t.id === id)) return;
  document.documentElement.dataset.theme = id;
  localStorage.setItem('theme', id);
  setSettings({[isMale() ? 'male_theme' : 'female_theme']:id});
  syncThemeColor();
}

// Цвет статус-бара берём из фона текущей темы.
function syncThemeColor() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
}

// ---------- Общее ----------

function render() {
  view.classList.toggle('day-view',state.tab === 'today');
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

let saving = Promise.resolve();
function enqueue(fn) {
  saving = saving.then(fn).catch(err => { console.error(err); toast(`Не удалось сохранить: ${err.message}`); });
  return saving;
}
view.addEventListener('change', e => {
  if (e.target.dataset.showField) {
    const hidden = new Set(settings().hidden_fields || []);
    const key = e.target.dataset.showField;
    if (e.target.checked) hidden.delete(key); else hidden.add(key);
    setSettings({hidden_fields:[...hidden]});
  }
  if (e.target.id === 'tag-filter') {
    readCustomForm(); state.tagFilter=e.target.value;
    if (TAG_GROUPS.some(g=>g.id===state.tagFilter)) state.custom.group=state.tagFilter;
    render();
  }
  if (e.target.dataset.tagGroup) {
    updateCustom(e.target.dataset.tagGroup,{group:e.target.value}); render();
  }
  if (e.target.id === 'pain-intensity') {
    const n = e.target.value === '' ? null : Number(e.target.value);
    if (n != null && (!Number.isFinite(n) || n < 0 || n > 10)) return toast('Интенсивность от 0 до 10');
    const date = state.date;
    enqueue(() => updateDay(d => { d.symptom_details.pain_lower_abdomen = {...d.symptom_details.pain_lower_abdomen,intensity:n}; },false,date));
  }
});
view.addEventListener('click', (e) => {
  // Перерисовка пересоздаёт поле минут, поэтому введённое значение забираем до любого действия.
  if (state.workoutForm) readMinutes();
  const seg = e.target.closest('.seg button');
  if (seg) return onSegment(seg.parentElement.dataset.seg, seg.dataset.val);
  const el = e.target.closest('[data-act]');
  if (el?.dataset.act === 'note-open') return openNote();
  if (el) {
    const action = actions[el.dataset.act];
    if (action) enqueue(() => action(el));
  }
});

// Заметку сохраняем без перерисовки, чтобы не сбивать фокус и клавиатуру.
// Дату фиксируем сразу: за время задержки можно успеть переключить день.
view.addEventListener('input', (e) => {
  if (e.target.id !== 'note') return;
  saveNote(e.target.value,state.date);
});

document.querySelector('.tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) enqueue(() => {
    if (b.dataset.tab === 'today' && state.tab === 'today') selectDate(today());
    else setTab(b.dataset.tab);
  });
});

// Короткое переключение в другое приложение не сбрасывает выбранную вкладку.
let openedOn = today();
let openedPart = startSection(openedOn,openedOn,new Date().getHours());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const now = today();
  const part = startSection(now,now,new Date().getHours());
  if (openedOn === now && part === openedPart) return;
  if (document.querySelector('dialog[open]')) return;
  if (state.date === openedOn) {
    state.date = now;
    state.page = part;
    if (openedOn !== now) {
      state.workoutForm = null;
      state.openTopics.clear();
    }
    enqueue(render);
  }
  openedOn = now;
  openedPart = part;
});

try {
  await db.open();
  loadCustom();
  if (isMale()) applyTheme(settings().male_theme || 'b7');
  document.title = isMale() ? 'Дневник самочувствия' : 'Мой цикл';
  syncThemeColor();
  render();
} catch (error) {
  view.innerHTML = `<section class="card"><h2>Не удалось открыть хранилище</h2><p>${esc(error.message)}</p><p>Закрой и снова открой приложение. Существующие данные не удалялись.</p></section>`;
}

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js');
}
