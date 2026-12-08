// Back Pocket — the Chord shapes step of a PDF import (1.0.65): reading the frets you type, and
// checking them against your chord library (Jeff's rule: a shape already in the library under
// another name gets flagged, so the same shape doesn't end up with two names).
import { voicingsFor, libraryEntries, tuningKey, chordLibrary } from './voicings.js';
import { chordsIn, isNoChord } from './theory.js';

// "3-2-0-0-3-3", "3 2 0 0 3 3", "320033", "x32010", "10-10-12-x-x-x" -> [3,2,0,0,3,3] (low to high).
// Null if it isn't six strings.
export function parseFretInput(s) {
  const t = String(s || '').trim().toLowerCase().replace(/[×]/g, 'x');
  if (!t) return null;
  const parts = /[-,\s/.]/.test(t) ? t.split(/[-,\s/.]+/).filter(Boolean) : t.split('');
  if (parts.length !== 6) return null;
  const f = parts.map(p => (p === 'x' ? 'x' : /^\d{1,2}$/.test(p) && Number(p) <= 24 ? Number(p) : null));
  return f.includes(null) || f.every(v => v === 'x') ? null : f;
}
export const fretText = f => (f ? f.join('-') : '');

// The song's chords, in order, once each (no N.C.).
export function songChords(body) { return [...new Set(chordsIn(body).filter(c => !isNoChord(c)))]; }

// What the app would use for a chord now (your library first, then built-in shapes).
export function defaultShape(name, tuning) {
  const v = voicingsFor(name, { tuning })[0];
  return v ? { frets: v.frets, mine: /^Your voicing/.test(v.label || '') } : null;
}

// Library names that already have exactly this shape (in this tuning), other than this chord's own.
export function libraryNamesFor(frets, name, tuning) {
  if (!frets || chordLibrary() !== 'jeff') return { same: false, others: [] };
  const k = frets.join(','), tk = tuningKey(tuning);
  const fk = e => (Array.isArray(e.frets) ? e.frets.join(',') : String(e.frets || ''));
  const hits = libraryEntries().filter(e => fk(e) === k && (e.tuning ? tuningKey(e.tuning) : '') === tk);
  const isThis = e => e.name === name || (e.aliases || []).includes(name);
  return { same: hits.some(isThis), others: [...new Set(hits.filter(e => !isThis(e)).map(e => e.name))] };
}
