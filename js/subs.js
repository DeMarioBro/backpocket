// Long-press substitutions: other chords to try in place of one (D → Dmaj7, Dsus2, D/F#…),
// and rewriting the song when one is chosen.
import { parseChord, noteIndex, noteName, transposeChord, prefersFlats, chordsIn } from './theory.js';
import { voicingsFor, libraryNames, normQuality } from './voicings.js';
import { chordMapper } from './views/common.js';

// Candidate chords for `name`, Jeff's own shapes with the same root first. Only chords with a
// diagram are offered.
export function substitutions(name, tuning = '', song = '') {
  const c = parseChord(name); if (!c) return [];
  const R = c.root, i = noteIndex(R), flats = /b/.test(R);
  const nn = s => noteName(i + s, flats);
  const q = c.quality, minor = /^m(?!aj)/.test(q), dom = /^(7|9|11|13)/.test(q);
  let list;
  if (minor) list = ['m7', 'm(add9)', 'm9', 'm6', 'sus2', 'sus4', '', 'm/' + nn(7)].map(x => R + x);
  else if (dom) list = ['', '9', '7sus4', 'sus4', 'maj7', '6', '13'].map(x => R + x);
  else list = ['maj7', 'add9', 'sus2', 'sus4', '6', '7', '/' + nn(4), '/' + nn(7), 'm'].map(x => R + x);
  if (c.bass) list.unshift(R + q);
  const same = n => { const p = parseChord(n); return p && noteIndex(p.root) === i; };
  const yours = libraryNames(tuning, song).filter(same);
  // Same chord, different spelling (Em(add9), Emadd9, Emadd2: a 2nd and a 9th are the same note)
  // counts once.
  const id = n => { const p = parseChord(n); return p ? noteIndex(p.root) + ':' + normQuality(p.quality).replace(/[()]/g, '') + ':' + (p.bass ? noteIndex(p.bass) : '') : n; };
  const seen = new Set([id(name)]), out = [];
  for (const n of [...yours, ...list]) {
    if (seen.has(id(n))) continue; seen.add(id(n));
    if (voicingsFor(n, { tuning, song }).length) out.push(n);
  }
  return out.slice(0, 14);
}

// The displayed chord at every chord spot in the song, in reading order (same order as the
// song view counts them). Directive lines and tab blocks hold no chord spots.
export function chordSpots(song) {
  const map = chordMapper(song), spots = [];
  walk(song.body, w => { spots.push(map(w)); return w; });
  return spots;
}

function walk(body, fn) {
  let inTab = false;
  return String(body || '').split('\n').map(line => {
    const t = line.trim();
    if (/^\{\s*(start_of_tab|sot)\b/i.test(t)) { inTab = true; return line; }
    if (/^\{\s*(end_of_tab|eot)\b/i.test(t)) { inTab = false; return line; }
    if (inTab || t.startsWith('{')) return line;
    return line.replace(/\[([^\]]+)\]/g, (m, w) => '[' + fn(w) + ']');
  }).join('\n');
}

// Swap the chord shown as `from` for `to` (as shown), at its nth spot or at every spot
// (n = 'all'). Returns the new body and the per-spot shape picks carried over to match.
export function swapChord(song, from, n, to) {
  const map = chordMapper(song), t = song.transpose || 0;
  const flats = prefersFlats(song.key, 0, chordsIn(song.body));
  const written = t ? transposeChord(to, -t, flats) : to;
  const before = chordSpots(song);
  let seen = -1;
  const body = walk(song.body, w => {
    if (map(w) !== from) return w;
    seen++;
    return n === 'all' || seen === n || (n instanceof Set && n.has(seen)) ? written : w;
  });
  const after = chordSpots({ ...song, body });
  // Carry per-spot shape picks across: same spot, same chord name -> keep the pick.
  const idx = list => { const c = {}; return list.map(x => (c[x] = (c[x] ?? -1) + 1)); };
  const bi = idx(before), ai = idx(after), old = song.voicingAt || {}, at = {};
  before.forEach((nm, p) => {
    const v = old[nm + '|' + bi[p]];
    if (v != null && after[p] === nm) at[nm + '|' + ai[p]] = v;
  });
  return { body, voicingAt: at, count: n === 'all' ? before.filter(x => x === from).length : n instanceof Set ? n.size : 1 };
}
