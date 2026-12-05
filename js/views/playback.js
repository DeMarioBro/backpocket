// Playback helpers shared by the song view and stage mode:
// smooth auto-scroll, pinch-to-zoom, keeping the screen awake, set-list swipes.
import { state } from '../app.js';

// Smooth auto-scroll. Speed is a percentage; 100% moves about one line of text
// every few seconds, scaled to the text size.
export class AutoScroller {
  constructor(el, { getSpeed, getFontPx, onEnd, onChange }) {
    this.el = el; this.getSpeed = getSpeed; this.getFontPx = getFontPx; this.onEnd = onEnd; this.onChange = onChange;
    this.playing = false; this.hold = false; this.pos = 0; this.last = 0; this.raf = 0;
    this._down = () => { this.hold = true; clearTimeout(this._ht); };
    this._up = () => { clearTimeout(this._ht); this._ht = setTimeout(() => { this.hold = false; this.pos = this.el.scrollTop; }, 700); };
    el.addEventListener('touchstart', this._down, { passive: true });
    el.addEventListener('touchend', this._up, { passive: true });
    el.addEventListener('touchcancel', this._up, { passive: true });
    el.addEventListener('wheel', () => { this._down(); this._up(); }, { passive: true });
  }
  start() {
    if (this.playing) return;
    const max = this.el.scrollHeight - this.el.clientHeight;
    if (this.el.scrollTop >= max - 2) this.el.scrollTop = 0; // at the end: start over
    this.playing = true; state.playing = true; this.pos = this.el.scrollTop; this.last = performance.now();
    const step = t => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t;
      if (!this.hold) {
        const pxPerSec = this.getFontPx() * 1.15 * (this.getSpeed() / 100);
        this.pos += pxPerSec * dt;
        const max = this.el.scrollHeight - this.el.clientHeight;
        if (this.pos >= max) { this.el.scrollTop = max; this.stop(); this.onEnd && this.onEnd(); return; }
        if (Math.abs(this.el.scrollTop - this.pos) > 40) this.pos = this.el.scrollTop; // the user moved it
        this.el.scrollTop = this.pos;
      } else this.pos = this.el.scrollTop;
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
    this.onChange && this.onChange(true);
  }
  stop() {
    if (!this.playing) return;
    this.playing = false; state.playing = false; cancelAnimationFrame(this.raf);
    this.onChange && this.onChange(false);
  }
  toggle() { this.playing ? this.stop() : this.start(); }
  destroy() {
    this.stop();
    this.el.removeEventListener('touchstart', this._down);
    this.el.removeEventListener('touchend', this._up);
    this.el.removeEventListener('touchcancel', this._up);
  }
}

// Two-finger pinch changes the text size. onZoom(z) live; onEnd(z) when fingers lift.
export function pinchZoom(el, { get, set, onEnd, min = 0.7, max = 2.2 }) {
  let start = null;
  const dist = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const ts = e => { if (e.touches.length === 2) { start = { d: dist(e), z: get() }; } };
  const tm = e => {
    if (e.touches.length === 2 && start) {
      e.preventDefault();
      const z = Math.max(min, Math.min(max, start.z * dist(e) / start.d));
      set(Math.round(z * 100) / 100);
    }
  };
  const te = e => { if (start && e.touches.length < 2) { start = null; onEnd && onEnd(get()); } };
  el.addEventListener('touchstart', ts, { passive: true });
  el.addEventListener('touchmove', tm, { passive: false });
  el.addEventListener('touchend', te, { passive: true });
  el.addEventListener('touchcancel', te, { passive: true });
  return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); el.removeEventListener('touchcancel', te); };
}

// Keep the screen on while a song is open (where the device supports it).
export function keepAwake() {
  let lock = null, alive = true;
  const req = async () => {
    try { if (alive && 'wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed or unsupported */ }
  };
  const vis = () => { if (document.visibilityState === 'visible') req(); };
  document.addEventListener('visibilitychange', vis);
  req();
  return () => { alive = false; document.removeEventListener('visibilitychange', vis); try { lock && lock.release(); } catch (e) { /* ignore */ } };
}

// A quick horizontal swipe (one finger). dir = 1 for next (swipe right-to-left), -1 for previous.
export function swipe(el, onSwipe) {
  let s = null;
  const ts = e => { s = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null; };
  const te = e => {
    if (!s || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
    if (Date.now() - s.t < 700 && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.5) onSwipe(dx < 0 ? 1 : -1);
    s = null;
  };
  el.addEventListener('touchstart', ts, { passive: true });
  el.addEventListener('touchend', te, { passive: true });
  return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchend', te); };
}

export function clampSpeed(v) { return Math.max(10, Math.min(400, Math.round(v))); }
