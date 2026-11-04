// Справочник всех отмечаемых полей. id — стабильные имена колонок в экспорте: не переименовывать,
// иначе старые данные разъедутся с новыми. Добавлять новые теги можно свободно.
// icon — эмодзи для чипа (на iPhone их рисует система) или SVG-строка из icons.js.

import { SYMPTOM_ICONS as S } from './icons.js';

// Значения поля period: normal — месячные без уточнения, light/medium/heavy — мало/средние/обильные,
// unknown — дни из импорта без интенсивности, spotting — мажущие (не месячные, остались от первой версии).
export const PERIOD_NORMAL = 'normal';
export const PERIOD_HEAVY = 'heavy';
export const PERIOD_UNKNOWN = 'unknown';
export const SPOTTING = 'spotting';

export const PERIOD_FLOW = [
  { id: 'light', label: 'Мало выделений' },
  { id: 'medium', label: 'Средние' },
  { id: 'heavy', label: 'Обильные' },
];

// Сколько дней после отмеченного начала месячных заполнять автоматически (period_auto=true).
export const AUTO_PERIOD_DAYS = 5;

// Мажущие не считаются месячными и началом цикла.
export const FLOW_IDS = ['light', 'medium', PERIOD_NORMAL, PERIOD_HEAVY, PERIOD_UNKNOWN];

export const TAG_GROUPS = [
  {
    id: 'mood',
    title: 'Настроение',
    tags: [
      { id: 'playful', label: 'Игривость', icon: '😜' },
      { id: 'high_energy', label: 'Много энергии', icon: '⚡️' },
      { id: 'no_energy_morning', label: 'Нет сил утром', icon: '😴' },
      { id: 'irritable', label: 'Раздражительность', icon: '😠' },
      { id: 'tearful', label: 'Плаксивость', icon: '😢' },
      { id: 'mood_swings', label: 'Перепады настроения', icon: '🎢' },
      { id: 'anxiety', label: 'Тревога', icon: '😰' },
      { id: 'low_mood', label: 'Подавленность', icon: '😞' },
      { id: 'self_criticism', label: 'Жёсткая самокритика', icon: '🫣' },
      { id: 'stress', label: 'Стресс', icon: '🤯' },
    ],
  },
  {
    id: 'body',
    title: 'Симптомы',
    tags: [
      { id: 'pain_lower_abdomen', label: 'Боль внизу живота', icon: S.pain_lower_abdomen },
      { id: 'back_pain', label: 'Боль в пояснице', icon: S.back_pain },
      { id: 'breast_pain', label: 'Чувствительная грудь', icon: S.breast_pain },
      { id: 'headache', label: 'Головная боль', icon: S.headache },
      { id: 'muscle_pain', label: 'Боль в мышцах', icon: S.muscle_pain },
      { id: 'bloating', label: 'Вздутие', icon: S.bloating },
      { id: 'stool_issues', label: 'Проблемы со стулом', icon: S.stool_issues },
      { id: 'acne', label: 'Прыщи', icon: S.acne },
      { id: 'fatigue', label: 'Усталость', icon: S.fatigue },
      { id: 'sweet_craving', label: 'Тяга к сладкому', icon: S.sweet_craving },
    ],
  },
  {
    id: 'sex',
    title: 'Секс и желание',
    tags: [
      // Из импорта Flo: известна только дата. Чип виден лишь в дни, где он стоит.
      { id: 'sex', label: 'Секс (из импорта)', icon: '💞', hidden: true },
      { id: 'sex_protected', label: 'Секс с защитой', icon: '🔐' },
      { id: 'sex_unprotected', label: 'Секс без защиты', icon: '🔓' },
      { id: 'masturbation', label: 'Мастурбация', icon: '💗' },
    ],
  },
  {
    id: 'food',
    title: 'Питание',
    tags: [
      { id: 'food_alcohol', label: 'Алкоголь', icon: '🍷' },
      { id: 'food_fastfood', label: 'Фастфуд', icon: '🍟' },
      { id: 'food_caffeine', label: 'Кофеин', icon: '☕️' },
      { id: 'food_high_protein', label: 'Много белка', icon: '🍗' },
    ],
  },
];

export const ALL_TAGS = TAG_GROUPS.flatMap((g) => g.tags);
export const TAG_LABEL = Object.fromEntries(ALL_TAGS.map((t) => [t.id, t.label]));
export const TAG_ICON = Object.fromEntries(ALL_TAGS.map((t) => [t.id, t.icon]));

// Встроенные варианты каждого блока; свои добавляются после них (см. custom.js).
const BUILT_IN = TAG_GROUPS.map((g) => [...g.tags]);

// Пересобирает блоки и справочники со своими вариантами. Массивы и объекты меняются на месте,
// чтобы все модули, которые их импортировали, видели актуальный список.
export function applyCustomTags(custom) {
  TAG_GROUPS.forEach((g, i) => { g.tags = [...BUILT_IN[i], ...custom.filter((t) => t.group === g.id)]; });
  ALL_TAGS.splice(0, ALL_TAGS.length, ...TAG_GROUPS.flatMap((g) => g.tags));
  for (const obj of [TAG_LABEL, TAG_ICON]) for (const k of Object.keys(obj)) delete obj[k];
  for (const t of ALL_TAGS) { TAG_LABEL[t.id] = t.label; TAG_ICON[t.id] = t.icon; }
}

// Поля с одним значением на день. Повторный тап снимает выбор.
export const APPETITE = [
  { id: 'low', label: 'Аппетит снижен', icon: '🥄' },
  { id: 'normal', label: 'Аппетит обычный', icon: '🍽️' },
  { id: 'high', label: 'Аппетит повышен', icon: '🍔' },
];

export const LIBIDO = [
  { id: 'high', label: 'Сильное желание', icon: '❤️‍🔥' },
  { id: 'medium', label: 'Среднее желание', icon: '❤️' },
  { id: 'low', label: 'Слабое желание', icon: '🤍' },
];

// Сколько съела относительно своей нормы калорий — на глаз.
export const FOOD_AMOUNT = [
  { id: 'under', label: 'Недоедала', icon: '🥢' },
  { id: 'normal', label: 'Примерно в норме', icon: '🥗' },
  { id: 'over', label: 'Переела', icon: '🍕' },
];

export const WORKOUT_TYPES = [
  { id: 'strength', label: 'Силовая', icon: '🏋️' },
  { id: 'cardio', label: 'Кардио', icon: '🏃‍♀️' },
  { id: 'yoga', label: 'Йога', icon: '🧘‍♀️' },
  { id: 'stretching', label: 'Растяжка', icon: '🤸‍♀️' },
  { id: 'walk', label: 'Прогулка', icon: '🚶‍♀️' },
  { id: 'other', label: 'Другое', icon: '✨' },
];

export const WORKOUT_FEEL = [
  { id: 'easy', label: 'Легко' },
  { id: 'ok', label: 'Нормально' },
  { id: 'hard', label: 'Тяжело' },
];

export function emptyDay(date) {
  return { date, period: null, period_auto: false, tags: [], appetite: null, libido: null, food_amount: null, water: 0, workouts: [], note: '' };
}

// Пустой день не храним: удобнее для экспорта и для точек «заполнено» в календаре.
export function isEmptyDay(d) {
  return !d.period && !d.tags.length && !d.appetite && !d.libido && !d.food_amount
    && !d.water && !d.workouts.length && !d.note.trim();
}
