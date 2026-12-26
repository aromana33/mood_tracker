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
      { id: 'anxiety', label: 'Тревожность', icon: '😰' },
      { id: 'low_mood', label: 'Подавленность', icon: '😞' },
      { id: 'self_criticism', label: 'Самокритика', icon: '🫣' },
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
      { id: 'sex', label: 'Секс (тип защиты не указан)', icon: '💞', hidden: true },
      { id: 'sex_protected', label: 'Секс с защитой', icon: '🔐' },
      { id: 'sex_unprotected', label: 'Секс без защиты', icon: '🔓' },
      { id: 'nocturnal_emission', label: 'Поллюции', maleOnly: true },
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

// Перемещение меняет только отображение, не исторические записи.
export const TAG_MOVES = {
  high_energy: 'energy', no_energy_morning: 'energy', fatigue: 'energy',
  c_pozdno_legla_vchera: 'energy', c_rano_vstala_segodnya: 'energy', c_sonlivost: 'energy', c_spala_dnem: 'energy',
  stress: 'work', c_trudogolizm: 'work', sweet_craving: 'food',
  c_nebolshaya_boleznennost_pri_pa: 'sex', c_trevozhnost: 'mood',
};
TAG_GROUPS.push({ id: 'energy', title: 'Энергия и сон', tags: [] }, { id: 'work', title: 'Работа и нагрузка', tags: [] }, { id: 'rest', title: 'Отдых и события', tags: [] });
for (const g of TAG_GROUPS) {
  for (const t of [...g.tags]) if (TAG_MOVES[t.id] && TAG_MOVES[t.id] !== g.id) {
    g.tags = g.tags.filter(x => x.id !== t.id);
    TAG_GROUPS.find(x => x.id === TAG_MOVES[t.id]).tags.push(t);
  }
}
// Группы для дневника. Пользовательские теги и перенесённые варианты
// остаются в своей секции, даже если их нет в списке ниже.
export const TOPICS = {
  mood: [
    ['Приятные эмоции','calm confidence c_nezhnost joy inspired proud playful c_empatichnost'],
    ['Сложные эмоции','irritable c_obidchivost anxiety c_trevozhnost low_mood self_criticism apathy tearful self_doubt mood_swings'],
  ],
  energy: [
    ['Особенности дня','hard_waking c_sonlivost c_spala_dnem mental_fatigue physical_fatigue'],
    ['Ночью и утром','sleep_onset night_waking bathroom_overnight early_waking rested'],
    ['Сновидения','dream_pleasant dream_vivid dream_anxious dream_work dream_nightmare'],
  ],
  work: [
    ['Как прошёл день','c_rabotala_iz_doma many_meetings many_decisions hard_decisions deep_work urgent_slides switching emergencies overtime'],
    ['Что беспокоило','stress work_pressure difficult_talk outcome_worry uncertainty work_conflict responsibility'],
    ['Что удалось','praise work_success productive competent stood_ground colleagues'],
  ],
  body: [
    ['Цикл и грудь','pain_lower_abdomen breast_pain c_uvelichennaya_grud c_vydeleniya'],
    ['Голова и тело','headache neck_tension right_shoulder_pain upper_back_pain back_pain muscle_pain swelling'],
    ['ЖКТ','bloating stomach_discomfort stool_issues'],
  ],
  rest: [
    ['Вдвоём','home_together date_night hugs heart_to_heart misunderstanding quarrel'],
    ['Дома','board_games movies video_games reading hobby resting chores screen_time alone_time'],
    ['Вне дома и встречи','rest_walk shopping dining_out events friends family'],
  ],
};
const additions = {
  mood: [['inspired','Воодушевление'],['proud','Довольна собой'],['self_doubt','Неуверенность в себе'],['joy','Радость'],['calm','Спокойствие'],['confidence','Уверенность в себе'],['apathy','Апатия'],['c_nezhnost','Нежность'],['c_empatichnost','Эмпатичность'],['c_obidchivost','Обидчивость']],
  energy: [
    ['mental_fatigue','Умственная усталость'],['physical_fatigue','Физическая усталость'],
    ['sleep_onset','Долго не могла заснуть'],['night_waking','Просыпалась ночью'],
    ['bathroom_overnight','Вставала ночью в туалет'],['early_waking','Проснулась раньше будильника'],['rested','Проснулась отдохнувшей'],
    ['dream_pleasant','Приятные сны'],['dream_vivid','Странные или яркие сны'],['dream_anxious','Тревожные сны'],
    ['dream_work','Снилась работа'],['dream_nightmare','Кошмары'],
    ['c_pozdno_legla_vchera','Поздно легла вчера'],['c_rano_vstala_segodnya','Рано встала сегодня'],['c_sonlivost','Сонливость'],['c_spala_dnem','Спала днём'],['hard_waking','Тяжело просыпалась']],
  work: [
    ['c_rabotala_iz_doma','Работала из дома'],['many_decisions','Много решений'],['deep_work','Сложная аналитика'],
    ['urgent_slides','Срочные презентации и подготовка'],['switching','Много переключений'],['emergencies','Пожары и внеплановые задачи'],
    ['work_pressure','Давление руководства'],['difficult_talk','Сложный разговор'],['outcome_worry','Переживания за результат'],
    ['uncertainty','Неопределённость'],['responsibility','Высокая ответственность'],['praise','Получила похвалу'],
    ['productive','Продуктивный день'],['competent','Чувствовала себя компетентной'],['stood_ground','Отстояла свою позицию'],
    ['colleagues','Приятное общение с коллегами'],['c_trudogolizm','Трудоголизм'],['many_meetings','Много встреч'],['work_conflict','Конфликт'],['overtime','Работала допоздна'],['hard_decisions','Сложные решения'],['work_success','Удалось решить сложную задачу'],['work_disconnect','Не могу отключиться от работы']],
  body: [
    ['neck_tension','Напряжение в шее и плечах'],['right_shoulder_pain','Боль в правом плече'],
    ['upper_back_pain','Боль в верхней части спины'],['stomach_discomfort','Дискомфорт в желудке'],
    ['c_uvelichennaya_grud','Увеличенная грудь'],['c_zabolela','Заболела'],['c_vydeleniya','Выделения'],['swelling','Отёчность']],
  sex: [['c_nebolshaya_boleznennost_pri_pa','Болезненность при ПА']],
  food: [['salt_craving','Тяга к солёному']],
  rest: [
    ['home_together','Вечер дома вдвоём'],['date_night','Свидание'],['hugs','Много обнимались'],
    ['heart_to_heart','Душевно поговорили'],['misunderstanding','Недопонимание'],
    ['board_games','Настолки'],['movies','Фильм или сериал'],['video_games','Видеоигры'],['reading','Чтение'],
    ['shopping','Шопинг'],['dining_out','Кафе или ресторан'],['events','Мероприятие или выставка'],['family','Время с семьёй'],
    ['resting','Просто лежала и отдыхала'],['chores','Домашние дела'],['screen_time','Много времени в телефоне'],
    ['friends','Встреча с друзьями'],['couple_time','Время вдвоём'],['alone_time','Время наедине с собой'],['hobby','Хобби'],['rest_walk','Прогулка'],['busy_day','Насыщенный день'],['quiet_day','Спокойный день'],['quarrel','Поссорились'],['pleasant_event','Приятное событие']],
};
for (const g of TAG_GROUPS) g.tags.push(...(additions[g.id] || []).map(([id,label]) => ({id,label})));

// Старые отметки видны в отмеченные дни, ID и данные не меняются.
const legacy = new Set(['high_energy','no_energy_morning','fatigue','c_pozdno_legla_vchera','c_rano_vstala_segodnya',
  'c_dolgo_spala_utrom','c_bol_v_spine','food_high_protein','food_fastfood','salt_craving','work_disconnect','couple_time','c_trudogolizm']);
export const ALL_TAGS = TAG_GROUPS.flatMap((g) => g.tags);
export const TAG_LABEL = Object.fromEntries(ALL_TAGS.map((t) => [t.id, t.label]));
export const TAG_ICON = Object.fromEntries(ALL_TAGS.map((t) => [t.id, t.icon]));

// Встроенные варианты каждого блока; свои добавляются после них (см. custom.js).
for (const t of ALL_TAGS) if (legacy.has(t.id)) t.hidden = true;
const BUILT_IN = TAG_GROUPS.map((g) => [...g.tags]);

// Пересобирает блоки и справочники со своими вариантами. Массивы и объекты меняются на месте,
// чтобы все модули, которые их импортировали, видели актуальный список.
export function applyCustomTags(custom) {
  const built = BUILT_IN.flat();
  const merged = built.map(t => ({ ...t, group: TAG_GROUPS.find((g,i) => BUILT_IN[i].some(x => x.id === t.id)).id }));
  for (const t of custom) {
    const i = merged.findIndex(x => x.id === t.id);
    const moved = { hidden: t.hidden ?? (legacy.has(t.id) || merged[i]?.hidden), ...t, group: t.mapped ? t.group : (TAG_MOVES[t.id] || t.group) };
    if (i >= 0) merged[i] = { ...merged[i], ...moved };
    else merged.push(moved);
  }
  TAG_GROUPS.forEach(g => { g.tags = merged.filter(t => t.group === g.id).map((t,i) => ({...t, order: t.order ?? i})).sort((a,b) => a.order - b.order); });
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
  { id: 'none', label: 'Не было' },
  { id: 'low', label: 'Небольшое желание' },
  { id: 'medium', label: 'Явное желание' },
  { id: 'high', label: 'Очень сильное желание' },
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
  return {
    mood_morning: null, mood_day: null, mood_evening: null,
    work_outlook: null, emotional_load: null, work_switch_off: null,
    sleep_bedtime: null, sleep_wake_time: null, nap_duration_range: null, mood_score: null, energy_morning: null, energy_day: null, energy_evening: null, sleep_duration_range: null, sleep_quality: null, workload: null, work_satisfaction: null, recovery: null, alcohol_amount: null, medications: {}, symptom_details: {}, date, period: null, period_auto: false, tags: [], appetite: null, libido: null, food_amount: null, water: 0, workouts: [], note: '' };
}

// Пустой день не храним: удобнее для экспорта и для точек «заполнено» в календаре.
export function isEmptyDay(d) {
  const base = emptyDay(d.date);
  return Object.entries(d).every(([key, value]) => {
    if (key === 'date' || key === 'period_auto') return true;
    if (Array.isArray(value)) return value.length === 0;
    if (value && typeof value === 'object') return Object.keys(value).length === 0;
    if (key === 'note') return !String(value || '').trim();
    if (key === 'water') return !value;
    return value == null || value === '' || (key in base && value === base[key]);
  });
}

// Канонический ID для подсчётов. Сами исторические ID в днях не меняются.
export function canonicalTag(id) {
  if (id === 'c_trevozhnost') return 'anxiety';
  const tag = ALL_TAGS.find(t => t.id === id);
  return tag ? ALL_TAGS.find(t => t.label.toLowerCase() === tag.label.toLowerCase())?.id || id : id;
}
