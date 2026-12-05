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
  const m = String(chord).match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/);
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

export function chordsIn(body) {
  const out = [];
  const re = /\[([^\]]+)\]/g; let m;
  while ((m = re.exec(body || ''))) if (parseChord(m[1])) out.push(m[1]);
  return out;
}
