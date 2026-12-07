// Stage mode: just the song, big and dark. Tap the middle to play/pause,
// the top edge for faster, the bottom edge for slower. X exits.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon } from '../ui.js';
import { songHTML, stripDz } from './common.js';
import { AutoScroller, pinchZoom, keepAwake, pageSwipe, clampSpeed } from './playback.js';
import { isStandardTuning, tuningLabel } from '../theory.js';
import { pref } from '../prefs.js';
import { pitchChips } from '../pitch.js';

const BASE_PX = 17; // same as the song view, so a song's zoom looks identical in both

export async function render(root, [id], query) {
  let song = await db.get('songs', id);
  if (!song) { go('#/songs', { replace: true }); return; }
  const set = query.set ? await db.get('setlists', query.set) : null;
  const setIds = set ? (set.songIds || []) : [];
  let setIdx = set ? (query.i !== undefined ? Number(query.i) : setIds.indexOf(id)) : -1;
  const step = pref('speedStep');
  // Title (same size as the song view), artist under it, then capo / tuning / set position.
  const info = (s, i) => {
    const meta = [...pitchChips(s).map(esc), isStandardTuning(s.tuning) ? '' : 'Tuning: ' + esc(tuningLabel(s.tuning)), set ? `${i + 1} of ${setIds.length}` : ''].filter(Boolean).join(' · ');
    return `<span class="sttitle">${esc(s.title || '')}</span>${s.artist ? `<span class="startist">${esc(s.artist)}</span>` : ''}${meta ? `<span class="stmeta">${meta}</span>` : ''}`;
  };
  const exitHref = `#/song/${id}${set ? `?set=${set.id}&i=${setIdx}` : ''}`;

  root.innerHTML = `
    <div class="stage"><div class="slider" id="slider">
      <div class="songscroll" id="sc"><div class="songbody songtext" id="body"></div></div></div>
      <a class="stx" href="${esc(exitHref)}" aria-label="Exit stage mode">${icon.x}</a>
      <div class="bighud" id="hud"></div>
    </div>`;
  const sc = root.querySelector('#sc'), body = root.querySelector('#body'), hud = root.querySelector('#hud');
  const fontPx = () => BASE_PX * (song.zoom || 1);
  // The title, capo and tuning line sits at the top of the song and scrolls away with it.
  body.innerHTML = `<div class="stinfo">${info(song, setIdx)}</div>` + songHTML(song, { tappable: false });
  body.style.setProperty('--fs', fontPx() + 'px'); body.style.setProperty('--dz', stripDz(song));

  let hudT;
  const showHud = (ic, big, small) => {
    hud.innerHTML = `${ic || ''}<b>${esc(big)}</b>${small ? `<small>${esc(small)}</small>` : ''}`;
    hud.classList.add('show'); clearTimeout(hudT); hudT = setTimeout(() => hud.classList.remove('show'), 1000);
  };
  const scroller = new AutoScroller(sc, { getSpeed: () => song.speed || 100, getFontPx: fontPx, content: body });

  // Taps are read by position (top, middle, bottom) so scrolling still works normally.
  let tStart = null;
  const onDown = e => { tStart = { x: e.clientX, y: e.clientY, t: Date.now() }; };
  const onUp = async e => {
    if (!tStart) return;
    const moved = Math.hypot(e.clientX - tStart.x, e.clientY - tStart.y), quick = Date.now() - tStart.t < 400;
    tStart = null;
    if (moved > 12 || !quick || e.target.closest('.stx')) return;
    const h = window.innerHeight, y = e.clientY;
    const zone = y < h * 0.35 ? 'faster' : y > h * 0.65 ? 'slower' : 'play'; // top 35%, middle 30%, bottom 35%
    if (zone === 'play') { scroller.toggle(); showHud(scroller.playing ? icon.play.replace('width="18" height="18"', 'width="28" height="28"') : icon.pause.replace('width="18" height="18"', 'width="28" height="28"'), scroller.playing ? 'Playing' : 'Paused', `${song.speed || 100}%`); return; }
    song.speed = clampSpeed((song.speed || 100) + (zone === 'faster' ? step : -step));
    if (!scroller.playing) scroller.toggle(); // faster or slower also starts a paused song
    showHud(zone === 'faster' ? icon.up : icon.down, `${song.speed}%`, 'Scroll speed');
    song = (await db.saveSettings(song.id, { speed: song.speed })) || song;
  };
  sc.addEventListener('pointerdown', onDown);
  sc.addEventListener('pointerup', onUp);

  const unpinch = pinchZoom(sc, {
    get: () => song.zoom || 1,
    set: z => { song.zoom = z; body.style.setProperty('--fs', fontPx() + 'px'); },
    onEnd: z => db.saveSettings(song.id, { zoom: z })
  });
  // Neighbouring songs in the set sit just off-screen so a swipe reveals them.
  const slider = root.querySelector('#slider');
  const peek = async dir => {
    const ni = setIdx + dir; if (ni < 0 || ni >= setIds.length) return;
    const s2 = await db.get('songs', setIds[ni]); if (!s2) return;
    const el = document.createElement('div');
    el.className = 'peek'; el.setAttribute('aria-hidden', 'true'); el.style.left = (dir * 100) + '%';
    el.innerHTML = `<div class="songscroll"><div class="songbody songtext" style="--fs:${(BASE_PX * (s2.zoom || 1)).toFixed(1)}px;--dz:${stripDz(s2)}"><div class="stinfo">${info(s2, ni)}</div>${songHTML(s2, { tappable: false })}</div></div>`;
    slider.append(el);
  };
  if (set) { peek(1); peek(-1); }
  const unswipe = set ? pageSwipe(sc, slider, {
    canGo: dir => setIdx + dir >= 0 && setIdx + dir < setIds.length,
    onCommit: dir => { const ni = setIdx + dir; go(`#/stage/${setIds[ni]}?set=${set.id}&i=${ni}`, { replace: true }); }
  }) : () => {};
  const unwake = keepAwake();

  return () => { scroller.destroy(); unpinch(); unswipe(); unwake(); sc.removeEventListener('pointerdown', onDown); sc.removeEventListener('pointerup', onUp); };
}
