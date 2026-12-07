// Back Pocket — part of the song view (views/song.js): pinch and long-press.
// Pinch on the chord diagrams sizes the diagrams (per song, per device, shared with stage mode);
// pinch anywhere else sizes the lyrics. Long-press a chord (hold still ~0.45s) to try other chords.
// A tap right after either is ignored (blocked()), so lifting fingers never opens a chord.
import { pinchZoom } from '../playback.js';

export function songGestures(sc, ctx, { showHud, applyZoom, onLongPress }) {
  let pinchAt = 0, longPressAt = 0, lp = null;
  const body = ctx.body;
  // A new song's 'auto' size, as the number a pinch starts from (diagram width / width at 100%).
  const autoDz = () => {
    const st = body.querySelector('.stripd'), cell = st && st.querySelector('.ch.sd');
    if (!st || !cell) return 1;
    const W = st.clientWidth, unit = W >= 520 ? 54.6 : (W - 20) / 6 * 0.7375;
    return Math.round(cell.getBoundingClientRect().width / unit * 100) / 100;
  };
  const onStrip = e => !!(e.touches[0].target.closest && e.touches[0].target.closest('.stripd'));
  const lpCancel = () => { if (lp) { clearTimeout(lp.t); lp.ch.classList.remove('pressing'); lp = null; } };
  const cleanups = [];
  cleanups.push(pinchZoom(sc, {
    accept: onStrip, min: 0.6, max: 3,
    get: () => (typeof ctx.song.stripZoom === 'number' ? ctx.song.stripZoom : autoDz()),
    set: z => { pinchAt = Date.now(); lpCancel(); ctx.song.stripZoom = z; body.querySelectorAll('.stripd.auto').forEach(el => el.classList.remove('auto')); body.style.setProperty('--dz', z); showHud(`Chord diagrams ${Math.round(z * 100)}%`); },
    onEnd: z => { pinchAt = Date.now(); ctx.save({ stripZoom: z }); }
  }));
  cleanups.push(pinchZoom(sc, {
    accept: e => !onStrip(e),
    get: () => ctx.song.zoom || 1,
    set: z => { pinchAt = Date.now(); lpCancel(); ctx.song.zoom = z; applyZoom(); showHud(`Text size ${Math.round(z * 100)}%`); },
    onEnd: z => { pinchAt = Date.now(); ctx.save({ zoom: z }); }
  }));

  const lpDown = e => {
    if (lp) { lpCancel(); pinchAt = Date.now(); return; } // a second finger means a pinch, not a press
    if (Date.now() - pinchAt < 700) return;
    const ch = e.target.closest('.ch[data-chord]'); if (!ch) return;
    ch.classList.add('pressing');
    lp = { x: e.clientX, y: e.clientY, ch, t: setTimeout(() => {
      ch.classList.remove('pressing'); longPressAt = Date.now(); lp = null;
      onLongPress(ch.dataset.chord, Number(ch.dataset.n) || 0, !!ch.dataset.all);
    }, 450) };
  };
  const lpMove = e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) lpCancel(); };
  const noMenu = e => { if (e.target.closest('.ch')) e.preventDefault(); };
  sc.addEventListener('pointerdown', lpDown); sc.addEventListener('pointermove', lpMove);
  sc.addEventListener('pointerup', lpCancel); sc.addEventListener('pointercancel', lpCancel); sc.addEventListener('scroll', lpCancel, { passive: true });
  sc.addEventListener('contextmenu', noMenu);
  cleanups.push(() => { lpCancel(); sc.removeEventListener('pointerdown', lpDown); sc.removeEventListener('pointermove', lpMove); sc.removeEventListener('pointerup', lpCancel); sc.removeEventListener('pointercancel', lpCancel); sc.removeEventListener('scroll', lpCancel); sc.removeEventListener('contextmenu', noMenu); });

  return {
    // The long-press just opened substitutions, or a pinch just ended: its fingers aren't a tap.
    blocked: () => Date.now() - longPressAt < 700 || Date.now() - pinchAt < 700,
    destroy: () => cleanups.forEach(f => f())
  };
}
