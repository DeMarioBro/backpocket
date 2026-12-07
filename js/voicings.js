// Back Pocket — guitar chord shapes. Built in standard tuning, then fitted to the song's tuning.
// Frets are listed low E to high E; 'x' = muted, 0 = open.

import { noteIndex, parseChord, noteName, parseTuning, tuningString } from './theory.js';

// Jeff's own shapes come first, labeled "Your voicing".
// voicings.json (next to index.html) is the source of truth; this copy is only a
// fallback for the rare first launch with no connection.
const BUILTIN = {
  'Dmaj7': ['x57670'], 'Gmaj7': ['3x4430'], 'Bm(add11)': ['7x0770'], 'Aadd4': ['5x0650'],
  'G6': ['3x0430'], 'Dmaj9': ['x54650'], 'Dmaj9/F#': ['2x0220'], 'G': ['320033'], 'A': ['x02220'],
  'Dadd9': ['x57770', ['10', 'x', '0', '11', '10', '0']], 'Em7': ['079780'], 'Em(add9)': ['024000'],
  'A7sus4': ['554030', 'x07780']
};

// Build the lookup from voicings.json: name (and aliases) -> [{frets, label}].
export function fromLibrary(data) {
  const out = {};
  for (const v of (data && data.voicings) || []) {
    if (!v || !v.name || !Array.isArray(v.frets) || v.frets.length !== 6) continue;
    // A shape can belong to one tuning (e.g. Balance, high E down to D). It only shows for songs in that tuning.
    const tuning = v.tuning ? tuningKey(v.tuning) : '';
    // "alt": an extra shape, offered in every song but never the default. A song that uses it
    // keeps the shape in its own picks (song.voicings), so the library never needs to know which
    // songs those are.
    // "song" / "songs" (titles) are left over from when songs found their shapes by title. They're
    // read only by moveShapesOntoSong (songshapes.js), which copies them onto each song once.
    const wasSong = !!v.song, alt = !!v.alt || wasSong;
    const legacy = wasSong ? [songKey(v.song)] : v.alt ? (v.songs || []).map(songKey) : [];
    for (const n of new Set([v.name, ...(v.aliases || [])])) (out[n] = out[n] || []).push({ frets: v.frets, label: v.label || '', tuning, alt, wasSong, legacy });
  }
  return out;
}

const songKey = t => String(t || '').trim().toLowerCase();
// Tunings compare as a plain "E A D G B D" string; Standard is ''.
export function tuningKey(t) { const n = parseTuning(t); const k = n ? tuningString(n) : ''; return k === 'Standard' || k === 'E A D G B E' ? '' : k; }

let YOURS = BUILTIN, ENTRIES = null;
try {
  const res = await fetch(new URL('../voicings.json', import.meta.url), { cache: 'no-cache' });
  if (res.ok) { const data = await res.json(); const lib = fromLibrary(data); if (Object.keys(lib).length) { YOURS = lib; ENTRIES = (data.voicings || []).filter(v => v && v.name && Array.isArray(v.frets) && v.frets.length === 6); PRIMARY = (data.voicings || []).filter(v => v && v.name).map(v => ({ name: v.name, tuning: v.tuning ? tuningKey(v.tuning) : '' })); } }
} catch (e) { /* offline with nothing cached: keep the built-in copy */ }

// Common open and first-position shapes.
const OPEN = {
  'C': ['x32010', 'x32013'], 'C7': ['x32310'], 'Cmaj7': ['x32000'], 'Cadd9': ['x32033'], 'Csus2': ['x30033'], 'Csus4': ['x33011'], 'C6': ['x32210'],
  'D': ['xx0232'], 'Dm': ['xx0231'], 'D7': ['xx0212'], 'Dmaj7': ['xx0222'], 'Dm7': ['xx0211'], 'Dsus2': ['xx0230'], 'Dsus4': ['xx0233'], 'D5': ['xx023x'], 'Dadd9': ['xx0230'], 'D6': ['xx0202'],
  'E': ['022100'], 'Em': ['022000'], 'E7': ['020100'], 'Em7': ['022030', '020000'], 'Emaj7': ['021100'], 'Esus4': ['022200'], 'E5': ['022xxx'], 'Eadd9': ['024100'], 'Em(add9)': ['024000'],
  'F': ['133211', 'xx3211'], 'Fmaj7': ['xx3210'], 'Fadd9': ['xx3011'],
  'G': ['320003', '320033'], 'G7': ['320001'], 'Gmaj7': ['320002'], 'G6': ['320000'], 'Gsus4': ['3x0013'], 'Gadd9': ['300003'], 'G5': ['355xxx'],
  'A': ['x02220'], 'Am': ['x02210'], 'A7': ['x02020'], 'Am7': ['x02010'], 'Amaj7': ['x02120'], 'Asus2': ['x02200'], 'Asus4': ['x02230'], 'A5': ['x022xx'], 'A7sus4': ['x02030'], 'Aadd9': ['x02420'],
  'B7': ['x21202'], 'Bm': ['x24432'], 'Bm7': ['x20202'],
  // Shapes from Jeff's Ultimate Guitar charts (Lucky)
  'Bmaj7sus4/G#': ['424300'], 'Bmaj7sus4': ['x24300'], 'F#7add11': ['224300', '244300'], 'Badd11': ['799800'], 'Badd11/A#': ['699800'], 'Emaj7/G#': ['466400'],
  'D/F#': ['200232'], 'C/G': ['332010'], 'G/B': ['x20003'], 'C/E': ['032010'], 'Am/G': ['302210'], 'G/F#': ['200033'], 'D/A': ['x00232'], 'F/C': ['x33211'], 'C/B': ['x22010'], 'A/C#': ['x42220'], 'Em/B': ['x22000'], 'D/C': ['x30232'], 'Fmaj7/C': ['x33210']
};

// Movable shapes, relative to the root fret on the 6th (E-shape) or 5th (A-shape) string.
const E_SHAPES = {
  '': [0, 2, 2, 1, 0, 0], 'm': [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], 'm7': [0, 2, 0, 0, 0, 0],
  'maj7': [0, 'x', 1, 1, 0, 'x'], 'sus4': [0, 2, 2, 2, 0, 0], '5': [0, 2, 2, 'x', 'x', 'x'], '6': [0, 2, 2, 1, 2, 0],
  'm6': [0, 2, 2, 0, 2, 0], 'add9': [0, 2, 4, 1, 0, 0], '9': [0, 2, 0, 1, 0, 2], 'aug': [0, 3, 2, 1, 1, 0],
  '7sus4': [0, 2, 0, 2, 0, 0], 'm7b5': [0, 'x', 0, 0, -1, 'x'], 'dim': [0, 1, 2, 0, 'x', 'x']
};
const A_SHAPES = {
  '': ['x', 0, 2, 2, 2, 0], 'm': ['x', 0, 2, 2, 1, 0], '7': ['x', 0, 2, 0, 2, 0], 'm7': ['x', 0, 2, 0, 1, 0],
  'maj7': ['x', 0, 2, 1, 2, 0], 'sus2': ['x', 0, 2, 2, 0, 0], 'sus4': ['x', 0, 2, 2, 3, 0], '5': ['x', 0, 2, 2, 'x', 'x'],
  '6': ['x', 0, 2, 2, 2, 2], 'm6': ['x', 0, 2, 2, 1, 2], 'add9': ['x', 0, 2, 4, 2, 0], '9': ['x', 0, 2, 4, 2, 3],
  'dim': ['x', 0, 1, 2, 1, 'x'], 'aug': ['x', 0, 3, 2, 2, 1], '7sus4': ['x', 0, 2, 0, 3, 0], 'm7b5': ['x', 0, 1, 0, 1, 'x'],
  'madd9': ['x', 0, 2, 4, 1, 0]
};

// Normalise how a chord's quality is written, e.g. "min7" -> "m7", "M7" -> "maj7".
export function normQuality(q) {
  let s = q.replace(/\s|\*/g, '');
  const map = [
    [/^(min|mi|-)(?=$|\d|add|maj)/, 'm'], [/^(M|Δ|ma)(?=7|9|$)/, 'maj'], [/^maj$/, ''], [/^sus$/, 'sus4'], [/^add2$/, 'add9'],
    [/^(dim7|°7|o7)$/, 'dim'], [/^(°|o)$/, 'dim'], [/^\+$/, 'aug'], [/^(ø|ø7)$/, 'm7b5'], [/^7sus$/, '7sus4'], [/^madd2$/, 'madd9'], [/^2$/, 'sus2']
  ];
  for (const [re, rep] of map) s = s.replace(re, rep);
  return s;
}

// Simpler stand-ins when an exact shape isn't known.
const FALLBACK = {
  'maj9': 'maj7', 'm9': 'm7', '11': '7', '13': '7', 'm11': 'm7', '7#9': '7', '7b9': '7', 'm(maj7)': 'm', 'mmaj7': 'm',
  '9sus4': '7sus4', '6/9': '6', '69': '6', 'add11': '', 'add4': 'sus4', 'm(add9)': 'madd9', '(add9)': 'add9', 'sus2sus4': 'sus4'
};

function toArr(s) { return Array.isArray(s) ? s.map(v => (v === 'x' ? 'x' : Number(v))) : s.split('').map(c => (c === 'x' ? 'x' : Number(c))); }
const key = f => f.join(',');

function movable(rootIdx, quality) {
  const out = [];
  const add = (shape, base) => {
    if (!shape) return;
    for (const r of [base, base + 12]) {
      if (r < 1 || r > 12) continue;
      const f = shape.map(v => (v === 'x' ? 'x' : v + r));
      if (f.some(v => v !== 'x' && v < 0)) continue;
      out.push(f);
    }
  };
  add(E_SHAPES[quality], (rootIdx - 4 + 12) % 12);
  add(A_SHAPES[quality], (rootIdx - 9 + 12) % 12);
  return out;
}

// Every shape in Jeff's library (voicings.json) as written, for the My Chords screen.
export function libraryEntries() {
  if (ENTRIES) return ENTRIES;
  return Object.entries(YOURS).flatMap(([name, list]) => list.map(v => ({ name, frets: v.frets || v, label: v.label || '' })));
}

// Names of the chords in Jeff's own library (voicings.json), for substitution ideas.
let PRIMARY = null; // main names only (not aliases like Emadd2 for Em(add9))
// 'jeff' = Jeff's voicings first (voicings.json); 'builtin' = standard shapes only, for anyone
// else using the app. Kept in localStorage too so it's known before anything draws.
let LIB = (() => { try { return localStorage.getItem('bp-chordlib') || ''; } catch (e) { return ''; } })();
export function chordLibrary() { return LIB || 'jeff'; }
export function hasChordLibraryChoice() { return !!LIB; }
export function setChordLibrary(v) { LIB = v === 'builtin' ? 'builtin' : 'jeff'; try { localStorage.setItem('bp-chordlib', LIB); } catch (e) { /* private mode */ } }
const mine = () => (chordLibrary() === 'jeff' ? YOURS : {});
export function libraryNames(tuning = '') {
  if (chordLibrary() !== 'jeff') return [];
  const tk = tuningKey(tuning);
  if (!PRIMARY) return Object.keys(YOURS);
  return [...new Set(PRIMARY.filter(v => !v.tuning || v.tuning === tk).map(v => v.name))];
}

// A fret pattern as saved on a song ('x,x,0,2,3,2') to a shape.
export const parseFrets = s => String(s).split(',').map(v => (v === 'x' ? 'x' : Number(v)));
const fretsOk = f => f.length === 6 && f.every(v => v === 'x' || (Number.isInteger(v) && v >= 0 && v <= 24));

// A song's shapes for a chord: the library's list, plus any shape the song itself holds (its
// "every" pick and per-spot picks) that the library doesn't have, first. So a song keeps its
// shapes when it's renamed, or moved to a device whose library doesn't have them.
// Where a saved pick sits in a list of shapes: a position (picks saved before 1.0.22), or a fret
// pattern, matching the shape as played first, then as written in standard tuning (picks saved
// before shapes followed the song's tuning). -1 if it's not there.
export function pickIndex(vs, p) {
  if (p == null || !vs.length) return -1;
  if (typeof p === 'number') return Math.min(p, vs.length - 1);
  const i = vs.findIndex(v => v.frets.join(',') === p);
  return i >= 0 ? i : vs.findIndex(v => v.std && v.std.join(',') === p);
}

export function songVoicings(song, name) {
  const vs = voicingsFor(name, { tuning: song.tuning });
  const has = k => pickIndex(vs, k) >= 0;
  const held = [(song.voicings || {})[name], ...Object.entries(song.voicingAt || {}).filter(([k]) => k.slice(0, k.lastIndexOf('|')) === name).map(([, v]) => v)];
  const extra = [];
  for (const p of held) {
    if (typeof p !== 'string' || has(p) || extra.some(v => v.frets.join(',') === p)) continue;
    const f = parseFrets(p); if (!fretsOk(f)) continue;
    extra.push(tuningKey(song.tuning) ? { frets: f, label: 'Your voicing · this song', tuned: true } : { frets: f, label: 'Your voicing · this song' });
  }
  return [...extra, ...vs];
}

// All shapes for a chord name, best first. Each: {frets:[6], label}
// legacySong (a title) is only for moveShapesOntoSong: it rebuilds the list as it was when shapes
// were matched to songs by title, so older picks can be read the way they were saved.
export function voicingsFor(name, { tuning = '', legacySong = '' } = {}) {
  const std = standardVoicings(name, { tuning, legacySong });
  const tk = tuningKey(tuning);
  if (!tk) return std;
  // Every string down (or up) by the same amount, like half step down: charts write the shapes you'd
  // play in standard, and everything just sounds lower. Keep the shapes as written.
  if (tuningShift(tk) !== null) return std;
  // A song in another tuning: shapes saved for it stay as they are; every standard shape is
  // re-fretted to play the same notes in this tuning (Drop D: low string up 2 frets), with open
  // low strings added where they ring a chord tone and put the root in the bass (D -> 000232).
  const c = parseChord(String(name).replace(/\*/g, ''));
  const bassPc = c ? noteIndex(c.bass || c.root) : -1;
  const out = [], seen = new Set();
  for (const v of std) {
    const f = v.tuned ? v.frets : fitTuning(v.frets, tk, bassPc);
    if (!f) continue;
    const k = f.join(','); if (seen.has(k)) continue; seen.add(k);
    out.push(v.tuned ? v : { ...v, frets: f, tuned: true, std: v.frets });
  }
  return out;
}

// How far a tuning moves every string, when it moves them all the same: half step down -> -1.
// null for standard (0 shift) or when strings move by different amounts (Drop D, DADGAD).
export function tuningShift(tuning) {
  const tk = tuningKey(tuning); if (!tk) return null;
  const d = tuningOffsets(tk); if (!d) return null;
  return d.every(x => x === d[0]) && d[0] !== 0 ? d[0] : null;
}

// Semitones each open string sits from standard (nearest way round): Drop D -> [-2,0,0,0,0,0].
function tuningOffsets(tk) {
  const t = parseTuning(tk); if (!t) return null;
  return t.map((n, i) => ((((noteIndex(n) - OPEN_PC[i]) % 12) + 18) % 12) - 6);
}
function fitTuning(frets, tk, bassPc) {
  const d = tuningOffsets(tk); if (!d) return null;
  const f0 = frets.map(x => (x === 'x' || x === null || x < 0 ? -1 : Number(x)));
  const pcs = new Set(f0.map((x, i) => (x >= 0 ? (OPEN_PC[i] + x) % 12 : -1)).filter(x => x >= 0));
  // Same pitches in the new tuning; a string that can't reach its note is muted.
  let f = f0.map((x, i) => (x < 0 ? -1 : x - d[i] >= 0 && x - d[i] <= 15 ? x - d[i] : -1));
  const span = a => { const h = a.filter(x => x > 0); return h.length ? Math.max(...h) - Math.min(...h) : 0; };
  if (span(f) > 4) f = f.map((x, i) => (d[i] && x > 0 && span(f) > 4 ? -1 : x));
  if (span(f) > 4) return null;
  // Open strings below the shape that ring a chord tone, if that puts the root (or slash bass) at the bottom.
  const low = f.findIndex(x => x >= 0);
  if (low > 0) {
    const g = [...f];
    for (let i = low - 1; i >= 0; i--) { const pc = (OPEN_PC[i] + d[i] + 120) % 12; if (!pcs.has(pc)) break; g[i] = 0; }
    const lo = g.findIndex(x => x >= 0);
    if (lo < low && (OPEN_PC[lo] + d[lo] + 120) % 12 === bassPc) f = g;
  }
  if (f.filter(x => x >= 0).length < 3) return null;
  return f.map(x => (x < 0 ? 'x' : x));
}

function standardVoicings(name, { tuning = '', legacySong = '' } = {}) {
  const tk = tuningKey(tuning), sk = songKey(legacySong);
  name = String(name).replace(/\*/g, '');
  const c = parseChord(name);
  if (!c) return [];
  const rootIdx = noteIndex(c.root);
  let q = normQuality(c.quality);
  const results = [], seen = new Set();
  const push = (frets, label, tuned = false) => { const k = key(frets); if (seen.has(k)) return; seen.add(k); results.push(tuned ? { frets, label, tuned } : { frets, label }); };
  const names = n => {
    // Look a chord up under both spellings (A# / Bb).
    const p = parseChord(n); if (!p) return [n];
    const i = noteIndex(p.root), bi = p.bass ? noteIndex(p.bass) : -1;
    const alt = [noteName(i, false), noteName(i, true)].map(r => r + p.quality + (p.bass ? '/' + noteName(bi, bi === noteIndex(p.bass) && /b/.test(p.bass)) : ''));
    const all = new Set([n, ...alt]);
    if (p.bass) { for (const r of [noteName(i, false), noteName(i, true)]) for (const b of [noteName(bi, false), noteName(bi, true)]) all.add(r + p.quality + '/' + b); }
    return [...all];
  };
  const lib = mine();
  // Shapes made for this song's tuning first, then Jeff's everyday shapes.
  const fits = s => !s.tuning || s.tuning === tk;
  if (sk) for (const n of names(name)) (lib[n] || []).filter(s => (s.legacy || []).includes(sk) && fits(s)).forEach(s => push(toArr(s.frets), 'Your voicing · for this song' + (s.label ? ' · ' + s.label : ''), !!s.tuning));
  for (const n of names(name)) (lib[n] || []).filter(s => !s.alt && s.tuning && s.tuning === tk).forEach(s => push(toArr(s.frets), 'Your voicing · for this tuning' + (s.label ? ' · ' + s.label : ''), true));
  for (const n of names(name)) (lib[n] || []).filter(s => !s.alt && !s.tuning).forEach(s => push(toArr(s.frets || s), 'Your voicing' + (s.label ? ' · ' + s.label : '')));
  const qualities = [c.quality, q];
  for (const n of names(name)) (OPEN[n] || []).forEach(s => push(toArr(s), ''));
  // Extra shapes ("alt") come after the standard ones, so they never change a song's default.
  // (Rebuilding the old list, a shape that used to belong to one song only stays out, as it did.)
  for (const n of names(name)) (lib[n] || []).filter(s => s.alt && fits(s) && !(sk && s.wasSong)).forEach(s => push(toArr(s.frets), 'Your voicing · alternate' + (s.label ? ' · ' + s.label : ''), !!s.tuning));
  if (c.bass) {
    // Slash chord with no stored shape: build it from the main chord's shapes by putting the
    // bass note on the lowest string that can reach it (F 133211 -> F/A x03211). Only when no
    // shape can take that bass does it fall back to the main chord with a note to add the bass.
    const base = standardVoicings(c.root + c.quality, { tuning, legacySong }).filter(v => !v.tuned);
    const bassIdx = noteIndex(c.bass);
    base.forEach(v => { const f = withBass(v.frets, bassIdx); if (f) push(f, ''); });
    base.forEach(v => push(v.frets, (v.label ? v.label + ' · ' : '') + 'add ' + c.bass + ' in the bass'));
    return results;
  }
  // Find the closest shape we know: drop "add" notes, then sus, then extensions.
  const has = x => E_SHAPES[x] || A_SHAPES[x];
  let qq = q;
  if (!has(qq)) {
    const cands = [FALLBACK[q], q.replace(/\(?add\d+\)?/, ''), q.replace(/\(?add\d+\)?/, '').replace(/sus\d?/, ''), q.replace(/sus\d?/, ''), q.replace(/\d+$/, ''), /^m(?!aj)/.test(q) ? 'm' : ''];
    qq = cands.find(x => x !== undefined && has(x)) ?? '';
  }
  for (const n of names(c.root + qq)) (OPEN[n] || []).forEach(s => push(toArr(s), qq !== q ? 'Simplified: ' + c.root + qq : ''));
  movable(rootIdx, qq).sort((a, b) => baseFret(a) - baseFret(b)).forEach(f => push(f, qq !== q ? 'Simplified: ' + c.root + qq : ''));
  void qualities;
  return results;
}

// Put a bass note under a shape (standard tuning): the lowest string that can play it within
// the shape's reach gets the note, and every string below it is muted. Null if none can.
const OPEN_PC = [4, 9, 2, 7, 11, 4];
function withBass(frets, bassIdx) {
  const f = frets.map(x => (x === 'x' || x === null || x < 0 ? -1 : Number(x)));
  const low = f.findIndex(x => x >= 0); if (low < 0) return null;
  const sounding = f.filter(x => x >= 0), held = sounding.filter(x => x > 0);
  for (let s = 0; s <= Math.min(low, 2); s++) {
    for (const fret of [0, ...Array.from({ length: 12 }, (_, i) => i + 1)]) {
      if ((OPEN_PC.at(s) + fret) % 12 !== bassIdx) continue;
      const span = [...(s === low ? held.slice(f[low] > 0 ? 1 : 0) : held), ...(fret ? [fret] : [])];
      if (span.length && Math.max(...span) - Math.min(...span) > 3) continue;
      if (!fret && span.length && Math.min(...span) > 5) continue; // an open bass under a shape high up the neck
      if (s === low && fret === f[low]) return null; // already has that bass
      const out = f.map((x, i) => (i < s ? -1 : i === s ? fret : (i < low ? -1 : x)));
      return out.map(x => (x < 0 ? 'x' : x));
    }
  }
  return null;
}

export function baseFret(frets) {
  const played = frets.filter(v => v !== 'x' && v > 0);
  if (!played.length) return 1;
  const max = Math.max(...played), min = Math.min(...played);
  return max > 4 ? min : 1;
}

// SVG chord diagram. colors: {ink, grid, dot, muted}
export function diagramSVG(frets, colors) {
  const base = baseFret(frets);
  // Equal room on both sides of the grid, so the fret number (right) sits clear of the dots and the grid stays centered.
  const W = 172, H = 170, x0 = 36, y0 = 26, sx = 20, sy = 26, rows = 5;
  const parts = [];
  parts.push(`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Chord diagram">`);
  for (let s = 0; s < 6; s++) parts.push(`<line x1="${x0 + s * sx}" y1="${y0}" x2="${x0 + s * sx}" y2="${y0 + rows * sy}" stroke="${colors.grid}" stroke-width="1.2"/>`);
  for (let r = 0; r <= rows; r++) parts.push(`<line x1="${x0}" y1="${y0 + r * sy}" x2="${x0 + 5 * sx}" y2="${y0 + r * sy}" stroke="${colors.grid}" stroke-width="1.2"/>`);
  if (base === 1) parts.push(`<rect x="${x0 - 1}" y="${y0 - 4}" width="${5 * sx + 2}" height="5" rx="1" fill="${colors.ink}"/>`);
  else parts.push(`<text x="${x0 + 5 * sx + 13}" y="${y0 + sy / 2 + 6}" font-size="14.5" fill="${colors.muted}" font-family="-apple-system,system-ui,sans-serif">${base}fr</text>`);
  frets.forEach((v, s) => {
    const x = x0 + s * sx;
    if (v === 'x') parts.push(`<text x="${x}" y="${y0 - 9}" font-size="12" text-anchor="middle" fill="${colors.muted}" font-family="-apple-system,system-ui,sans-serif">×</text>`);
    else if (v === 0) parts.push(`<circle cx="${x}" cy="${y0 - 13}" r="4.5" fill="none" stroke="${colors.muted}" stroke-width="1.4"/>`);
    else parts.push(`<circle cx="${x}" cy="${y0 + (v - base + 0.5) * sy}" r="8" fill="${colors.dot}"/>`);
  });
  parts.push('</svg>');
  return parts.join('');
}

// Small chord diagram for the chord strip. Colors come from CSS (.mini), so it follows light and dark mode.
export function miniDiagramSVG(frets) {
  const f = frets.map(v => (v === 'x' || v === null || v < 0 ? 'x' : Number(v)));
  const base = baseFret(f);
  // Equal room both sides of the grid, so the fret number sits clear of the dots.
  // The picture is trimmed to the outer dots (x 21-139), so the grid lines up with the lyrics;
  // the fret number sits just past the right edge and is allowed to overflow.
  const L = 30, x = s => L + s * 20, out = ['<svg class="mini" viewBox="21 0 118 160" aria-hidden="true">'];
  for (let s = 0; s < 6; s++) out.push(`<line x1="${x(s)}" y1="26" x2="${x(s)}" y2="146"/>`);
  for (let r = base === 1 ? 1 : 0; r <= 5; r++) out.push(`<line x1="${L}" y1="${26 + r * 24}" x2="${L + 100}" y2="${26 + r * 24}"/>`);
  if (base === 1) out.push(`<rect class="nut" x="${L - 2}" y="21" width="104" height="7" rx="1.5"/>`);
  else out.push(`<text class="fr" x="${L + 111}" y="47">${base}</text>`);
  f.forEach((v, s) => {
    if (v === 'x') out.push(`<text class="mx" x="${x(s)}" y="17" text-anchor="middle">×</text>`);
    else if (v === 0) out.push(`<circle class="op" cx="${x(s)}" cy="11" r="5.5"/>`);
    else out.push(`<circle class="dot" cx="${x(s)}" cy="${26 + (v - base + 0.5) * 24}" r="9"/>`);
  });
  out.push('</svg>');
  return out.join('');
}
