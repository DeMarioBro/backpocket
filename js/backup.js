// Back Pocket — export and import of the whole library as one file.
import * as db from './db.js';

export const FORMAT = 'backpocket';
export const VERSION = 1;

export async function buildExport() {
  const [songs, setlists, history] = await Promise.all([db.getAll('songs'), db.getAll('setlists'), db.allHistory()]);
  return {
    format: FORMAT, version: VERSION, exportedAt: db.now(), from: deviceName(),
    songs, setlists, history: history.map(({ hid, ...h }) => h)
  };
}

export function deviceName() {
  const ua = navigator.userAgent || '';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  return 'browser';
}

export function fileName(date = new Date()) {
  const d = date.toISOString().slice(0, 10);
  return `Back Pocket Library ${d}.json`;
}

export function parseFile(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('This file isn’t a Back Pocket library.'); }
  if (!data || data.format !== FORMAT || !Array.isArray(data.songs)) throw new Error('This file isn’t a Back Pocket library.');
  if (data.version > VERSION) throw new Error('This file was made by a newer version of Back Pocket. Update the app first.');
  data.setlists = Array.isArray(data.setlists) ? data.setlists : [];
  data.history = Array.isArray(data.history) ? data.history : [];
  return data;
}

const t = s => (s ? Date.parse(s) || 0 : 0);
const settingsTime = s => Math.max(t(s.settingsAt), t(s.updatedAt));
const SETTINGS = ['transpose', 'capo', 'zoom', 'speed', 'voicings', 'voicingAt', 'favorite'];

// Work out what a merge would do, without changing anything.
export function planMerge(local, incoming) {
  const bySong = new Map(local.songs.map(s => [s.id, s]));
  const bySet = new Map(local.setlists.map(s => [s.id, s]));
  const plan = { newSongs: [], newerSongs: [], olderSongs: [], sameSongs: [], newSets: [], updatedSets: [] };
  for (const s of incoming.songs) {
    const l = bySong.get(s.id);
    if (!l) plan.newSongs.push(s);
    else if (t(s.updatedAt) > t(l.updatedAt)) plan.newerSongs.push(s);
    else if (t(s.updatedAt) < t(l.updatedAt)) plan.olderSongs.push(s);
    else plan.sameSongs.push(s);
  }
  for (const s of incoming.setlists) {
    const l = bySet.get(s.id);
    if (!l) plan.newSets.push(s);
    else if (t(s.updatedAt) > t(l.updatedAt)) plan.updatedSets.push(s);
  }
  return plan;
}

// Merge: add what's new; where a song exists on both, the newer edit wins and the
// older version goes into undo history. Playback settings follow whichever was set last.
export function mergeRecords(local, incoming) {
  const bySong = new Map(local.songs.map(s => [s.id, s]));
  const songs = [], history = [];
  for (const s of incoming.songs) {
    const l = bySong.get(s.id);
    if (!l) { songs.push(s); continue; }
    const contentWinner = t(s.updatedAt) > t(l.updatedAt) ? s : l;
    const loser = contentWinner === s ? l : s;
    const settingsWinner = settingsTime(s) > settingsTime(l) ? s : l;
    const merged = { ...contentWinner };
    for (const k of SETTINGS) if (settingsWinner[k] !== undefined) merged[k] = settingsWinner[k];
    merged.settingsAt = settingsWinner.settingsAt || merged.settingsAt;
    if (t(s.updatedAt) !== t(l.updatedAt)) history.push({ songId: s.id, savedAt: db.now(), version: db.snapshot(loser), note: 'Replaced by a newer version during import' });
    if (JSON.stringify(merged) !== JSON.stringify(l)) songs.push(merged);
  }
  const bySet = new Map(local.setlists.map(s => [s.id, s]));
  const setlists = incoming.setlists.filter(s => { const l = bySet.get(s.id); return !l || t(s.updatedAt) > t(l.updatedAt); });
  const seen = new Set(local.history.map(h => h.songId + '|' + h.savedAt));
  for (const h of incoming.history) if (!seen.has(h.songId + '|' + h.savedAt)) history.push({ songId: h.songId, savedAt: h.savedAt, version: h.version, note: h.note });
  return { songs, setlists, history };
}

export async function applyMerge(incoming) {
  const local = { songs: await db.getAll('songs'), setlists: await db.getAll('setlists'), history: await db.allHistory() };
  await db.writeLibrary(mergeRecords(local, incoming));
}

export async function applyReplace(incoming) {
  await db.writeLibrary({ clearFirst: true, songs: incoming.songs, setlists: incoming.setlists, history: incoming.history });
}
