// Хранилище в IndexedDB: один объект на день, ключ — дата.
// Все дни держим ещё и в памяти: за годы это максимум пара тысяч записей.

import { emptyDay, isEmptyDay } from './schema.js';

const DB_NAME = 'tracker';
const STORE = 'days';
let db;
const cache = new Map();

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function open() {
  const r = indexedDB.open(DB_NAME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'date' });
  db = await req(r);
  const all = await req(db.transaction(STORE).objectStore(STORE).getAll());
  for (const d of all) cache.set(d.date, normalize(d));
  // Просим браузер не вычищать данные при нехватке места.
  navigator.storage?.persist?.();
}

// Подставляет недостающие поля, если запись пришла из старой версии или импорта.
function normalize(d) {
  return { ...emptyDay(d.date), ...d };
}

export function get(date) {
  return structuredClone(cache.get(date) ?? emptyDay(date));
}

export function all() {
  return [...cache.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

export async function put(day) {
  const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
  if (isEmptyDay(day)) {
    cache.delete(day.date);
    await req(store.delete(day.date));
  } else {
    const clean = structuredClone(day);
    cache.set(day.date, clean);
    await req(store.put(clean));
  }
}

// Импорт: записи с теми же датами перезаписываются, остальные остаются.
export async function putMany(days) {
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  for (const raw of days) {
    const d = normalize(raw);
    if (isEmptyDay(d)) continue;
    cache.set(d.date, d);
    store.put(d);
  }
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
