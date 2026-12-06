// Playback helpers shared by the song view and stage mode:
// smooth auto-scroll, pinch-to-zoom, keeping the screen awake, set-list swipes.
import { state } from '../app.js';

// Smooth auto-scroll. Speed is a percentage; 100% moves about one line of text
// every few seconds, scaled to the text size. Speed changes apply instantly.
// A tap never pauses it; only dragging the page with a finger does, and it carries
// on from wherever you leave it.
export class AutoScroller {
  constructor(el, { getSpeed, getFontPx, onEnd, onChange, content }) {
    this.el = el; this.content = content || el.firstElementChild; this.getSpeed = getSpeed; this.getFontPx = getFontPx; this.onEnd = onEnd; this.onChange = onChange;
    this.playing = false; this.dragging = false; this.pos = 0; this.lastSet = 0; this.last = 0; this.raf = 0;
    this._move = e => { if (e.touches && e.touches.length === 1) this.dragging = true; };
    this._end = () => { if (this.dragging) { this.dragging = false; this.pos = this.el.scrollTop; this.lastSet = this.pos; } };
    el.addEventListener('touchmove', this._move, { passive: true });
    el.addEventListener('touchend', this._end, { passive: true });
    el.addEventListener('touchcancel', this._end, { passive: true });
  }
  start() {
    if (this.playing) return;
    const max = this.el.scrollHeight - this.el.clientHeight;
    if (this.el.scrollTop >= max - 2) this.el.scrollTop = 0; // at the end: start over
    this.playing = true; state.playing = true;
    this.pos = this.el.scrollTop; this.lastSet = this.pos; this.last = performance.now();
    const step = t => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t;
      const cur = this.el.scrollTop;
      if (this.dragging || Math.abs(cur - this.lastSet) > 2) {
        // The page was moved by hand (or by momentum): continue from there.
        this.pos = cur; this.lastSet = cur;
        if (this.content) this.content.style.transform = '';
      } else {
        this.pos += this.getFontPx() * 1.15 * (this.getSpeed() / 100) * dt;
        const max = this.el.scrollHeight - this.el.clientHeight;
        if (this.pos >= max) { this.el.scrollTop = max; this.stop(); this.onEnd && this.onEnd(); return; }
        // iPhones only scroll in whole pixels, which looks steppy at slow speeds. Scroll by
        // whole pixels and slide the text by the leftover fraction for silky motion.
        const whole = Math.floor(this.pos);
        if (this.el.scrollTop !== whole) this.el.scrollTop = whole;
        this.lastSet = this.el.scrollTop;
        const frac = this.pos - this.lastSet;
        if (this.content) this.content.style.transform = frac > 0.01 && frac < 1.5 ? `translate3d(0,${(-frac).toFixed(3)}px,0)` : '';
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
    this.onChange && this.onChange(true);
  }
  stop() {
    if (!this.playing) return;
    this.playing = false; state.playing = false; cancelAnimationFrame(this.raf);
    if (this.content) this.content.style.transform = '';
    this.onChange && this.onChange(false);
  }
  toggle() { this.playing ? this.stop() : this.start(); }
  destroy() {
    this.stop();
    this.el.removeEventListener('touchmove', this._move);
    this.el.removeEventListener('touchend', this._end);
    this.el.removeEventListener('touchcancel', this._end);
  }
}

// Two-finger pinch changes the text size. onZoom(z) live; onEnd(z) when fingers lift.
// accept(e): optional, decides from the first finger whether this pinch is ours (so the chord
// strip and the lyrics can each have their own pinch on the same scroller).
export function pinchZoom(el, { get, set, onEnd, min = 0.7, max = 2.2, accept }) {
  let start = null, raf = 0, pending = null;
  const dist = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const ts = e => { if (e.touches.length === 2 && (!accept || accept(e))) { start = { d: dist(e), z: get() }; } };
  const tm = e => {
    if (e.touches.length === 2 && start) {
      e.preventDefault();
      // One update per frame, so the page redraws smoothly instead of on every touch event.
      pending = Math.round(Math.max(min, Math.min(max, start.z * dist(e) / start.d)) * 100) / 100;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending != null) { set(pending); pending = null; } });
    }
  };
  const te = e => {
    if (start && e.touches.length < 2) {
      start = null;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (pending != null) { set(pending); pending = null; }
      onEnd && onEnd(get());
    }
  };
  el.addEventListener('touchstart', ts, { passive: true });
  el.addEventListener('touchmove', tm, { passive: false });
  el.addEventListener('touchend', te, { passive: true });
  el.addEventListener('touchcancel', te, { passive: true });
  return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); el.removeEventListener('touchcancel', te); };
}

// Keep the screen on (used by stage mode only), where the device supports it.
export function keepAwake() {
  let lock = null, alive = true;
  const req = async () => {
    try { if (alive && 'wakeLock' in navigator && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); if (!alive) lock.release(); } } catch (e) { /* not allowed or unsupported */ }
  };
  const vis = () => { if (document.visibilityState === 'visible') req(); };
  document.addEventListener('visibilitychange', vis);
  req();
  return () => { alive = false; document.removeEventListener('visibilitychange', vis); try { lock && lock.release(); } catch (e) { /* ignore */ } };
}

// Swipe between songs in a set: the page follows your finger, then slides
// the rest of the way (or springs back if you let go early).
// target = the element that moves; canGo(dir) says whether there's a song that way.
export function pageSwipe(el, target, { canGo, onCommit }) {
  let s = null;
  const width = () => target.offsetWidth || window.innerWidth;
  const set = (x, anim) => { target.style.transition = anim ? 'transform 0.26s cubic-bezier(.2,.8,.2,1)' : 'none'; target.style.transform = x ? `translateX(${x}px)` : ''; };
  const ts = e => { s = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), mode: null, dx: 0 } : null; };
  const tm = e => {
    if (!s) return;
    if (e.touches.length !== 1) { if (s.mode === 'h') set(0, true); s = null; return; }
    const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
    if (!s.mode) { if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; s.mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'h' : 'v'; }
    if (s.mode !== 'h') return;
    e.preventDefault();
    const dir = dx < 0 ? 1 : -1;
    s.dx = canGo(dir) ? dx : dx * 0.25; // rubber-band at the ends of the set
    set(s.dx, false);
  };
  const te = () => {
    if (!s || s.mode !== 'h') { s = null; return; }
    const dx = s.dx, dir = dx < 0 ? 1 : -1, fast = Math.abs(dx) / Math.max(1, Date.now() - s.t) > 0.5;
    s = null;
    if (canGo(dir) && (Math.abs(dx) > width() * 0.28 || (fast && Math.abs(dx) > 40))) {
      set(-dir * width(), true);
      setTimeout(() => onCommit(dir), 230);
    } else set(0, true);
  };
  el.addEventListener('touchstart', ts, { passive: true });
  el.addEventListener('touchmove', tm, { passive: false });
  el.addEventListener('touchend', te, { passive: true });
  el.addEventListener('touchcancel', te, { passive: true });
  return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); el.removeEventListener('touchcancel', te); };
}

// After a swipe, slide the new song in from the side it came from.
export function slideIn(target) {
  const dir = Number(sessionStorage.getItem('bp-slide') || 0);
  sessionStorage.removeItem('bp-slide');
  if (!dir) return;
  target.style.transition = 'none';
  target.style.transform = `translateX(${dir * (target.offsetWidth || window.innerWidth)}px)`;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    target.style.transition = 'transform 0.28s cubic-bezier(.2,.8,.2,1)';
    target.style.transform = '';
  }));
}

export function clampSpeed(v) { return Math.max(10, Math.min(400, Math.round(v))); }
