// A plucked-string sound made in the browser (Karplus-Strong), so a chord shape can be heard
// with no audio files. Strums low to high, in the song's tuning, with the capo applied.
import { parseTuning, noteIndex } from './theory.js';

const STD = ['E', 'A', 'D', 'G', 'B', 'E'];
const STD_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
let ctx = null;
const cache = new Map();

function audio() {
  if (!ctx) {
    // iPhone: 'playback' lets the sound play even with the ring/silent switch on silent.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older iOS */ }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Each open string's pitch (MIDI number) in a tuning, taking the nearest pitch to standard.
export function stringMidis(tuning) {
  const t = parseTuning(tuning) || STD;
  return t.map((n, i) => STD_MIDI[i] + ((((noteIndex(n) - noteIndex(STD[i])) % 12) + 18) % 12) - 6);
}

function pluck(ac, freq, seconds = 2.4) {
  const key = Math.round(freq * 10);
  if (cache.has(key)) return cache.get(key);
  const sr = ac.sampleRate, n = Math.max(2, Math.round(sr / freq)), len = Math.floor(sr * seconds);
  const buf = ac.createBuffer(1, len, sr), out = buf.getChannelData(0);
  const ring = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; ring[i] = prev = 0.6 * r + 0.4 * prev; } // softened pick noise
  const decay = 0.9965;
  for (let i = 0, j = 0; i < len; i++) {
    const k = (j + 1) % n, v = ring[j];
    out[i] = v;
    ring[j] = decay * 0.5 * (v + ring[k]);
    j = k;
  }
  const fade = Math.floor(sr * 0.25); // no click at the end
  for (let i = 0; i < fade; i++) out[len - fade + i] *= 1 - i / fade;
  cache.set(key, buf);
  return buf;
}

// Strum a shape: frets low E to high E ('x' = muted).
export function strum(frets, { tuning = 'Standard', capo = 0 } = {}) {
  const ac = audio(); if (!ac) return false;
  const midis = stringMidis(tuning);
  const master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
  const t0 = ac.currentTime + 0.04;
  let k = 0;
  frets.forEach((f, i) => {
    const fr = Number(f);
    if (f === 'x' || f === 'X' || f == null || Number.isNaN(fr)) return;
    const midi = midis[i] + fr + (capo || 0);
    const src = ac.createBufferSource();
    src.buffer = pluck(ac, 440 * Math.pow(2, (midi - 69) / 12));
    const g = ac.createGain(); g.gain.value = 0.32;
    src.connect(g); g.connect(master);
    src.start(t0 + k++ * 0.038);
  });
  return true;
}
