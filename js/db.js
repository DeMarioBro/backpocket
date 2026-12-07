// Back Pocket — on-device storage (IndexedDB).
// Every song and set list has a unique id plus created/updated timestamps,
// so automatic sync can be added later. Older versions of a song go to "history".

const DB_NAME = 'backpocket';
const DB_VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('setlists')) db.createObjectStore('setlists', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('history')) {
        const h = db.createObjectStore('history', { keyPath: 'hid', autoIncrement: true });
        h.createIndex('songId', 'songId');
      }
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'k' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    let result;
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
    result = fn(t);
  }));
}

const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export const now = () => new Date().toISOString();

export async function getAll(store) {
  const db = await open();
  return req2p(db.transaction(store).objectStore(store).getAll());
}

export async function get(store, id) {
  const db = await open();
  return req2p(db.transaction(store).objectStore(store).get(id));
}

export function put(store, obj) {
  return tx(store, 'readwrite', t => { t.objectStore(store).put(obj); return obj; });
}

export function del(store, id) {
  return tx(store, 'readwrite', t => { t.objectStore(store).delete(id); });
}

export function clear(store) {
  return tx(store, 'readwrite', t => { t.objectStore(store).clear(); });
}

// Fields that count as an "edit" of the song (as opposed to playback settings).
const CONTENT = ['title', 'artist', 'body', 'key', 'tuning', 'tags'];
const HISTORY_LIMIT = 50;

export function newSong(fields = {}) {
  const t = now();
  return {
    id: uid(), title: '', artist: '', body: '', key: '', tuning: 'Standard', capo: 0, transpose: 0,
    tags: [], favorite: false, zoom: 1, speed: 100, stripZoom: 'auto', voicings: {}, shapesOnSong: 1, createdAt: t, updatedAt: t, ...fields
  };
}

// Save a song. If its words, chords or details changed, the previous version is
// kept in history so it can be restored.
export async function saveSong(song, { touch = true } = {}) {
  const prev = await get('songs', song.id);
  const changed = prev && CONTENT.some(k => JSON.stringify(prev[k]) !== JSON.stringify(song[k]));
  const next = { ...song };
  if (touch && (!prev || changed)) next.updatedAt = now();
  if (!prev) next.createdAt = next.createdAt || now();
  await tx(['songs', 'history'], 'readwrite', t => {
    t.objectStore('songs').put(next);
    if (changed) t.objectStore('history').add({ songId: prev.id, savedAt: now(), version: snapshot(prev) });
  });
  if (changed) trimHistory(song.id);
  return next;
}

// Playback settings (transpose, capo, zoom, speed, chosen shapes, favorite) save
// without creating a history entry.
export async function saveSettings(id, patch) {
  const s = await get('songs', id);
  if (!s) return null;
  const next = { ...s, ...patch, settingsAt: now() };
  await put('songs', next);
  return next;
}

export function snapshot(song) {
  const o = {};
  for (const k of [...CONTENT, 'updatedAt']) o[k] = song[k];
  return o;
}

export async function addHistory(songId, version) {
  await tx('history', 'readwrite', t => { t.objectStore('history').add({ songId, savedAt: now(), version }); });
  trimHistory(songId);
}

export async function historyFor(songId) {
  const db = await open();
  const all = await req2p(db.transaction('history').objectStore('history').index('songId').getAll(songId));
  return all.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

async function trimHistory(songId) {
  const all = await historyFor(songId);
  const extra = all.slice(HISTORY_LIMIT);
  if (!extra.length) return;
  await tx('history', 'readwrite', t => { for (const h of extra) t.objectStore('history').delete(h.hid); });
}

export async function deleteSong(id) {
  const hist = await historyFor(id);
  await tx(['songs', 'history'], 'readwrite', t => {
    t.objectStore('songs').delete(id);
    for (const h of hist) t.objectStore('history').delete(h.hid);
  });
}

export async function getSetting(k, fallback) {
  const r = await get('settings', k);
  return r ? r.v : fallback;
}

export function setSetting(k, v) { return put('settings', { k, v }); }

export async function allHistory() { return getAll('history'); }

// One all-or-nothing write across the library (used by import).
export function writeLibrary({ clearFirst = false, songs = [], setlists = [], history = [] }) {
  return tx(['songs', 'setlists', 'history'], 'readwrite', t => {
    const S = t.objectStore('songs'), L = t.objectStore('setlists'), H = t.objectStore('history');
    if (clearFirst) { S.clear(); L.clear(); H.clear(); }
    for (const s of songs) S.put(s);
    for (const s of setlists) L.put(s);
    for (const h of history) H.put({ songId: h.songId, savedAt: h.savedAt, version: h.version, note: h.note });
  });
}

// Ask the browser to keep this site's data even when storage is low.
export async function requestPersistence() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* not supported */ }
  return false;
}
