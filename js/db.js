// Имя базы и ключи дней сохраняются между версиями приложения.
import { emptyDay, isEmptyDay } from './schema.js';
const DB_NAME = 'tracker';
const STORE = 'days';
let db;
const cache = new Map();
const req = r => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
const done = tx => new Promise((resolve, reject) => {
  tx.oncomplete = resolve;
  tx.onerror = tx.onabort = () => reject(tx.error || new Error('Не удалось сохранить данные'));
});
export async function open() {
  const r = indexedDB.open(DB_NAME, 2);
  r.onupgradeneeded = () => {
    if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'date' });
    if (!r.result.objectStoreNames.contains('backups')) r.result.createObjectStore('backups');
  };
  db = await req(r);
  const all = await req(db.transaction(STORE).objectStore(STORE).getAll());
  cache.clear();
  for (const d of all) cache.set(d.date, normalize(d));
  // Снимок исходных дней ДО любых изменений; повторный запуск его не перезаписывает.
  if (!await req(db.transaction('backups').objectStore('backups').get('before-v2'))) await snapshot('before-v2', all);
  navigator.storage?.persist?.().catch(() => {});
}
function normalize(d) { return { ...emptyDay(d.date), ...d }; }
export function get(date) { return structuredClone(cache.get(date) ?? emptyDay(date)); }
export function all() { return structuredClone([...cache.values()].sort((a,b) => a.date.localeCompare(b.date))); }
export async function put(day) {
  const clean = structuredClone(day);
  const tx = db.transaction(STORE, 'readwrite');
  const finished = done(tx);
  if (isEmptyDay(clean)) tx.objectStore(STORE).delete(clean.date);
  else tx.objectStore(STORE).put(clean);
  await finished;
  if (isEmptyDay(clean)) cache.delete(clean.date);
  else cache.set(clean.date, clean);
}
export async function putMany(days) {
  const clean = days.map(normalize).filter(d => !isEmptyDay(d));
  const tx = db.transaction(STORE, 'readwrite');
  const finished = done(tx);
  for (const d of clean) tx.objectStore(STORE).put(d);
  await finished;
  for (const d of clean) cache.set(d.date, d);
}
export async function snapshot(key = 'before-import', days = all()) {
  const rawSettings = JSON.parse(localStorage.getItem('journal_settings') || '{}');
  const value = {
    ...JSON.parse(localStorage.getItem('backup_extra') || '{}'),
    format: 'tracker-backup', version: 2, exported_at: new Date().toISOString(),
    days, custom_tags: JSON.parse(localStorage.getItem('custom_tags') || '[]'), settings: rawSettings,
  };
  const tx = db.transaction('backups','readwrite');
  const finished = done(tx);
  tx.objectStore('backups').put(value,key);
  await finished;
}
export async function recovery(key) { return req(db.transaction('backups').objectStore('backups').get(key)); }
