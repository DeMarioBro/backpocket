// Back Pocket — export and import of the whole library as one file.
import * as db from './db.js';
import { allSongViews, restoreSongViews, VIEW_KEYS } from './prefs.js';

export const FORMAT = 'backpocket';
export const VERSION = 1;

export async function buildExport() {
  const [songs, setlists, history] = await Promise.all([db.getAll('songs'), db.getAll('setlists'), db.allHistory()]);
  // This device's text size, speed and diagram size ride along in their own section, used only
  // when the file is restored on the same kind of device (iPhone to iPhone, iPad to iPad).
  return {
    format: FORMAT, version: VERSION, exportedAt: db.now(), from: deviceName(),
    songs: songs.map(db.songOnly), setlists, history: history.map(({ hid, ...h }) => h),
    deviceViews: allSongViews()
  };
}

export function deviceName() {
  const ua = navigator.userAgent || '';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  return 'browser';
}

// A file with just one song, or one set list and its songs, to send to someone else.
// Personal bits stay behind: favorites, version history, and tags other than Cover/Original.
// Zoom and scroll speed don't apply on the other end (the file isn't from their device).
export function buildShare({ songs = [], setlists = [] }) {
  const clean = s => ({ ...db.songOnly(s), favorite: false, tags: (s.tags || []).filter(t => t === 'Cover' || t === 'Original') });
  return { format: FORMAT, version: VERSION, exportedAt: db.now(), from: 'shared', songs: songs.map(clean), setlists, history: [] };
}
export function shareName(title) { return `${String(title || 'Song').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Song'} (Back Pocket).json`; }

// Hand a file to the iPhone share sheet (AirDrop, Messages, Files…), or download it elsewhere.
// Returns false if the person closed the share sheet.
export async function sendFile(data, name, title) {
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title });
    else {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    return true;
  } catch (err) {
    if (err && err.name === 'AbortError') return false;
    throw err;
  }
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
const SETTINGS = ['transpose', 'capo', 'voicings', 'voicingAt', 'favorite'];
// shapesOnSong marks picks already moved onto the song (1.0.61). It always goes with the picks it
// describes, so picks from a device that hasn't moved its shapes yet get moved after the merge.
// Text size, scroll speed and diagram size belong to each device and aren't part of a song any
// more (prefs.js), so a merge never moves them. Files from before 1.0.62 still carry them inside
// each song; they're ignored, except in a restore on the same kind of device (oldViews).
const fromThisDevice = incoming => !!incoming.from && incoming.from === deviceName();
function oldViews(songs) {
  const out = {};
  for (const s of songs) {
    if (!VIEW_KEYS.some(k => k in s)) continue;
    out[s.id] = { zoom: s.zoom, speed: s.speed, stripZoom: typeof s.stripZoom === 'number' ? s.stripZoom : s.stripZoom === undefined ? 1 : undefined };
  }
  return out;
}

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
  const bySong = new Map(local.songs.map(s => [s.id, db.songOnly(s)]));
  const songs = [], history = [];
  for (const s0 of incoming.songs) {
    const s = db.songOnly(s0), l = bySong.get(s.id);
    if (!l) { songs.push(s); continue; }
    const contentWinner = t(s.updatedAt) > t(l.updatedAt) ? s : l;
    const loser = contentWinner === s ? l : s;
    const settingsWinner = settingsTime(s) > settingsTime(l) ? s : l;
    const merged = { ...contentWinner };
    for (const k of SETTINGS) if (settingsWinner[k] !== undefined) merged[k] = settingsWinner[k];
    merged.settingsAt = settingsWinner.settingsAt || merged.settingsAt;
    if (settingsWinner.shapesOnSong) merged.shapesOnSong = settingsWinner.shapesOnSong; else delete merged.shapesOnSong;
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

// Replace: the file's songs, as they are. Returns the view settings this device should have
// afterwards: the file's, when it came from the same kind of device; otherwise this device's own,
// for the songs that are still here.
export function replaceRecords(local, incoming, localViews = {}) {
  const songs = incoming.songs.map(db.songOnly);
  let views;
  if (fromThisDevice(incoming)) views = incoming.deviceViews || oldViews(incoming.songs);
  else { const ids = new Set(songs.map(s => s.id)); views = Object.fromEntries(Object.entries(localViews).filter(([id]) => ids.has(id))); }
  return { songs, views };
}

export async function applyReplace(incoming) {
  const { songs, views } = replaceRecords({ songs: await db.getAll('songs') }, incoming, allSongViews());
  await db.writeLibrary({ clearFirst: true, songs, setlists: incoming.setlists, history: incoming.history });
  restoreSongViews(views);
}
