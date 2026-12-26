// Простая модель цикла по отмеченным дням месячных. Чистые функции без доступа к хранилищу:
// на вход массив дней, на выход — числа. Так их легко проверить отдельно.

import { addDays, diffDays } from './dates.js';
import { FLOW_IDS, PERIOD_UNKNOWN, canonicalTag } from './schema.js';

export const DEFAULT_CYCLE = 28;
export const DEFAULT_PERIOD = 5;
const HISTORY = 6; // сколько последних циклов берём в среднее
const MIN_CYCLE = 15;
const MAX_CYCLE = 60;
// Разрыв до 2 дней внутри месячных не делит их на два эпизода.
const MAX_GAP = 2;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

// Эпизоды месячных: [{start, end, known}], отсортированы по дате.
// known=false — из импорта известно только начало (один день без интенсивности),
// такой эпизод для длительности не годится. Импорт с концом месячных даёт эпизод длиннее дня — он годится.
export function periods(days) {
  const flow = days.filter((d) => FLOW_IDS.includes(d.period)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const out = [];
  for (const { date, period } of flow) {
    const last = out[out.length - 1];
    if (last && diffDays(last.end, date) <= MAX_GAP + 1) {
      last.end = date;
      last.known = true;
    } else out.push({ start: date, end: date, known: period !== PERIOD_UNKNOWN });
  }
  return out;
}

export function stats(days) {
  const eps = periods(days);
  const lengths = [];
  for (let i = 1; i < eps.length; i++) {
    const len = diffDays(eps[i - 1].start, eps[i].start);
    if (len >= MIN_CYCLE && len <= MAX_CYCLE) lengths.push(len);
  }
  const recent = lengths.slice(-HISTORY);
  const durations = eps.filter((e) => e.known).slice(-HISTORY).map((e) => diffDays(e.start, e.end) + 1);
  const cycleLen = recent.length ? median(recent) : DEFAULT_CYCLE;
  // Полуразмах последних циклов; 0 — циклы ровные, разброс не показываем.
  const spread = recent.length >= 2 ? Math.round((Math.max(...recent) - Math.min(...recent)) / 2) : 0;
  return {
    periods: eps,
    lengths,
    cycleLen,
    periodLen: durations.length ? median(durations) : DEFAULT_PERIOD,
    spread,
    lastStart: eps.length ? eps[eps.length - 1].start : null,
    // Пока циклов меньше двух, длина — значение по умолчанию.
    reliable: recent.length >= 2,
  };
}

export const PHASES = {
  menstrual: 'Менструальная фаза',
  follicular: 'Фолликулярная фаза',
  ovulatory: 'Овуляторная фаза',
  luteal: 'Лютеиновая фаза',
};

// Фаза по номеру дня цикла. Овуляция ≈ за 14 дней до следующих месячных.
export function phaseOf(dayN, cycleLen, periodLen) {
  const ovu = cycleLen - 14;
  if (dayN <= periodLen) return 'menstrual';
  if (dayN >= ovu - 2 && dayN <= ovu + 1) return 'ovulatory';
  if (dayN < ovu - 2) return 'follicular';
  return 'luteal';
}

// Положение даты в цикле. null, если до этой даты не было отмеченных месячных.
export function position(date, st) {
  const start = [...st.periods].reverse().find((p) => p.start <= date)?.start;
  if (!start) return null;
  const dayN = diffDays(start, date) + 1;
  // В завершённом цикле уже есть точная дата следующей записи.
  const recordedNext = st.periods.find(p => p.start > date)?.start ?? null;
  const next = recordedNext ?? addDays(start, st.cycleLen);
  return {
    start,
    dayN,
    phase: phaseOf(dayN, st.cycleLen, st.periodLen),
    recordedNext,
    nextStart: next,
    daysToNext: diffDays(date, next),
    late: date > next,
  };
}

// Ожидаемые начала следующих count циклов, считая от сегодняшнего дня from.
// Небольшая задержка: ждём месячные с сегодняшнего дня. Если отметок давно не было,
// переносим прогноз на ближайший цикл по средней длине.
function upcomingStarts(st, from, count) {
  let start = addDays(st.lastStart, st.cycleLen);
  while (diffDays(start, from) > 7) start = addDays(start, st.cycleLen);
  if (start < from) start = from;
  return Array.from({ length: count }, (_, i) => addDays(start, st.cycleLen * i));
}

// День цикла и длина этого цикла для любой даты. Прошлые циклы — по фактическим месячным,
// текущий — до ожидаемых месячных, будущие — по прогнозу. null — дата раньше всей истории.
export function dayInfo(date, st, from) {
  if (!st.lastStart) return null;
  const nextExpected = upcomingStarts(st, from, 1)[0];
  if (date < nextExpected) {
    const starts = st.periods.map((p) => p.start);
    let i = -1;
    for (let lo = 0, hi = starts.length - 1; lo <= hi;) {
      const m = (lo + hi) >> 1;
      if (starts[m] <= date) { i = m; lo = m + 1; } else hi = m - 1;
    }
    if (i < 0) return null;
    const next = starts[i + 1] ?? nextExpected;
    return { dayN: diffDays(starts[i], date) + 1, len: diffDays(starts[i], next) };
  }
  const starts = upcomingStarts(st, from, 6).filter((s) => s <= date);
  return { dayN: diffDays(starts[starts.length - 1], date) + 1, len: st.cycleLen };
}

export const cycleDay = (date, st, from) => dayInfo(date, st, from)?.dayN ?? null;

// 'ovulation' | 'fertile' | null — по длине конкретного цикла (овуляция ≈ за 14 дней до следующих месячных).
export function fertilityOf(info) {
  if (!info) return null;
  const ovu = info.len - 14;
  if (info.dayN === ovu) return 'ovulation';
  if (info.dayN >= ovu - 5 && info.dayN <= ovu + 1) return 'fertile';
  return null;
}

// Прогноз на календарь: даты ожидаемых месячных и окна фертильности на count циклов вперёд.
export function forecast(st, from, count = 4) {
  if (!st.lastStart) return { period: new Set(), fertile: new Set(), ovulation: new Set() };
  const period = new Set();
  const fertile = new Set();
  const ovulation = new Set();
  // Текущий цикл тоже включаем: оставшиеся дни идущих месячных и его фертильное окно.
  // Прошедшие и уже отмеченные даты календарь сам не показывает как прогноз.
  const starts = [st.lastStart, ...upcomingStarts(st, from, count)];
  starts.forEach((s) => {
    for (let k = 0; k < st.periodLen; k++) period.add(addDays(s, k));
    const ovu = addDays(s, st.cycleLen - 15);
    ovulation.add(ovu);
    for (let k = -5; k <= 1; k++) fertile.add(addDays(ovu, k));
  });
  return { period, fertile, ovulation };
}

// «Что обычно бывает в эти дни»: доля прошлых циклов, в которых тег встречался
// в окне ±1 день от того же дня цикла. Учитываем только циклы с отметками в этом окне.
export function typicalTags(days, st, dayN, minCycles = 2) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const starts = st.periods.map((p) => p.start);
  const counts = new Map();
  let cycles = 0;
  for (let i = 0; i < starts.length - 1; i++) {
    const window = [];
    for (let n = dayN - 1; n <= dayN + 1; n++) {
      const date = addDays(starts[i], n - 1);
      if (date >= starts[i + 1]) continue;
      const d = byDate.get(date);
      if (d) window.push(d);
    }
    if (!window.length) continue;
    cycles++;
    const seen = new Set(window.flatMap((d) => d.tags.map(canonicalTag)));
    for (const t of seen) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  if (cycles < minCycles) return { cycles, tags: [] };
  const tags = [...counts]
    .map(([id, c]) => ({ id, share: c / cycles }))
    .filter((t) => t.share >= 0.5)
    .sort((a, b) => b.share - a.share);
  return { cycles, tags };
}
