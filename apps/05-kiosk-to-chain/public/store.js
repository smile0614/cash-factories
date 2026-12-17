// Хранение прогресса в IndexedDB браузера.
//   meta/snapshot — компактное состояние игры (магазины, деньги, остатки, правила, адаптация, статистика по дням)
//   ops           — журнал операций, ключ = номер операции (десятки тысяч записей)
// Порядок записи: сначала новые операции (пачками), последним — снимок. Если вкладку закрыли посередине,
// при загрузке операции «из будущего» (номер > снимка) отбрасываются, и журнал совпадает со снимком.
import { snapshot, restore, SCHEMA } from './engine.js';

const DB_NAME = 'kiosk-to-chain';
const DB_VERSION = 1;
const CHUNK = 5000;

let dbp = null;
let persisted = 0;         // сколько операций уже записано
let queue = Promise.resolve();

function openDb() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('IndexedDB недоступен в этом браузере'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('ops')) db.createObjectStore('ops', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('База занята другой вкладкой'));
  });
  return dbp;
}
const done = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Транзакция прервана')); });
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** Загрузить игру. Возвращает игру, null (сохранения нет) или бросает ошибку (повреждено/другая версия). */
export async function loadGame() {
  const db = await openDb();
  const tx = db.transaction(['meta', 'ops'], 'readonly');
  const snap = await reqP(tx.objectStore('meta').get('snapshot'));
  if (!snap) return null;
  if (snap.schema !== SCHEMA) throw new Error(`Сохранение от другой версии игры (${snap.schema}), нужна ${SCHEMA}`);
  const last = snap.nextOpId - 1;
  const ops = await reqP(tx.objectStore('ops').getAll(IDBKeyRange.upperBound(last)));
  const g = restore(snap, ops);
  persisted = ops.length;
  // хвост «из будущего» от прерванной записи — удаляем
  const wtx = db.transaction('ops', 'readwrite');
  wtx.objectStore('ops').delete(IDBKeyRange.lowerBound(last + 1));
  await done(wtx);
  return g;
}

/** Сохранить: дописать новые операции и снимок. Вызовы выстраиваются в очередь. */
export function saveGame(g, onProgress) {
  const p = queue.then(() => doSave(g, onProgress));
  queue = p.catch(e => console.error(e));
  return p;
}
async function doSave(g, onProgress) {
  const db = await openDb();
  const total = g.ops.length;
  while (persisted < total) {
    const end = Math.min(total, persisted + CHUNK);
    const tx = db.transaction('ops', 'readwrite');
    const st = tx.objectStore('ops');
    for (let i = persisted; i < end; i++) st.put(g.ops[i]);
    await done(tx);
    persisted = end;
    onProgress?.(persisted, total);
  }
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(snapshot(g), 'snapshot');
  await done(tx);
}

/** Полный сброс: удалить снимок и журнал. */
export async function clearGame() {
  await queue.catch(() => {});
  const db = await openDb();
  const tx = db.transaction(['meta', 'ops'], 'readwrite');
  tx.objectStore('meta').clear();
  tx.objectStore('ops').clear();
  await done(tx);
  persisted = 0;
}
export const persistedCount = () => persisted;
