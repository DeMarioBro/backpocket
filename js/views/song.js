// The song view: words and chords, transpose and capo, auto-scroll, chord shapes,
// set-list swipes, and on iPad landscape a sidebar with songs or the current set.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon, sheet, toast, isLandscapeTablet } from '../ui.js';
import { transposeKey, suggestKeys, chordsIn, parseKey, keyName, isStandardTuning, tuningLabel, parseTuning, tuningString, TUNING_PRESETS, stringName, shiftNote } from '../theory.js';
import { voicingsFor, diagramSVG } from '../voicings.js';
import { songHTML, songMeta, byTitle, TAGS } from './common.js';
import { AutoScroller, pinchZoom, pageSwipe, slideIn, clampSpeed } from './playback.js';

const BASE_PX = 17;

export async function render(root, [id], query) {
  let song = await db.get('songs', id);
  if (!song) { root.innerHTML = `<div class="view"><div class="navbar"><a class="nb" href="#/songs">${icon.back}<span>Songs</span></a></div><div class="empty"><h2>Song not found</h2>It may have been deleted.</div></div>`; return; }
  const set = query.set ? await db.get('setlists', query.set) : null;
  const setIds = set ? (set.songIds || []) : [];
  let setIdx = set ? (query.i !== undefined ? Number(query.i) : setIds.indexOf(id)) : -1;
  if (set && setIds[setIdx] !== id) setIdx = setIds.indexOf(id);
  const step = await db.getSetting('speedStep', 5);
  let sidebarOpen = await db.getSetting('sidebar', true);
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
          <div class="songscroll" id="sc"><div id="pad"></div><div class="songbody songtext${landscape && !withSidebar ? ' cols2' : ''}" id="body"></div></div>
          <header class="songhead" id="head"></header>
          <div class="topstrip"></div>
          <div class="playbar mini" id="bar"></div>
          <div class="hud" id="hud"></div>
        </div></main>
      </div>`;
    const sc = root.querySelector('#sc'), head = root.querySelector('#head'), body = root.querySelector('#body');
    const pad = root.querySelector('#pad'), bar = root.querySelector('#bar'), hud = root.querySelector('#hud');

    const fontPx = () => BASE_PX * (song.zoom || 1);
    const applyZoom = () => { body.style.setProperty('--fs', fontPx().toFixed(1) + 'px'); };
    const drawBody = () => { body.innerHTML = songHTML(song); applyZoom(); };

    function headHTML(s = song, peek = false, peekIdx = setIdx) {
      const details = detailsOpen && !peek;
      const t = s.transpose || 0, capo = s.capo || 0;
      const shapeKey = s.key ? transposeKey(s.key, t) : '';
      const sound = s.key ? transposeKey(s.key, t + capo) : '';
      const chips = [];
      if (capo) chips.push(`Capo ${capo}${shapeKey ? ` · ${shapeKey} shapes` : ''}`);
      if (capo && sound) chips.push(`Sounds like ${sound}`);
      if (!capo && shapeKey) chips.push(`Key of ${shapeKey}`);
      if (!isStandardTuning(s.tuning)) chips.push('Tuning: ' + tuningLabel(s.tuning));
      const sugg = !s.key ? suggestKeys(chordsIn(s.body)) : [];
      return `
        <div class="navbar">
          ${landscape ? `<button class="nb" id="sbtoggle" aria-label="${withSidebar ? 'Hide song list' : 'Show song list'}">${icon.sidebar}</button>` : `<a class="nb" href="${esc(backHref)}">${icon.back}<span style="max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(backLabel)}</span></a>`}
          <span class="spacer"></span>
          ${landscape ? `<span class="lbl" style="font-size:15px;color:var(--secondary);margin-right:6px">Transpose <b style="color:var(--label)">${t > 0 ? '+' + t : t}</b></span><span class="stepper" style="margin-right:6px"><button data-act="tdown" aria-label="Transpose down">−</button><i></i><button data-act="tup" aria-label="Transpose up">+</button></span>` : ''}
          ${set ? `<span class="setpos" style="margin-right:4px">${(peek ? peekIdx : setIdx) + 1} of ${setIds.length}</span>` : ''}
          <a class="nb" href="#/stage/${esc(s.id)}${set ? `?set=${esc(set.id)}&i=${peek ? peekIdx : setIdx}` : ''}" aria-label="Stage mode">${icon.stage}</a>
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
        <button class="play" data-act="play" aria-label="${playing ? 'Pause auto-scroll' : 'Start auto-scroll'}, speed ${s.speed || 100}%">${playing ? icon.pause : icon.play}</button>`;
    }
    function drawBar() { bar.innerHTML = barHTML(song, setIdx, !!(scroller && scroller.playing)); }

    let hudT;
    const showHud = text => { hud.textContent = text; hud.classList.add('show'); clearTimeout(hudT); hudT = setTimeout(() => hud.classList.remove('show'), 900); };

    drawHead(); drawBody(); drawBar();

    scroller = new AutoScroller(sc, { getSpeed: () => song.speed || 100, getFontPx: fontPx, onChange: drawBar, onEnd: drawBar, content: body });

    let speedT;
    const setSpeed = v => { song.speed = clampSpeed(v); drawBar(); clearTimeout(speedT); speedT = setTimeout(() => save({ speed: song.speed }), 400); };

    root.addEventListener('click', onClick);
    cleanups.push(() => root.removeEventListener('click', onClick));
    async function onClick(e) {
      if (Date.now() - swallow < 600) { swallow = 0; return; }
      const ch = e.target.closest('.ch[data-chord]');
      if (ch) { openChord(ch.dataset.chord); return; }
      const kb = e.target.closest('[data-key]');
      if (kb) { await saveContent({ key: kb.dataset.key }); drawHead(); return; }
      const tg = e.target.closest('[data-tagt]');
      if (tg) { const tags = new Set(song.tags || []); tags.has(tg.dataset.tagt) ? tags.delete(tg.dataset.tagt) : tags.add(tg.dataset.tagt); await saveContent({ tags: TAGS.filter(x => tags.has(x)) }); drawHead(); return; }
      const sb = e.target.closest('[data-song]');
      if (sb) { go(sb.dataset.song); return; }
      const mode = e.target.closest('[data-sbmode]');
      if (mode) { sidebarMode = mode.dataset.sbmode; drawSidebar(); return; }
      if (e.target.closest('#sbtoggle')) { sidebarOpen = !sidebarOpen; db.setSetting('sidebar', sidebarOpen); build(); return; }
      const a = e.target.closest('[data-act]'); if (!a) return;
      const t = song.transpose || 0, capo = song.capo || 0;
      switch (a.dataset.act) {
        case 'tup': await save({ transpose: t + 1 }); drawHead(); drawBody(); break;
        case 'tdown': await save({ transpose: t - 1 }); drawHead(); drawBody(); break;
        case 'treset': await save({ transpose: 0 }); drawHead(); drawBody(); break;
        case 'cup': if (capo < 11) { await save({ capo: capo + 1 }); drawHead(); } break;
        case 'cdown': if (capo > 0) { await save({ capo: capo - 1 }); drawHead(); } break;
        case 'fav': await save({ favorite: !song.favorite }); drawHead(); if (withSidebar) drawSidebar(); break;
        case 'details': detailsOpen = !detailsOpen; drawHead(); break;
        case 'capoon': detailsOpen = true; await save({ capo: 1 }); drawHead(); break;
        case 'tuning': openTuning(); break;
        case 'play': scroller.toggle(); showHud(`${scroller.playing ? 'Playing' : 'Paused'} · ${song.speed || 100}%`); break;
        case 'slower': setSpeed((song.speed || 100) - step); break;
        case 'faster': setSpeed((song.speed || 100) + step); break;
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

    cleanups.push(pinchZoom(sc, {
      get: () => song.zoom || 1,
      set: z => { song.zoom = z; applyZoom(); showHud(`Text size ${Math.round(z * 100)}%`); },
      onEnd: z => save({ zoom: z })
    }));
    // Tap the right edge of the lyrics: top third faster, middle third play/pause, bottom third slower.
    // Lyrics rarely reach that edge, and inside it the tap always means speed, even on a chord.
    let tap = null, swallow = 0;
    const inStrip = x => { const r = sc.getBoundingClientRect(); return x > r.right - Math.max(64, r.width * 0.2); };
    const onDown = e => { tap = { x: e.clientX, y: e.clientY, t: Date.now() }; };
    const onUp = e => {
      if (!tap) return;
      const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y), quick = Date.now() - tap.t < 350; tap = null;
      if (moved > 10 || !quick || !inStrip(e.clientX) || e.target.closest('button, a, input')) return;
      swallow = Date.now();
      const top = Math.max(sc.getBoundingClientRect().top, head.getBoundingClientRect().bottom);
      const bottom = bar.getBoundingClientRect().top || window.innerHeight;
      const third = (bottom - top) / 3;
      // Any tap here starts a paused song. Top: faster. Bottom: slower. Middle: same speed (pauses if playing).
      const was = scroller.playing;
      if (e.clientY < top + third) { setSpeed((song.speed || 100) + step); if (!was) scroller.toggle(); showHud(`Faster · ${song.speed}%`); }
      else if (e.clientY > bottom - third) { setSpeed((song.speed || 100) - step); if (!was) scroller.toggle(); showHud(`Slower · ${song.speed}%`); }
      else { scroller.toggle(); showHud(`${scroller.playing ? 'Playing' : 'Paused'} · ${song.speed || 100}%`); }
    };
    sc.addEventListener('pointerdown', onDown); sc.addEventListener('pointerup', onUp);
    cleanups.push(() => { sc.removeEventListener('pointerdown', onDown); sc.removeEventListener('pointerup', onUp); });

    // Set lists: the neighbouring songs are drawn just off-screen, so a swipe reveals them.
    if (set) {
      const slider = root.querySelector('#slider');
      const peek = async (dir) => {
        const ni = setIdx + dir; if (ni < 0 || ni >= setIds.length) return;
        const s2 = await db.get('songs', setIds[ni]); if (!s2) return;
        const el = document.createElement('div');
        el.className = 'peek'; el.setAttribute('aria-hidden', 'true');
        el.style.left = (dir * 100) + '%';
        el.innerHTML = `<div class="songscroll"><div class="pk-pad"></div><div class="songbody songtext${landscape && !withSidebar ? ' cols2' : ''}" style="--fs:${(BASE_PX * (s2.zoom || 1)).toFixed(1)}px">${songHTML(s2)}</div></div>
          <header class="songhead">${headHTML(s2, true, ni)}</header><div class="topstrip"></div><div class="playbar mini">${barHTML(s2, ni)}</div>`;
        slider.append(el);
        requestAnimationFrame(() => { el.querySelector('.pk-pad').style.height = (el.querySelector('.songhead').offsetHeight + 16) + 'px'; });
      };
      peek(1); peek(-1);
      cleanups.push(pageSwipe(sc, slider, {
        canGo: dir => setIdx + dir >= 0 && setIdx + dir < setIds.length,
        onCommit: dir => { const ni = setIdx + dir; go(`#/song/${setIds[ni]}?set=${set.id}&i=${ni}`, { replace: true }); }
      }));
    }

    // iPad landscape sidebar
    async function drawSidebar() {
      const sb = root.querySelector('#sidebar'); if (!sb) return;
      const all = (await db.getAll('songs')).sort(byTitle);
      const byId = new Map(all.map(s => [s.id, s]));
      const rows = sidebarMode === 'set' && set
        ? setIds.map((sid, i) => ({ s: byId.get(sid), i })).filter(r => r.s)
        : all.map(s => ({ s }));
      sb.innerHTML = `<div class="sbhead"><h2>Back Pocket</h2>
        ${set ? `<div class="seg" role="group"><button class="${sidebarMode === 'songs' ? 'on' : ''}" data-sbmode="songs">Songs</button><button class="${sidebarMode === 'set' ? 'on' : ''}" data-sbmode="set">${esc(set.name || 'Set')}</button></div>` : `<a class="nb" href="#/songs" style="padding:0">${icon.back}<span>All Songs</span></a>`}</div>
        <div class="scroll" style="padding-bottom:20px">${rows.map(({ s, i }) => {
          const on = s.id === song.id && (i === undefined || i === setIdx);
          const href = i !== undefined ? `#/song/${s.id}?set=${set.id}&i=${i}` : (set ? `#/song/${s.id}?set=${set.id}` : `#/song/${s.id}`);
          return `<button class="sbrow${on ? ' on' : ''}" data-song="${esc(href)}" style="width:calc(100% - 20px);text-align:left">${i !== undefined ? `<span class="n">${i + 1}</span>` : ''}<span class="grow"><span class="t" style="display:block">${esc(s.title || 'Untitled')}</span><span class="s" style="display:block">${esc(songMeta(s))}</span></span>${s.favorite && i === undefined ? `<span style="color:${on ? '#fff' : 'var(--tint)'}">${icon.heartFill}</span>` : ''}</button>`;
        }).join('')}</div>`;
      const cur = sb.querySelector('.sbrow.on'); if (cur) cur.scrollIntoView({ block: 'center' });
    }
    if (withSidebar) drawSidebar();

    // Tuning: presets or string by string.
    function openTuning() {
      let notes = parseTuning(song.tuning) || parseTuning('Standard');
      const sh = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Tuning</h3><button class="nb strong" id="tdone">Done</button></div><div class="sheet-b" id="tb"></div>`);
      const draw = () => {
        const cur = notes.join(' ');
        sh.el.querySelector('#tb').innerHTML = `
          <div class="chips" style="padding:0 0 12px;flex-wrap:wrap">${TUNING_PRESETS.map(([n, v]) => `<button class="chip small${v === cur ? ' on' : ''}" data-preset="${esc(v)}">${esc(n)}</button>`).join('')}</div>
          <div class="group" style="margin:0">${notes.map((n, i) => `<div class="field"><span class="k">${esc(stringName(5 - i))}</span><b style="flex:1;text-align:right;font-family:var(--mono)">${esc(notes[5 - i])}</b><span class="stepper"><button data-str="${5 - i}" data-d="-1" aria-label="Tune ${esc(stringName(5 - i))} down">−</button><i></i><button data-str="${5 - i}" data-d="1" aria-label="Tune ${esc(stringName(5 - i))} up">+</button></span></div>`).join('')}</div>
          <div class="group-f" style="padding-left:4px">${esc(tuningLabel(cur))} · low to high: ${esc(cur)}. Chord diagrams still show standard-tuning shapes.</div>`;
      };
      draw();
      sh.el.addEventListener('click', async e => {
        const p = e.target.closest('[data-preset]'); if (p) { notes = p.dataset.preset.split(' '); draw(); return; }
        const b = e.target.closest('[data-str]'); if (b) { const i = Number(b.dataset.str); notes[i] = shiftNote(notes[i], Number(b.dataset.d)); draw(); return; }
        if (e.target.closest('#tdone')) { sh.close(); await saveContent({ tuning: tuningString(notes) }); drawHead(); }
      });
    }

    // Chord shapes sheet
    function openChord(name) {
      const vs = voicingsFor(name);
      let i = Math.min((song.voicings || {})[name] || 0, Math.max(0, vs.length - 1));
      const cs = getComputedStyle(document.documentElement);
      const colors = { ink: cs.getPropertyValue('--label').trim(), grid: cs.getPropertyValue('--grid').trim(), dot: cs.getPropertyValue('--chord').trim(), muted: cs.getPropertyValue('--secondary').trim() };
      const s = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>${esc(name)}</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div><div class="sheet-b chordsheet" id="cs"></div>`);
      const drawSheet = () => {
        const cont = s.el.querySelector('#cs');
        if (!vs.length) { cont.innerHTML = `<div class="empty" style="padding:24px">No shape for ${esc(name)} yet.</div>`; return; }
        const saved = ((song.voicings || {})[name] || 0) === i;
        cont.innerHTML = `
          <div class="dia"><button class="round" data-v="-1" aria-label="Previous shape"${vs.length < 2 ? ' disabled' : ''}>‹</button>${diagramSVG(vs[i].frets, colors)}<button class="round" data-v="1" aria-label="Next shape"${vs.length < 2 ? ' disabled' : ''}>›</button></div>
          <div class="dots">${vs.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('')}</div>
          <div class="vlabel">${esc(vs[i].label || `Shape ${i + 1} of ${vs.length}`)}</div>
          <button class="btn block ${saved ? 'secondary' : ''}" data-save ${saved ? 'disabled' : ''}>${saved ? '✓ Saved for This Song' : 'Use This Shape for This Song'}</button>
          ${song.capo ? `<div class="vlabel" style="margin-top:10px">The shape you play with capo ${song.capo}</div>` : ''}
          ${isStandardTuning(song.tuning) ? '' : `<div class="vlabel" style="margin-top:6px">Shown in standard tuning. This song uses ${esc(tuningLabel(song.tuning))}.</div>`}`;
      };
      drawSheet();
      s.el.addEventListener('click', async e => {
        const v = e.target.closest('[data-v]');
        if (v) { i = (i + Number(v.dataset.v) + vs.length) % vs.length; drawSheet(); return; }
        if (e.target.closest('[data-save]')) { await save({ voicings: { ...(song.voicings || {}), [name]: i } }); drawSheet(); }
      });
    }

    // Only stage mode keeps the screen awake; here the phone follows its normal Auto-Lock setting.
    const onMq = () => build();
    mq.addEventListener ? mq.addEventListener('change', onMq) : mq.addListener(onMq);
    cleanups.push(() => (mq.removeEventListener ? mq.removeEventListener('change', onMq) : mq.removeListener(onMq)));
    const onResize = () => { pad.style.height = (head.offsetHeight + 16) + 'px'; };
    window.addEventListener('resize', onResize);
    cleanups.push(() => window.removeEventListener('resize', onResize));
  }

  await build();
  return () => { cleanups.forEach(f => f()); if (scroller) scroller.destroy(); };
}
