// The song view: words and chords, transpose and capo, auto-scroll, chord shapes,
// set-list swipes, and on iPad landscape a sidebar with songs or the current set.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon, toast, isLandscapeTablet } from '../ui.js';
import { suggestKeys, chordsIn, parseKey, keyName, isStandardTuning, tuningLabel } from '../theory.js';
import { songHTML, TAGS, rememberScroll, takeScroll, scrollFraction, setStripMode, setStripHidden, stripHidden, stripDz } from './common.js';
import { AutoScroller, pageSwipe, clampSpeed } from './playback.js';
import { buildShare, shareName, sendFile } from '../backup.js';
import { pref, setPref } from '../prefs.js';
import { songPitch, pitchChips } from '../pitch.js';
import { openTuning, openKeyPicker } from './song/sheets.js';
import { openChord } from './song/chordsheet.js';
import { openSubs } from './song/subsheet.js';
import { songGestures } from './song/gestures.js';
import { drawSidebar as sideDraw } from './song/sidebar.js';

const BASE_PX = 17;

export async function render(root, [id], query) {
  let song = await db.get('songs', id);
  if (!song) { root.innerHTML = `<div class="view"><div class="navbar"><a class="nb" href="#/songs">${icon.back}<span>Songs</span></a></div><div class="empty"><h2>Song not found</h2>It may have been deleted.</div></div>`; return; }
  const set = query.set ? await db.get('setlists', query.set) : null;
  const setIds = set ? (set.songIds || []) : [];
  let setIdx = set ? (query.i !== undefined ? Number(query.i) : setIds.indexOf(id)) : -1;
  if (set && setIds[setIdx] !== id) setIdx = setIds.indexOf(id);
  const step = pref('speedStep');
  let sidebarOpen = pref('sidebar');
  let sidebarMode = set ? 'set' : 'songs';
  let detailsOpen = false;
  let cleanups = [];
  let scroller = null;
  const mq = window.matchMedia('(min-width: 1000px) and (orientation: landscape)');

  const save = async patch => { Object.assign(song, patch); song = (await db.saveSettings(song.id, patch)) || song; };
  const saveContent = async patch => { Object.assign(song, patch); song = await db.saveSong({ ...song }); };

  async function build() {
    cleanups.forEach(f => f()); cleanups = [];
    if (scroller) { scroller.destroy(); scroller = null; }
    const landscape = isLandscapeTablet();
    const withSidebar = landscape && sidebarOpen;
    const backHref = set ? `#/set/${set.id}` : '#/songs';
    const backLabel = set ? (set.name || 'Set') : 'Songs';
    root.innerHTML = `
      <div class="songview">
        ${withSidebar ? `<aside class="sidebar" id="sidebar"></aside>` : ''}
        <main class="songmain"><div class="slider" id="slider">
          <div class="songscroll" id="sc"><div id="pad"></div><div class="songbody songtext" id="body"></div></div>
          <header class="songhead" id="head"></header>
          <div class="topstrip"></div>
          <div class="playbar trio" id="bar"></div>
          <div class="hud" id="hud"></div>
        </div></main>
      </div>`;
    const sc = root.querySelector('#sc'), head = root.querySelector('#head'), body = root.querySelector('#body');
    const pad = root.querySelector('#pad'), bar = root.querySelector('#bar'), hud = root.querySelector('#hud');

    const fontPx = () => BASE_PX * (song.zoom || 1);
    const applyZoom = () => { body.style.setProperty('--fs', fontPx().toFixed(1) + 'px'); body.style.setProperty('--dz', stripDz(song)); };
    const drawBody = () => { body.innerHTML = songHTML(song); applyZoom(); };

    function headHTML(s = song, peek = false, peekIdx = setIdx) {
      const details = detailsOpen && !peek;
      const t = s.transpose || 0, pitch = songPitch(s);
      const chips = pitchChips(s);
      if (!isStandardTuning(s.tuning)) chips.push('Tuning: ' + tuningLabel(s.tuning));
      const sugg = !s.key ? suggestKeys(chordsIn(s.body)) : [];
      return `
        <div class="navbar">
          ${landscape ? `<button class="nb" id="sbtoggle" aria-label="${withSidebar ? 'Hide song list' : 'Show song list'}">${icon.sidebar}</button>` : `<a class="nb" href="${esc(backHref)}">${icon.back}<span style="max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(backLabel)}</span></a>`}
          <span class="spacer"></span>
          ${landscape ? `<span class="lbl" style="font-size:15px;color:var(--secondary);margin-right:6px">Transpose <b style="color:var(--label)">${t > 0 ? '+' + t : t}</b></span><span class="stepper" style="margin-right:6px"><button data-act="tdown" aria-label="Transpose down">−</button><i></i><button data-act="tup" aria-label="Transpose up">+</button></span>` : ''}
          ${set ? `<span class="setpos" style="margin-right:4px">${(peek ? peekIdx : setIdx) + 1} of ${setIds.length}</span>` : ''}
          <a class="nb" href="#/stage/${esc(s.id)}${set ? `?set=${esc(set.id)}&i=${peek ? peekIdx : setIdx}` : ''}" aria-label="Stage mode">${icon.stage}</a>
          <button class="nb" data-act="share" aria-label="Share this song">${icon.share}</button>
          <button class="nb heart${s.favorite ? ' on' : ''}" data-act="fav" aria-pressed="${!!s.favorite}" aria-label="${s.favorite ? 'Remove from favorites' : 'Add to favorites'}">${icon.heart}</button>
          <a class="nb" href="#/edit/${esc(s.id)}">Edit</a>
        </div>
        <div class="info">
          <h1>${esc(s.title || 'Untitled')}</h1>
          ${s.artist ? `<div class="artist">${esc(s.artist)}</div>` : ''}
          <div class="chiprow">${chips.map(c => `<button class="pillinfo" data-act="details" aria-label="${esc(c)}, show details">${esc(c)}</button>`).join('')}
            <button class="chip small${details ? ' on' : ''}" data-act="details" aria-expanded="${details}">Details ${details ? '▴' : '▾'}</button>
            ${landscape ? '' : `<span class="tgroup">${t ? `<button class="tval" data-act="treset" aria-label="Transposed ${t > 0 ? '+' + t : t}. Tap to reset">Tr <b>${t > 0 ? '+' + t : t}</b></button>` : `<b class="tval" aria-label="Not transposed">0</b>`}<span class="stepper"><button data-act="tdown" aria-label="Transpose down">−</button><i></i><button data-act="tup" aria-label="Transpose up">+</button></span></span>`}</div>
          ${details ? `<div class="details">
            <div class="drow"><span class="k">Key (as written)</span>${s.key ? `<input id="keyin" value="${esc(s.key)}" aria-label="Key" autocomplete="off">` : (sugg.length ? sugg.map(k => `<button class="chip small tint" data-key="${esc(k)}">${esc(k)}</button>`).join('') + `<input id="keyin" placeholder="Set" aria-label="Key" style="width:56px">` : `<input id="keyin" placeholder="Not set" aria-label="Key">`)}</div>
            <div class="drow"><span class="k">Sounds like</span>${pitch.sound ? `<button data-act="keypick" aria-label="Sounds like ${esc(pitch.sound)}. Pick a key to play in" style="color:var(--tint);font-size:15px">${esc(pitch.sound)} ›</button>` : `<span style="color:var(--secondary);font-size:15px">Set the key first</span>`}</div>
            <div class="drow"><span class="k">Tuning</span><button data-act="tuning" style="color:var(--tint);font-size:15px">${esc(tuningLabel(s.tuning))} ›</button></div>
            <div class="drow" style="flex-wrap:wrap;padding:8px 0;gap:6px"><span class="k" style="flex-basis:100%">Tags</span>${TAGS.map(tg => `<button class="chip small${(s.tags || []).includes(tg) ? ' on' : ''}" data-tagt="${tg}">${tg}</button>`).join('')}</div>
          </div>` : ''}
        </div>
        <div class="hr"></div>`;
    }

    let off = 0, lastY = 0;
    const scrollAway = !landscape;
    function drawHead() {
      head.innerHTML = headHTML();
      requestAnimationFrame(() => { pad.style.height = (head.offsetHeight + 16) + 'px'; });
    }
    function onScroll() {
      const y = sc.scrollTop, d = y - lastY; lastY = y;
      if (sc.dataset.restoring) { delete sc.dataset.restoring; return; } // back from Edit: leave the header showing
      if (!scrollAway) return;
      const H = head.offsetHeight;
      let o = Math.max(-H, Math.min(0, off - d));
      if (y <= 0) o = 0;
      if (y < H) o = Math.max(o, -y);
      if (o !== off) { off = o; head.style.transform = `translateY(${off}px)`; }
    }
    sc.addEventListener('scroll', onScroll, { passive: true });

    function barHTML(s = song, idx = setIdx, playing = false) {
      return `
        <button class="spd" data-act="slower" aria-label="Slower"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 11h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>
        <button class="play" data-act="play" aria-label="${playing ? 'Pause auto-scroll' : 'Start auto-scroll'}, speed ${s.speed || 100}%">${playing ? icon.pause : icon.play}</button>
        <button class="spd" data-act="faster" aria-label="Faster"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 11h14M11 4v14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>`;
    }
    function drawBar() { bar.innerHTML = barHTML(song, setIdx, !!(scroller && scroller.playing)); }

    let hudT;
    const showHud = text => { hud.textContent = text; hud.classList.add('show'); clearTimeout(hudT); hudT = setTimeout(() => hud.classList.remove('show'), 900); };

    drawHead(); drawBody(); drawBar();

    scroller = new AutoScroller(sc, { getSpeed: () => song.speed || 100, getFontPx: fontPx, onChange: drawBar, onEnd: drawBar, content: body });

    let speedT;
    const setSpeed = v => { song.speed = clampSpeed(v); drawBar(); clearTimeout(speedT); speedT = setTimeout(() => save({ speed: song.speed }), 400); };

    // What the sheets and gestures (views/song/) need from this view. song is a getter: it's
    // replaced on every save.
    const ctx = { get song() { return song; }, save, saveContent, drawHead, drawBody, body };
    const gestures = songGestures(sc, ctx, { showHud, applyZoom, onLongPress: (name, n, all) => openSubs(ctx, name, n, all) });
    cleanups.push(gestures.destroy);

    root.addEventListener('click', onClick);
    cleanups.push(() => root.removeEventListener('click', onClick));
    async function onClick(e) {
      if (gestures.blocked()) return; // a long-press or pinch just ended: its fingers aren't a tap
      if (e.target.closest('a.nb[href^="#/edit/"]')) { const sc2 = root.querySelector('#sc'); if (sc2) rememberScroll(song.id, scrollFraction(sc2)); return; }
      const sm = e.target.closest('[data-stripmode]');
      if (sm) { setStripMode(sm.dataset.stripmode); drawBody(); return; }
      if (e.target.closest('[data-striptoggle]')) { setStripHidden(!stripHidden()); drawBody(); return; }
      const ch = e.target.closest('.ch[data-chord]');
      if (ch) { openChord(ctx, ch.dataset.chord, Number(ch.dataset.n) || 0, !!ch.dataset.all); return; }
      const kb = e.target.closest('[data-key]');
      if (kb) { await saveContent({ key: kb.dataset.key }); drawHead(); return; }
      const tg = e.target.closest('[data-tagt]');
      if (tg) { const tags = new Set(song.tags || []); tags.has(tg.dataset.tagt) ? tags.delete(tg.dataset.tagt) : tags.add(tg.dataset.tagt); await saveContent({ tags: TAGS.filter(x => tags.has(x)) }); drawHead(); return; }
      const sb = e.target.closest('[data-song]');
      if (sb) { go(sb.dataset.song); return; }
      const mode = e.target.closest('[data-sbmode]');
      if (mode) { sidebarMode = mode.dataset.sbmode; drawSidebar(); return; }
      if (e.target.closest('#sbtoggle')) { sidebarOpen = !sidebarOpen; setPref('sidebar', sidebarOpen); build(); return; }
      const a = e.target.closest('[data-act]'); if (!a) return;
      const t = song.transpose || 0, capo = song.capo || 0;
      switch (a.dataset.act) {
        case 'tup': await save({ transpose: t + 1 }); drawHead(); drawBody(); break;
        case 'tdown': await save({ transpose: t - 1 }); drawHead(); drawBody(); break;
        case 'treset': await save({ transpose: 0 }); drawHead(); drawBody(); break;
        case 'cup': if (capo < 11) { await save({ capo: capo + 1 }); drawHead(); } break;
        case 'cdown': if (capo > 0) { await save({ capo: capo - 1 }); drawHead(); } break;
        case 'fav': await save({ favorite: !song.favorite }); drawHead(); if (withSidebar) drawSidebar(); break;
        case 'share':
          try { if (await sendFile(buildShare({ songs: [song] }), shareName(song.title), song.title || 'Song')) toast('Song shared'); }
          catch (err) { toast('Sharing didn’t finish. Try again.'); }
          break;
        case 'details': detailsOpen = !detailsOpen; drawHead(); break;
        case 'capoon': detailsOpen = true; await save({ capo: 1 }); drawHead(); break;
        case 'tuning': openTuning(ctx); break;
        case 'keypick': openKeyPicker(ctx); break;
        case 'play': scroller.toggle(); showHud(`${scroller.playing ? 'Playing' : 'Paused'} · ${song.speed || 100}%`); break;
        case 'slower': setSpeed((song.speed || 100) - step); showHud(`Slower · ${song.speed}%`); break;
        case 'faster': setSpeed((song.speed || 100) + step); showHud(`Faster · ${song.speed}%`); break;
      }
    }
    root.addEventListener('change', onChange);
    cleanups.push(() => root.removeEventListener('change', onChange));
    async function onChange(e) {
      if (e.target.id === 'keyin') {
        const v = e.target.value.trim();
        if (!v) { await saveContent({ key: '' }); drawHead(); return; }
        const k = parseKey(v);
        if (!k) { toast('Use a key like G, Em or Bb'); e.target.value = song.key || ''; return; }
        await saveContent({ key: keyName(k) }); drawHead();
      }
    }

    // Set lists: the neighbouring songs are drawn just off-screen, so a swipe reveals them.
    if (set) {
      const slider = root.querySelector('#slider');
      const peek = async (dir) => {
        const ni = setIdx + dir; if (ni < 0 || ni >= setIds.length) return;
        const s2 = await db.get('songs', setIds[ni]); if (!s2) return;
        const el = document.createElement('div');
        el.className = 'peek'; el.setAttribute('aria-hidden', 'true');
        el.style.left = (dir * 100) + '%';
        el.innerHTML = `<div class="songscroll"><div class="pk-pad"></div><div class="songbody songtext" style="--fs:${(BASE_PX * (s2.zoom || 1)).toFixed(1)}px;--dz:${stripDz(s2)}">${songHTML(s2)}</div></div>
          <header class="songhead">${headHTML(s2, true, ni)}</header><div class="topstrip"></div><div class="playbar trio">${barHTML(s2, ni)}</div>`;
        slider.append(el);
        requestAnimationFrame(() => { el.querySelector('.pk-pad').style.height = (el.querySelector('.songhead').offsetHeight + 16) + 'px'; });
      };
      peek(1); peek(-1);
      cleanups.push(pageSwipe(sc, slider, {
        canGo: dir => setIdx + dir >= 0 && setIdx + dir < setIds.length,
        onCommit: dir => { const ni = setIdx + dir; go(`#/song/${setIds[ni]}?set=${set.id}&i=${ni}`, { replace: true }); }
      }));
    }

    const drawSidebar = () => sideDraw(root.querySelector('#sidebar'), { song, set, setIds, setIdx, mode: sidebarMode });
    if (withSidebar) drawSidebar();

    // Only stage mode keeps the screen awake; here the phone follows its normal Auto-Lock setting.
    const onMq = () => build();
    mq.addEventListener ? mq.addEventListener('change', onMq) : mq.addListener(onMq);
    cleanups.push(() => (mq.removeEventListener ? mq.removeEventListener('change', onMq) : mq.removeListener(onMq)));
    const onResize = () => { pad.style.height = (head.offsetHeight + 16) + 'px'; };
    window.addEventListener('resize', onResize);
    cleanups.push(() => window.removeEventListener('resize', onResize));
  }

  await build();
  // Returning from Edit (either Cancel or Done): pick back up where editing left off, instead
  // of snapping to the top. A visit from anywhere else (Songs, a set list) has nothing stored,
  // so it starts at the top as it always has.
  requestAnimationFrame(() => {
    const frac = takeScroll(song.id);
    if (frac == null) return;
    const sc2 = root.querySelector('#sc');
    if (!sc2) return;
    // You left from the header's Edit button, so the header was showing: keep it showing on the way
    // back (otherwise the jump down reads as a scroll down and slides it away).
    const y = frac * Math.max(0, sc2.scrollHeight - sc2.clientHeight);
    if (Math.abs(y - sc2.scrollTop) >= 1) { sc2.dataset.restoring = '1'; sc2.scrollTop = y; }
  });
  return () => { cleanups.forEach(f => f()); if (scroller) scroller.destroy(); };
}
