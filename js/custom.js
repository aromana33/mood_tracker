// Свои варианты в блоках (настроение, симптомы, секс, питание): название + эмодзи.
// Это настройка устройства, поэтому хранится в localStorage, а в JSON-бэкап попадает вместе с днями.
// id получается из названия латиницей (c_spokojstvie) — он же имя колонки в CSV, поэтому не меняется.

import { ALL_TAGS, applyCustomTags, TAG_GROUPS, TAG_MOVES } from './schema.js';

const KEY = 'custom_tags';
let list = [];

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const valid = (t) => t && typeof t.id === 'string' && /^[a-z0-9_]+$/.test(t.id)
  && typeof t.group === 'string' && typeof t.label === 'string' && t.label.trim();

function apply() {
  applyCustomTags(list.map((t) => ({ ...t, label: t.label.trim(), ...(t.icon?.startsWith('<svg') ? {} : {icon: escape(t.icon || '')}) })));
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(list));
  apply();
}

export function loadCustom() {
  try {
    list = (JSON.parse(localStorage.getItem(KEY)) ?? []).filter(valid);
  } catch {
    list = [];
  }
  apply();
}

export const customTags = () => list.map((t) => ({ ...t }));

const TR = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'j', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

function slug(label) {
  return [...label.toLowerCase()].map((ch) => TR[ch] ?? ch).join('')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
}

export function addCustom(group, label, icon) {
  if (ALL_TAGS.some(t => t.label.trim().toLowerCase() === label.trim().toLowerCase())) throw new Error('Такой тег уже есть — измени его в списке ниже');
  const base = `c_${slug(label) || 'tag'}`;
  const taken = (id) => ALL_TAGS.some((t) => t.id === id) || list.some((t) => t.id === id);
  let id = base;
  for (let k = 2; taken(id); k++) id = `${base}_${k}`;
  list.push({ id, group, label: label.trim(), icon: icon.trim() || '✨' });
  save();
}

export function removeCustom(id) {
  const existing = list.find(t => t.id === id) || ALL_TAGS.find(t => t.id === id);
  if (existing) { updateCustom(id, { hidden: !existing.hidden }); return; }
  save();
}

// Из бэкапа: добавляем варианты, которых ещё нет (по id).
export function mergeCustom(incoming = []) {
  for (const t of incoming) if (valid(t) && !list.some((x) => x.id === t.id)) list.push(t);
  save();
}

export function updateCustom(id, patch) {
  const old = list.find(t => t.id === id) || ALL_TAGS.find(t => t.id === id);
  if (!old) return;
  const group = old.group || TAG_GROUPS.find(g => g.tags.some(t => t.id === id))?.id;
  const updated = { ...old, group, ...patch, id, mapped: true };
  if (updated.icon?.startsWith('<svg')) delete updated.icon;
  list = [...list.filter(t => t.id !== id), updated];
  save();
}
export function moveCustom(id, direction) {
  const tag = ALL_TAGS.find(t => t.id === id);
  const group = TAG_GROUPS.find(g => g.tags.some(t => t.id === id));
  if (!tag || !group) return;
  const index = group.tags.findIndex(t => t.id === id);
  const other = group.tags[index + direction];
  if (!other) return;
  updateCustom(id, { order: index + direction });
  updateCustom(other.id, { order: index });
}
