// Back Pocket — music theory helpers: notes, keys, transposing, sharps vs flats.

export const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// How each key is normally spelled. true = use flats.
const MAJOR_FLATS = [false, true, false, true, false, true, false, false, true, false, true, false];
const MINOR_FLATS = [true, false, true, true, false, true, false, true, false, false, true, false];
// Preferred names for keys (index = semitone above C).
const MAJOR_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_NAMES = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];

export function noteIndex(note) {
  if (!note) return -1;
  const n = note[0].toUpperCase() + note.slice(1);
  let i = SHARPS.indexOf(n);
  if (i < 0) i = FLATS.indexOf(n);
  if (i < 0 && n === 'Cb') i = 11;
  if (i < 0 && n === 'Fb') i = 4;
  if (i < 0 && n === 'E#') i = 5;
  if (i < 0 && n === 'B#') i = 0;
  return i;
}

export function noteName(index, flats) {
  return (flats ? FLATS : SHARPS)[((index % 12) + 12) % 12];
}

// Parse "F#m", "Bb", "Am" -> {root: index, minor: bool} or null.
export function parseKey(key) {
  if (!key) return null;
  const m = String(key).trim().match(/^([A-Ga-g][#b]?)\s*(m|min|minor)?$/);
  if (!m) return null;
  const root = noteIndex(m[1]);
  if (root < 0) return null;
  return { root, minor: !!m[2] };
}

export function keyName(k) {
  if (!k) return '';
  return k.minor ? MINOR_NAMES[k.root] : MAJOR_NAMES[k.root];
}

export function keyUsesFlats(k) {
  if (!k) return false;
  return k.minor ? MINOR_FLATS[k.root] : MAJOR_FLATS[k.root];
}

export function transposeKey(key, semis) {
  const k = parseKey(key);
  if (!k) return '';
  return keyName({ root: (k.root + semis + 120) % 12, minor: k.minor });
}

// Splits a chord into root, quality and optional bass: "F#m7/C#" -> {root:'F#', quality:'m7', bass:'C#'}
export function parseChord(chord) {
  // A slash followed by a number is part of the chord (G6/9, Dadd9/11); a slash and a note is the bass.
  const m = String(chord).match(/^([A-G][#b]?)((?:[^/]|\/(?=\d))*)(?:\/([A-G][#b]?))?$/);
  if (!m) return null;
  return { root: m[1], quality: m[2] || '', bass: m[3] || '' };
}

export function transposeChord(chord, semis, flats) {
  const c = parseChord(chord);
  if (!c) return chord;
  const t = n => noteName(noteIndex(n) + semis, flats);
  return t(c.root) + c.quality + (c.bass ? '/' + t(c.bass) : '');
}

// Decide sharps or flats for a song. Uses its key when known,
// otherwise whatever the chords themselves lean toward.
export function prefersFlats(key, semis, chords) {
  const k = parseKey(key);
  if (k) return keyUsesFlats({ root: (k.root + semis + 120) % 12, minor: k.minor });
  let flat = 0, sharp = 0;
  for (const c of chords || []) {
    if (/^[A-G]b/.test(c)) flat++;
    if (/^[A-G]#/.test(c)) sharp++;
  }
  if (!semis) return flat > sharp;
  // Without a key, guess from the first chord's new root.
  const first = (chords || []).map(parseChord).find(Boolean);
  if (!first) return false;
  const root = (noteIndex(first.root) + semis + 120) % 12;
  const minor = /^m(?!aj)/.test(first.quality);
  return keyUsesFlats({ root, minor });
}

// Suggest keys from chords (shape keys, as written). Returns e.g. ['G', 'Em'] when unsure
// between a major key and its relative minor. Empty when nothing fits cleanly.
// How well a song's chords fit a key: the share of chords (by count) whose root and quality
// belong to it (sus and power chords count by root). 0 to 1.
export function keyFit(chords, key) {
  const k = parseKey(key); if (!k) return 0;
  const i = k.minor ? (k.root + 3) % 12 : k.root; // a minor key uses its relative major's chords
  const deg = [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [11, 'd']].map(([d, q]) => ((i + d) % 12) + q);
  let fit = 0, total = 0;
  for (const ch of chords) {
    const c = parseChord(ch); if (!c) continue;
    total++;
    const r = noteIndex(c.root);
    if (/^(sus|5)/.test(c.quality)) { if (deg.some(d => d.replace(/[md]$/, '') === String(r))) fit++; continue; }
    const q = /^(m(?!aj)|min|-)/.test(c.quality) ? 'm' : /^(dim|°|o)/.test(c.quality) ? 'd' : '';
    if (deg.includes(r + q)) fit++;
  }
  return total ? fit / total : 0;
}

export function suggestKeys(chords) {
  const counts = {};
  for (const ch of chords) {
    const c = parseChord(ch);
    if (!c) continue;
    const r = noteIndex(c.root);
    const neutral = /^(sus|5)/.test(c.quality);
    const k = r + (neutral ? '?' : (/^(m(?!aj)|min|-)/.test(c.quality) ? 'm' : (/^(dim|°|o)/.test(c.quality) ? 'd' : '')));
    counts[k] = (counts[k] || 0) + 1;
  }
  const entries = Object.entries(counts);
  if (!entries.length) return [];
  let best = [], bestFit = -1;
  for (let i = 0; i < 12; i++) {
    const deg = [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [11, 'd']].map(([d, q]) => ((i + d) % 12) + q);
    let fit = 0, total = 0;
    for (const [c, n] of entries) {
      total += n;
      if (c.endsWith('?')) { const r = c.slice(0, -1); if (deg.some(d => d.replace(/[md]$/, '') === r)) fit += n; }
      else if (deg.includes(c)) fit += n;
    }
    const f = fit / total;
    if (f > bestFit + 1e-9) { bestFit = f; best = [i]; } else if (Math.abs(f - bestFit) < 1e-9) best.push(i);
  }
  if (bestFit < 0.85 || best.length !== 1) return [];
  const i = best[0];
  return [MAJOR_NAMES[i], MINOR_NAMES[(i + 9) % 12]];
}

// N.C. ("no chord": the band stops). Not a chord to play, so it has no shape and stays out of the
// chord strip, but it's a normal marker above the lyrics. NC, N/C and "No chord" count too.
export const isNoChord = s => /^\s*(n\.?\s?c\.?|n\/c|no chord)\s*$/i.test(s || '');

export function chordsIn(body) {
  const out = [];
  const re = /\[([^\]]+)\]/g; let m;
  while ((m = re.exec(body || ''))) if (parseChord(m[1])) out.push(m[1]);
  return out;
}

// ---- Tunings (low string to high) ----
export const STANDARD_TUNING = ['E', 'A', 'D', 'G', 'B', 'E'];
export const TUNING_PRESETS = [
  ['Standard', 'E A D G B E'], ['Half step down', 'Eb Ab Db Gb Bb Eb'], ['Whole step down', 'D G C F A D'],
  ['Drop D', 'D A D G B E'], ['Double drop D', 'D A D G B D'], ['DADGAD', 'D A D G A D'],
  ['Open D', 'D A D F# A D'], ['Open G', 'D G D G B D'], ['Open E', 'E B E G# B E']
];
const STRING_NAMES = ['Low E', 'A', 'D', 'G', 'B', 'High E'];

// "Standard", "Drop D", "E A D G B D", "EADGBD" -> ['E','A','D','G','B','D'] (or null)
export function parseTuning(t) {
  const str = String(t || '').trim();
  if (!str || /^standard$/i.test(str)) return [...STANDARD_TUNING];
  const preset = TUNING_PRESETS.find(([n]) => n.toLowerCase() === str.toLowerCase());
  if (preset) return preset[1].split(' ');
  const notes = str.match(/[A-Ga-g][#b]?/g);
  if (!notes || notes.length !== 6) return null;
  return notes.map(n => n[0].toUpperCase() + n.slice(1));
}

export function tuningString(notes) {
  const s = notes.join(' ');
  return s === STANDARD_TUNING.join(' ') ? 'Standard' : s;
}

export function isStandardTuning(t) { const n = parseTuning(t); return !n || n.join(' ') === STANDARD_TUNING.join(' '); }

// A friendly name: a preset's name, or the strings that differ ("High E → D").
export function tuningLabel(t) {
  const n = parseTuning(t);
  if (!n) return String(t || 'Standard');
  const s = n.join(' ');
  const preset = TUNING_PRESETS.find(([, v]) => v === s);
  if (preset) return preset[0];
  const diffs = n.map((note, i) => (noteIndex(note) !== noteIndex(STANDARD_TUNING[i]) ? `${STRING_NAMES[i]} → ${note}` : null)).filter(Boolean);
  return diffs.length <= 2 ? diffs.join(', ') : s;
}

export function stringName(i) { return STRING_NAMES[i]; }

export function shiftNote(note, semis) {
  const flat = /b$/.test(note);
  return noteName(noteIndex(note) + semis, flat);
}
