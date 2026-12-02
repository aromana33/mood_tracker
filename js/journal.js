// Настройки и новые необязательные поля дневника. Старые ID остаются неизменными.
export const FIELDS = {
  mood_score: ['Общее настроение', [['1','😞 1'],['2','🙁 2'],['3','😐 3'],['4','🙂 4'],['5','😁 5']]],
  energy_morning: ['Энергия утром', [['low','Мало сил'],['normal','Обычно'],['high','Много сил']]],
  energy_day: ['Энергия днём', [['low','Мало сил'],['normal','Обычно'],['high','Много сил']]],
  energy_evening: ['Энергия вечером', [['low','Мало сил'],['normal','Обычно'],['high','Много сил']]],
  sleep_duration_range: ['Сон прошлой ночью', [['under6','Менее 6 ч'],['6to7','6–7 ч'],['7to8','7–8 ч'],['8to9','8–9 ч'],['9plus','9+ ч']]],
  nap_duration_range: ['Дневной сон · примерно', [['under30','До 30 мин'],['30to60','30–60 мин'],['1to2','1–2 ч'],['2plus','2+ ч']]],
  sleep_quality: ['Качество сна', [['low','Плохое'],['normal','Обычное'],['high','Хорошее']]],
  workload: ['Рабочая нагрузка', [['none','Не работала'],['low','Низкая'],['normal','Обычная'],['high','Высокая'],['overload','Перегрузка']]],
  work_satisfaction: ['Удовлетворённость работой', [['low','Не довольна'],['normal','Нормально'],['high','Довольна']]],
  recovery: ['Восстановление', [['none','Не успела отдохнуть'],['some','Немного отдохнула'],['good','Хорошо отдохнула']]],
  alcohol_amount: ['Алкоголь', [['none','Не пила'],['low','Мало'],['medium','Средне'],['high','Много'],['unknown','Был алкоголь']]],
};
export const SECTIONS = [['mood','Настроение'],['energy','Энергия и сон'],['work','Работа и нагрузка'],['body','Цикл и симптомы'],['sex','Секс и желание'],['medications','Препараты'],['food','Питание'],['activity','Активность'],['rest','Отдых и события'],['note','Заметка дня']];
export function sectionOrder() {
  const saved = settings().section_order || [];
  return [...new Set([...saved,...SECTIONS.map(([id]) => id)])].filter(id => SECTIONS.some(([key]) => key === id));
}
export const DEFAULT_MEDICATIONS = [
  { id: 'iron', name: 'Железо', unit: 'табл.', plan: 2 },
  { id: 'magne_b6', name: 'Магне B6', unit: 'табл.', plan: 2 },
  { id: 'vitamin_d', name: 'Витамин D', unit: '', plan: null },
];
const KEY = 'journal_settings';
export function settings() {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  return { medications: structuredClone(DEFAULT_MEDICATIONS), sections: {}, section_order: [], cycle_placement: 'top', variant: 'female', female_theme: 'b1', male_theme: 'b7', show_water: false, ...saved };
}
export function setSettings(patch) {
  localStorage.setItem(KEY, JSON.stringify({ ...settings(), ...patch }));
}
export function configuredMedications() {
  return settings().medications.filter(m => {
    if (!isMale() || m.user_configured) return true;
    // Старые автоматически созданные планы не предлагаем в мужском варианте.
    return !DEFAULT_MEDICATIONS.some(base => Object.keys(m).length === Object.keys(base).length
      && Object.entries(base).every(([key,value]) => m[key] === value));
  });
}
export function medicationList(day, date) {
  const configured = configuredMedications();
  const ids = new Set(configured.filter(m => !m.archived && (!m.start || m.start <= date) && (!m.end || m.end >= date)).map(m => m.id));
  Object.keys(day.medications || {}).forEach(id => ids.add(id));
  return [...ids].map(id => {
    const old = day.medications?.[id];
    const m = settings().medications.find(x => x.id === id) || { id, name: id, plan: null, unit: '' };
    return { ...m, ...(old ? { name: old.name, plan: old.plan, unit: old.unit } : {}), id };
  });
}
export function medRecord(m, value) {
  return { name: m.name, unit: m.unit, plan: m.plan, amount: value };
}

export function sleepMinutes(bedtime, wakeTime) {
  const valid = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '');
  if (!valid(bedtime) || !valid(wakeTime)) return null;
  const minutes = value => { const [h,m] = value.split(':').map(Number); return h*60+m; };
  return (minutes(wakeTime)-minutes(bedtime)+1440)%1440;
}

export const FEMALE_SPECIFIC_TAGS = new Set(['acne','breast_pain','c_uvelichennaya_grud','c_vydeleniya']);
export const isMale = () => settings().variant === 'male';
const MALE_LABELS = {
  'Не работала':'Не работал', 'Не довольна':'Не доволен', 'Довольна':'Доволен',
  'Поздно легла вчера':'Поздно лёг вчера', 'Рано встала сегодня':'Рано встал сегодня',
  'Спала днём':'Спал днём', 'Тяжело просыпалась':'Тяжело просыпался',
  'Не успела отдохнуть':'Не успел отдохнуть', 'Немного отдохнула':'Немного отдохнул',
  'Хорошо отдохнула':'Хорошо отдохнул', 'Недоедала':'Недоедал', 'Переела':'Переел',
  'Заболела':'Заболел', 'Не пила':'Не пил', 'Приняла':'Принял', 'Не принимала':'Не принимал',
  'Приняла 2':'Принял 2', 'Легла':'Лёг', 'Встала':'Встал',
  'Боль внизу живота':'Боль в животе',
  'Цикл и симптомы':'Физическое состояние', 'Болезненность при ПА':'Болезненность при сексе',
};
export function variantLabel(label) { return isMale() ? MALE_LABELS[label] || label : label; }
