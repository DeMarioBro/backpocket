// Back Pocket — moving song-specific shapes onto the songs themselves (1.0.61).
// Before 1.0.61, a shape made for one song found its song by title (voicings.json "songs"), so
// renaming the song lost it, and some picks were saved as a position in the list ("the 3rd
// shape"), which points at a different shape whenever the list changes. This writes each song's
// shapes into its own picks as fret patterns, so every chord looks exactly as it did before.
// Runs once per song (shapesOnSong marks it done). Songs made from 1.0.61 on start marked.
import * as db from './db.js';
import { voicingsFor, chordLibrary } from './voicings.js';
import { chordsIn, isNoChord } from './theory.js';
import { chordMapper } from './views/common.js';

const fk = v => v.frets.join(',');

// Find a saved pick in a list of shapes, the way the song view always has.
function findPick(vs, p) {
  if (p == null) return -1;
  if (typeof p === 'number') return Math.min(p, vs.length - 1);
  return vs.findIndex(v => fk(v) === p || (v.std && v.std.join(',') === p));
}

// The chord names a song's picks are saved under: as shown (after its transpose).
export function songChordNames(song) {
  const map = chordMapper(song);
  return [...new Set(chordsIn(song.body || '').filter(c => !isNoChord(c)).map(map))];
}

// The picks a song needs so it shows what it showed before. Null when it's already done.
export function moveShapesOntoSong(song) {
  if (song.shapesOnSong) return null;
  const voicings = { ...(song.voicings || {}) }, voicingAt = { ...(song.voicingAt || {}) };
  const opts = { tuning: song.tuning };
  const oldList = new Map(), newList = new Map();
  const before = n => { if (!oldList.has(n)) oldList.set(n, voicingsFor(n, { ...opts, legacySong: song.title || '' })); return oldList.get(n); };
  const after = n => { if (!newList.has(n)) newList.set(n, voicingsFor(n, opts)); return newList.get(n); };
  const set = (o, k, v) => { if (v === undefined) delete o[k]; else o[k] = v; };

  // The shape each chord used everywhere in the song. It goes on the song as a fret pattern,
  // unless the song had no pick and the default from now on is that same shape anyway.
  for (const n of new Set([...songChordNames(song), ...Object.keys(voicings)])) {
    const vs = before(n); if (!vs.length) continue;
    const p = voicings[n], i = findPick(vs, p), target = fk(vs[Math.max(0, i)]);
    const sameAsDefault = after(n).length > 0 && fk(after(n)[0]) === target;
    if (p == null || i < 0) set(voicings, n, sameAsDefault ? undefined : target);
    else set(voicings, n, target);
  }
  // Per-spot picks: as fret patterns. A pick that never matched anything showed the "every"
  // shape, so it goes, and the spot keeps showing that.
  for (const [k, p] of Object.entries(voicingAt)) {
    const n = k.slice(0, k.lastIndexOf('|')), vs = before(n);
    if (!vs.length) continue;
    const i = findPick(vs, p);
    if (i < 0) { set(voicingAt, k, undefined); continue; }
    set(voicingAt, k, fk(vs[i]));
  }
  // Marked done, so it never runs twice on the same picks (reading a pick the old way and the new
  // way can differ). The mark travels with the picks in a merge (backup.js SETTINGS).
  return { voicings, voicingAt, shapesOnSong: 1 };
}

// Run over every song on this device: at launch, and after a backup file is merged in (it may
// come from a device that hasn't moved its shapes yet). Picks are playback settings, so no
// history entry, and no new timestamp: the other device works out the same picks on its own.
// Only with Jeff's chord library on: built-in shapes never had song-specific ones.
export async function moveAllShapes() {
  if (chordLibrary() !== 'jeff') return 0;
  let n = 0;
  for (const s of await db.getAll('songs')) {
    const patch = moveShapesOntoSong(s);
    if (patch) { await db.put('songs', { ...s, ...patch }); n++; }
  }
  return n;
}
