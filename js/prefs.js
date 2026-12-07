// Back Pocket — settings that belong to this device. They never go into a song, a merge or a
// shared song file. The rule for where every setting lives is in the project brief:
//   Song (travels with it): words, chords, key, tuning, tags, capo, transpose, shape picks, favorite.
//   This device, per song: text size, scroll speed, chord diagram size (here, songView).
//   This device, whole app: everything in PREFS below.
//   Everyone: the chord library (voicings.json).
// A new setting gets a row in the brief's table first, then goes in the matching place.

// Whole-app device preferences. Kept in localStorage so they're there before anything draws
// (index.html reads bp-theme itself, to paint light or dark from the first frame).
export const PREFS = {
  theme: { key: 'bp-theme', def: 'auto' },            // light / dark / auto
  chordLibrary: { key: 'bp-chordlib', def: '' },      // 'jeff' or 'builtin'; '' = not chosen yet
  stripMode: { key: 'bp-strip', def: 'diagrams' },    // chord strip as names or diagrams
  stripHidden: { key: 'bp-strip-hidden', def: false },
  sort: { key: 'bp-sort', def: 'title' },             // Songs list order
  speedStep: { key: 'bp-speed-step', def: 5 },        // scroll speed +/- step
  sidebar: { key: 'bp-sidebar', def: true },          // iPad song list beside the song
  lastExport: { key: 'bp-last-export', def: '' }      // when this device last made a backup
};

const store = (() => { try { return window.localStorage; } catch (e) { return null; } })() || globalThis.localStorage || null;
const raw = k => { try { return store ? store.getItem(k) : null; } catch (e) { return null; } };
const write = (k, v) => { try { if (store) v == null ? store.removeItem(k) : store.setItem(k, v); } catch (e) { /* private mode */ } };

// Strings are stored as they are (so older values and index.html still read them); numbers and
// true/false as JSON. An unreadable value reads as the default.
export function pref(name) {
  const p = PREFS[name], v = raw(p.key);
  if (v == null) return p.def;
  if (typeof p.def === 'string') return v;
  if (typeof p.def === 'boolean') return v === '1' || v === 'true';
  const n = Number(v); return Number.isFinite(n) ? n : p.def;
}
export function setPref(name, value) {
  const p = PREFS[name];
  write(p.key, typeof p.def === 'string' ? String(value ?? '') : typeof p.def === 'boolean' ? (value ? '1' : '0') : String(Number(value)));
}

// Per-song view settings on this device. A song with nothing saved here uses this device's
// defaults: text 100%, speed 100%, and 'auto' diagram size (128% on iPhone, 120% on iPad, set in CSS).
export const VIEW_KEYS = ['zoom', 'speed', 'stripZoom'];
export const VIEW_DEFAULTS = { zoom: 1, speed: 100, stripZoom: 'auto' };
const VIEWS_KEY = 'bp-views';
let views = null;
const loadViews = () => { if (!views) { try { views = JSON.parse(raw(VIEWS_KEY) || '{}') || {}; } catch (e) { views = {}; } } return views; };
const saveViews = () => write(VIEWS_KEY, JSON.stringify(views));
const clean = v => { const o = {}; for (const k of VIEW_KEYS) if (v && v[k] !== undefined && v[k] !== VIEW_DEFAULTS[k]) o[k] = v[k]; return o; };

export function songView(id) { return { ...VIEW_DEFAULTS, ...(loadViews()[id] || {}) }; }
export function setSongView(id, patch) {
  const next = clean({ ...(loadViews()[id] || {}), ...patch });
  if (Object.keys(next).length) views[id] = next; else delete views[id];
  saveViews();
}
export function dropSongView(id) { if (loadViews()[id]) { delete views[id]; saveViews(); } }
export function allSongViews() { return { ...loadViews() }; }
// A full backup restored on the same kind of device: its view settings replace this device's.
export function restoreSongViews(map) {
  views = {};
  for (const [id, v] of Object.entries(map || {})) { const c = clean(v); if (Object.keys(c).length) views[id] = c; }
  saveViews();
}
export function _resetForTests() { views = null; }
