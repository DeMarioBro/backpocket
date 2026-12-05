// Stage mode: just the song, big and dark. Tap the middle to play/pause,
// the top edge for faster, the bottom edge for slower. X exits.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon } from '../ui.js';
import { songHTML } from './common.js';
import { AutoScroller, pinchZoom, keepAwake, pageSwipe, slideIn, clampSpeed } from './playback.js';

const BASE_PX = 22;

export async function render(root, [id], query) {
  let song = await db.get('songs', id);
  if (!song) { go('#/songs', { replace: true }); return; }
  const set = query.set ? await db.get('setlists', query.set) : null;
  const setIds = set ? (set.songIds || []) : [];
  let setIdx = set ? (query.i !== undefined ? Number(query.i) : setIds.indexOf(id)) : -1;
  const step = await db.getSetting('speedStep', 5);
  const exitHref = `#/song/${id}${set ? `?set=${set.id}&i=${setIdx}` : ''}`;

  root.innerHTML = `
    <div class="stage">
      <div class="songscroll" id="sc"><div class="songbody songtext" id="body"></div></div>
      <div class="stinfo">${esc(song.title || '')}${set ? ` · ${setIdx + 1} of ${setIds.length}` : ''}${song.capo ? ` · Capo ${song.capo}` : ''}</div>
      <a class="stx" href="${esc(exitHref)}" aria-label="Exit stage mode">${icon.x}</a>
      <div class="bighud" id="hud"></div>
    </div>`;
  const sc = root.querySelector('#sc'), body = root.querySelector('#body'), hud = root.querySelector('#hud');
  const fontPx = () => BASE_PX * (song.zoom || 1);
  body.innerHTML = songHTML(song, { tappable: false });
  body.style.setProperty('--fs', fontPx() + 'px');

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
    const zone = y < h * 0.22 ? 'faster' : y > h * 0.78 ? 'slower' : 'play';
    if (zone === 'play') { scroller.toggle(); showHud(scroller.playing ? icon.play.replace('width="18" height="18"', 'width="28" height="28"') : icon.pause.replace('width="18" height="18"', 'width="28" height="28"'), scroller.playing ? 'Playing' : 'Paused', `${song.speed || 100}%`); return; }
    song.speed = clampSpeed((song.speed || 100) + (zone === 'faster' ? step : -step));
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
  const stageEl = root.querySelector('.stage');
  const unswipe = set ? pageSwipe(sc, stageEl, {
    canGo: dir => setIdx + dir >= 0 && setIdx + dir < setIds.length,
    onCommit: dir => { const ni = setIdx + dir; sessionStorage.setItem('bp-slide', String(dir)); go(`#/stage/${setIds[ni]}?set=${set.id}&i=${ni}`, { replace: true }); }
  }) : () => {};
  if (set) slideIn(stageEl);
  const unwake = keepAwake();

  return () => { scroller.destroy(); unpinch(); unswipe(); unwake(); sc.removeEventListener('pointerdown', onDown); sc.removeEventListener('pointerup', onUp); };
}
