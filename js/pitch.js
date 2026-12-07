// Back Pocket — the one place that works out a song's keys (1.0.63).
// Every screen that shows a key reads it from here, so they always agree.
//   Shapes:      what your hands play = the key as written + transpose.
//   Capo:        where the capo sits.
//   Sounds like: what the audience hears = shapes + capo + the tuning's shift
//                (half step down -1, whole step down -2; Drop D and other uneven tunings 0,
//                since they re-fret the shapes to the same notes).
import { transposeKey, parseKey, keyName } from './theory.js';
import { tuningShift } from './voicings.js';

export function songPitch(s) {
  const transpose = s.transpose || 0, capo = s.capo || 0, shift = tuningShift(s.tuning || '') ?? 0;
  const shapes = s.key ? transposeKey(s.key, transpose) : '';
  const sound = shapes ? transposeKey(shapes, capo + shift) : '';
  return { written: s.key || '', transpose, capo, shift, shapes, sound, moved: capo + shift !== 0 };
}

// The song view's chips: "Capo 4 · G shapes", "Sounds like B" (only when it differs from the shapes),
// or "Key of G". Tuning has its own chip.
export function pitchChips(s) {
  const p = songPitch(s), out = [];
  if (p.capo) out.push(`Capo ${p.capo}${p.shapes ? ` · ${p.shapes} shapes` : ''}`);
  else if (p.shapes) out.push(p.moved ? `${p.shapes} shapes` : `Key of ${p.shapes}`);
  if (p.moved && p.sound) out.push(`Sounds like ${p.sound}`);
  return out;
}

// The line under a title in Songs and set lists: what your hands do.
export function pitchLine(s) {
  const p = songPitch(s);
  if (p.capo) return `Capo ${p.capo}${p.shapes ? ` · ${p.shapes} shapes` : ''}`;
  if (p.shapes) return p.moved ? `${p.shapes} shapes` : `Key of ${p.shapes}`;
  return '';
}

// A stated key that may be the sounding key (a chart that says "Key: B, Capo 4"): the shape key
// the chords would be in.
export function shapesFromSound(soundKey, { capo = 0, tuning = '' } = {}) {
  return transposeKey(soundKey, -(capo + (tuningShift(tuning) ?? 0)));
}

// Keys whose shapes are friendliest on guitar (open chords), best first.
const EASY = { major: ['G', 'C', 'D', 'A', 'E'], minor: ['Em', 'Am', 'Dm', 'Bm'] };

// Ways to make a song sound in the key you want: capo (0-7) + shapes, easiest first. Always includes
// no capo, and the song's current setup if it sounds in that key. Needs the song's written key
// (for major or minor, and to work out the transpose).
export function capoOptions(s, soundKey, { maxCapo = 7 } = {}) {
  const k = parseKey(s.key), target = parseKey(soundKey);
  if (!k || !target) return [];
  const want = keyName({ root: target.root, minor: k.minor });
  const shift = tuningShift(s.tuning || '') ?? 0, easy = EASY[k.minor ? 'minor' : 'major'];
  const cur = songPitch(s);
  const all = [];
  for (let capo = 0; capo <= maxCapo; capo++) {
    const shapes = transposeKey(want, -(capo + shift));
    const transpose = ((parseKey(shapes).root - k.root + 18) % 12) - 6; // -6..5, the smaller way round
    const rank = easy.indexOf(shapes);
    // Easier shapes first, but a high capo counts against it (capo 2 with A shapes beats capo 7 with D).
    all.push({ capo, shapes, transpose, easy: rank >= 0, current: cur.sound === want && cur.capo === capo, score: (rank >= 0 ? rank : 20) + capo * 0.5 });
  }
  const pick = all.filter(o => o.easy || o.capo === 0 || o.current);
  pick.sort((a, b) => (b.current - a.current) || (a.score - b.score) || (a.capo - b.capo));
  return pick;
}

// The 12 keys to offer, in the song's mode, from C.
export function keyChoices(s) {
  const k = parseKey(s.key); if (!k) return [];
  return Array.from({ length: 12 }, (_, i) => keyName({ root: i, minor: k.minor }));
}
