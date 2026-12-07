// The song view: words and chords, transpose and capo, auto-scroll, chord shapes,
// set-list swipes, and on iPad landscape a sidebar with songs or the current set.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon, sheet, toast, isLandscapeTablet } from '../ui.js';
import { transposeKey, suggestKeys, chordsIn, parseKey, keyName, isStandardTuning, tuningLabel, parseTuning, tuningString, TUNING_PRESETS, stringName, shiftNote } from '../theory.js';
import { voicingsFor, songVoicings, pickIndex, diagramSVG, tuningShift } from '../voicings.js';
import { songHTML, songMeta, byTitle, TAGS, rememberScroll, takeScroll, scrollFraction, setStripMode, setStripHidden, stripHidden, stripDz } from './common.js';
import { AutoScroller, pinchZoom, pageSwipe, slideIn, clampSpeed } from './playback.js';
import { strum } from '../pluck.js';
import { substitutions, swapChord } from '../subs.js';
import { buildShare, shareName, sendFile } from '../backup.js';
import { pref, setPref } from '../prefs.js';
import { songPitch, pitchChips, capoOptions, keyChoices } from '../pitch.js';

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

    root.addEventListener('click', onClick);
    cleanups.push(() => root.removeEventListener('click', onClick));
    let pinchAt = 0; // last moment two fingers were down: taps right after a pinch are ignored
    async function onClick(e) {
      if (Date.now() - longPressAt < 700) return; // the long-press already opened substitutions
      if (Date.now() - pinchAt < 700) return; // a pinch just ended: its fingers aren't a tap
      if (e.target.closest('a.nb[href^="#/edit/"]')) { const sc2 = root.querySelector('#sc'); if (sc2) rememberScroll(song.id, scrollFraction(sc2)); return; }
      const sm = e.target.closest('[data-stripmode]');
      if (sm) { setStripMode(sm.dataset.stripmode); drawBody(); return; }
      if (e.target.closest('[data-striptoggle]')) { setStripHidden(!stripHidden()); drawBody(); return; }
      const ch = e.target.closest('.ch[data-chord]');
      if (ch) { openChord(ch.dataset.chord, Number(ch.dataset.n) || 0, !!ch.dataset.all); return; }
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
        case 'tuning': openTuning(); break;
        case 'keypick': openKeyPicker(); break;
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

    // Pinch on the chord diagrams sizes the diagrams (per song, per device, shared with stage mode);
    // pinch anywhere else sizes the lyrics.
    // A new song's 'auto' size, as the number a pinch starts from (diagram width / width at 100%).
    const autoDz = () => {
      const st = body.querySelector('.stripd'), cell = st && st.querySelector('.ch.sd');
      if (!st || !cell) return 1;
      const W = st.clientWidth, unit = W >= 520 ? 54.6 : (W - 20) / 6 * 0.7375;
      return Math.round(cell.getBoundingClientRect().width / unit * 100) / 100;
    };
    const onStrip = e => !!(e.touches[0].target.closest && e.touches[0].target.closest('.stripd'));
    cleanups.push(pinchZoom(sc, {
      accept: onStrip, min: 0.6, max: 3,
      get: () => (typeof song.stripZoom === 'number' ? song.stripZoom : autoDz()),
      set: z => { pinchAt = Date.now(); lpCancel(); song.stripZoom = z; body.querySelectorAll('.stripd.auto').forEach(el => el.classList.remove('auto')); body.style.setProperty('--dz', z); showHud(`Chord diagrams ${Math.round(z * 100)}%`); },
      onEnd: z => { pinchAt = Date.now(); save({ stripZoom: z }); }
    }));
    cleanups.push(pinchZoom(sc, {
      accept: e => !onStrip(e),
      get: () => song.zoom || 1,
      set: z => { pinchAt = Date.now(); lpCancel(); song.zoom = z; applyZoom(); showHud(`Text size ${Math.round(z * 100)}%`); },
      onEnd: z => { pinchAt = Date.now(); save({ zoom: z }); }
    }));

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
          <div class="group-f" style="padding-left:4px">${esc(tuningLabel(cur))} · low to high: ${esc(cur)}. ${tuningShift(cur) !== null ? `Chord diagrams show the shapes as written; everything sounds ${tuningShift(cur) < 0 ? 'lower' : 'higher'}.` : 'Chord diagrams follow this tuning.'}</div>`;
      };
      draw();
      sh.el.addEventListener('click', async e => {
        const p = e.target.closest('[data-preset]'); if (p) { notes = p.dataset.preset.split(' '); draw(); return; }
        const b = e.target.closest('[data-str]'); if (b) { const i = Number(b.dataset.str); notes[i] = shiftNote(notes[i], Number(b.dataset.d)); draw(); return; }
        if (e.target.closest('#tdone')) { sh.close(); await saveContent({ tuning: tuningString(notes) }); drawHead(); }
      });
    }

    // Sounds like: pick the key you want to hear (to suit your voice, or the band), then one of the
    // ways to get there. Choosing one sets capo and transpose together; the key as written stays.
    function openKeyPicker() {
      let want = songPitch(song).sound;
      if (!want) return;
      const sh = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Sounds like</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div><div class="sheet-b" id="kb"></div>`);
      const draw = () => {
        const opts = capoOptions(song, want);
        sh.el.querySelector('#kb').innerHTML = `
          <div class="chips keychips" style="padding:0 0 12px;flex-wrap:wrap" role="group" aria-label="Key to hear">${keyChoices(song).map(k => `<button class="chip small${k === want ? ' on' : ''}" data-want="${esc(k)}">${esc(k)}</button>`).join('')}</div>
          <div class="group" style="margin:0">${opts.map((o, i) => `<button class="field" data-opt="${i}" style="width:100%;text-align:left"><span style="flex:1">${o.capo ? `Capo ${o.capo}` : 'No capo'} · <b>${esc(o.shapes)}</b> shapes</span>${o.current ? '<span style="color:var(--secondary)">Now</span>' : ''}</button>`).join('')}</div>
          <div class="group-f" style="padding-left:4px">Easiest shapes first. Choosing one sets the capo and transpose; the key as written stays ${esc(song.key)}.${songPitch(song).shift ? ` Includes the ${esc(tuningLabel(song.tuning).toLowerCase())} tuning.` : ''}</div>`;
        sh.el._opts = opts;
      };
      draw();
      sh.el.addEventListener('click', async e => {
        const w = e.target.closest('[data-want]'); if (w) { want = w.dataset.want; draw(); return; }
        const b = e.target.closest('[data-opt]'); if (!b) return;
        const o = sh.el._opts[Number(b.dataset.opt)];
        sh.close();
        await save({ capo: o.capo, transpose: o.transpose }); drawHead(); drawBody();
        toast(`${o.capo ? `Capo ${o.capo}` : 'No capo'} · ${o.shapes} shapes · sounds like ${want}`);
      });
    }

    // Chord shapes sheet. A shape can be picked for one spot (the nth time this chord
    // appears) or for every time it appears in the song. Picks are saved by fret
    // pattern, so they survive changes to the order of shapes in voicings.json.
    // From the chord strip (all = true) a pick always covers the whole song. Spots that have
    // their own shape are never replaced without asking.
    function openChord(name, n = 0, all = false) {
      const vs = songVoicings(song, name);
      const fk = v => v.frets.join(',');
      const slot = name + '|' + n, prefix = name + '|';
      const find = v => pickIndex(vs, v);
      const everyIdx = () => Math.max(0, find((song.voicings || {})[name]));
      const hereIdx = () => { if (all) return everyIdx(); const k = find((song.voicingAt || {})[slot]); return k >= 0 ? k : everyIdx(); };
      const overrides = () => Object.keys(song.voicingAt || {}).filter(k => k.startsWith(prefix));
      // Section-wide picks: the spot's section type ("Verse 1" -> Verse), and every spot of this
      // chord in a section of that type (all the verses, say), so a shape can cover just those.
      const secType = el => { const nm = el && el.closest('.sec')?.querySelector('.sec-name'); let t = nm ? nm.textContent.trim() : ''; for (let k = 0; k < 3; k++) t = t.replace(/\s*(\(.*\)|x\s*\d+|\d+\s*x|\d+|[:\-–])\s*$/i, '').trim(); return t; };
      const spotEl = all ? null : body.querySelector(`.ch[data-chord="${CSS.escape(name)}"][data-n="${n}"]:not([data-all])`);
      const sType = secType(spotEl);
      const typeSlots = () => sType ? [...body.querySelectorAll('.ch[data-chord]:not([data-all])')].filter(b => b.dataset.chord === name && secType(b).toLowerCase() === sType.toLowerCase()).map(b => name + '|' + b.dataset.n) : [];
      const typeSecs = () => new Set([...body.querySelectorAll('.sec')].filter(sec => secType(sec.querySelector('.sec-name')).toLowerCase() === sType.toLowerCase() && [...sec.querySelectorAll('.ch[data-chord]')].some(b => b.dataset.chord === name))).size;
      const differ = () => overrides().filter(k => find(song.voicingAt[k]) !== i);
      let ask = false, i = Math.min(hereIdx(), Math.max(0, vs.length - 1));
      const cs = getComputedStyle(document.documentElement);
      const colors = { ink: cs.getPropertyValue('--label').trim(), grid: cs.getPropertyValue('--grid').trim(), dot: cs.getPropertyValue('--chord').trim(), muted: cs.getPropertyValue('--secondary').trim() };
      const s = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>${esc(name)}</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div><div class="sheet-b chordsheet" id="cs"></div>`);
      const drawSheet = () => {
        const cont = s.el.querySelector('#cs');
        if (!vs.length) { cont.innerHTML = `<div class="empty" style="padding:24px">No shape for ${esc(name)} yet.</div>`; return; }
        const here = hereIdx() === i;
        const d = differ().length, every = everyIdx() === i && !d;
        const spots = d === 1 ? '1 spot' : `${d} spots`;
        const everyBtns = ask
          ? `<div class="warnbox">${spots} in this song ${d === 1 ? 'has' : 'have'} ${d === 1 ? 'its' : 'their'} own ${esc(name)} shape.</div>
             <button class="btn block" data-keep>Keep ${d === 1 ? 'That Spot' : 'Those Spots'}</button>
             <button class="btn block secondary" data-replace style="margin-top:8px">Replace All ${esc(name)}</button>`
          : `<button class="btn block secondary" data-every style="margin-top:8px" ${every ? 'disabled' : ''}>${every ? `✓ Every ${esc(name)} Uses This` : (everyIdx() === i && d ? `Every ${esc(name)} but ${spots} Uses This` : `Use for Every ${esc(name)} in This Song`)}</button>`;
        cont.innerHTML = `
          <div class="dia"><button class="round" data-v="-1" aria-label="Previous shape"${vs.length < 2 ? ' disabled' : ''}>‹</button>${diagramSVG(vs[i].frets, colors)}<button class="round" data-v="1" aria-label="Next shape"${vs.length < 2 ? ' disabled' : ''}>›</button></div>
          <div class="dots">${vs.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('')}</div>
          <div class="vlabel">${esc(vs[i].label || `Shape ${i + 1} of ${vs.length}`)}</div>
          <button class="hear" data-hear aria-label="Hear this shape">${icon.play}<span>Hear it</span></button>
          ${all ? '' : `<button class="btn block ${here ? 'secondary' : ''}" data-here ${here ? 'disabled' : ''}>${here ? '✓ Used Here' : 'Use Here'}</button>`}
          ${!all && sType && typeSecs() > 1 ? (() => { const done = typeSlots().every(k => { const v = (song.voicingAt || {})[k], idx = v != null ? find(v) : -1; return (idx >= 0 ? idx : everyIdx()) === i; }); return `<button class="btn block secondary" data-type style="margin-top:8px" ${done ? 'disabled' : ''}>${done ? `✓ Every ${esc(sType)} Uses This` : `Use in Every ${esc(sType)}`}</button>`; })() : ''}
          ${everyBtns}
          ${song.capo ? `<div class="vlabel" style="margin-top:10px">The shape you play with capo ${song.capo}</div>` : ''}
          ${isStandardTuning(song.tuning) ? '' : (vs[i].tuned ? `<div class="vlabel" style="margin-top:6px">Shape for this song's tuning (${esc(tuningLabel(song.tuning))}).</div>` : (tuningShift(song.tuning) !== null ? `<div class="vlabel" style="margin-top:6px">Shape as written. In ${esc(tuningLabel(song.tuning))} it sounds ${Math.abs(tuningShift(song.tuning)) === 1 ? 'a half step' : Math.abs(tuningShift(song.tuning)) === 2 ? 'a whole step' : Math.abs(tuningShift(song.tuning)) + ' half steps'} ${tuningShift(song.tuning) < 0 ? 'lower' : 'higher'}.</div>` : `<div class="vlabel" style="margin-top:6px">Shown in standard tuning. This song uses ${esc(tuningLabel(song.tuning))}.</div>`))}`;
      };
      drawSheet();
      s.el.addEventListener('click', async e => {
        const v = e.target.closest('[data-v]');
        if (v) { i = (i + Number(v.dataset.v) + vs.length) % vs.length; ask = false; drawSheet(); return; }
        if (e.target.closest('[data-hear]')) { hear(vs[i].frets); return; }
        if (e.target.closest('[data-here]')) {
          const at = { ...(song.voicingAt || {}) };
          if (i === everyIdx()) delete at[slot]; else at[slot] = fk(vs[i]);
          await save({ voicingAt: at }); drawBody(); drawSheet(); return;
        }
        if (e.target.closest('[data-type]')) {
          const at = { ...(song.voicingAt || {}) };
          for (const k of typeSlots()) { if (i === everyIdx()) delete at[k]; else at[k] = fk(vs[i]); }
          await save({ voicingAt: at }); drawBody(); drawSheet(); toast(`Every ${sType} uses this ${name}`); return;
        }
        const keep = e.target.closest('[data-keep]'), replace = e.target.closest('[data-replace]');
        if (e.target.closest('[data-every]') && differ().length) { ask = true; drawSheet(); return; }
        if (e.target.closest('[data-every]') || keep || replace) {
          const at = { ...(song.voicingAt || {}) };
          const others = new Set(keep ? differ() : []);
          for (const k of overrides()) if (!others.has(k)) delete at[k];
          ask = false;
          await save({ voicings: { ...(song.voicings || {}), [name]: fk(vs[i]) }, voicingAt: at }); drawBody(); drawSheet();
          if (replace) toast(`Every ${name} uses this shape`);
        }
      });
    }

    function hear(frets) {
      if (!strum(frets, { tuning: song.tuning, capo: song.capo || 0 })) toast('This device can\'t play sounds here');
    }

    // Long-press a chord: try other chords in its place (songwriting mode). Swapping rewrites
    // the song itself, so it goes into Version History, and Undo is right there in the sheet.
    // From the chord strip (all = true) a swap covers the whole song. Spots with their own
    // shape are swapped only if you say so.
    function openSubs(name, n, all = false) {
      const cands = substitutions(name, song.tuning, song.title);
      const total = Array.from(body.querySelectorAll('.ch[data-chord]:not([data-all])')).filter(b => b.dataset.chord === name).length;
      const ownSpots = () => Object.keys(song.voicingAt || {}).filter(k => k.startsWith(name + '|')).map(k => Number(k.slice(name.length + 1)));
      let pick = cands[0], vi = 0, undo = null, ask = false;
      const cs = getComputedStyle(document.documentElement);
      const colors = { ink: cs.getPropertyValue('--label').trim(), grid: cs.getPropertyValue('--grid').trim(), dot: cs.getPropertyValue('--chord').trim(), muted: cs.getPropertyValue('--secondary').trim() };
      const sh = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Try instead of ${esc(name)}</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div><div class="sheet-b chordsheet" id="ss"></div>`);
      const draw = () => {
        const el = sh.el.querySelector('#ss');
        if (undo) {
          el.innerHTML = `<div class="swapped">Swapped ${esc(name)} → <b>${esc(undo.to)}</b>${undo.count > 1 ? ` in ${undo.count} spots` : ' here'}.</div>
            <button class="btn block secondary" data-undo>Undo</button><button class="btn block" data-close2 style="margin-top:8px">Done</button>
            <div class="group-f" style="padding:10px 4px 0">You can also undo later from Version History in Edit.</div>`;
          return;
        }
        if (!cands.length) { el.innerHTML = `<div class="empty" style="padding:24px">No ideas for ${esc(name)} yet.</div>`; return; }
        const vs = songVoicings(song, pick); vi = Math.min(vi, vs.length - 1);
        el.innerHTML = `
          <div class="subchips">${cands.map(c => `<button class="chip small${c === pick ? ' on' : ''}" data-sub="${esc(c)}">${esc(c)}</button>`).join('')}</div>
          <div class="dia"><button class="round" data-sv="-1" aria-label="Previous shape"${vs.length < 2 ? ' disabled' : ''}>‹</button>${diagramSVG(vs[vi].frets, colors)}<button class="round" data-sv="1" aria-label="Next shape"${vs.length < 2 ? ' disabled' : ''}>›</button></div>
          <div class="vlabel">${esc(vs[vi].label || `Shape ${vi + 1} of ${vs.length}`)}</div>
          <div class="hearrow"><button class="hear" data-hearsub aria-label="Hear ${esc(pick)}">${icon.play}<span>${esc(pick)}</span></button><button class="hear" data-hearorig aria-label="Hear ${esc(name)}">${icon.play}<span>${esc(name)}</span></button></div>
          ${ask ? (() => { const d = ownSpots().length; return `<div class="warnbox">${d === 1 ? '1 spot has its' : `${d} spots have their`} own ${esc(name)} shape. Swapping ${d === 1 ? 'it' : 'them'} loses that shape.</div>
            ${d < total ? `<button class="btn block" data-swapskip>Skip ${d === 1 ? 'That Spot' : 'Those Spots'}</button>` : ''}
            <button class="btn block ${d < total ? 'secondary' : ''}" data-swapforce style="margin-top:8px">Swap All ${total}</button>
            <button class="btn block secondary" data-swapcancel style="margin-top:8px">Cancel</button>`; })()
          : `${all ? '' : '<button class="btn block" data-swaphere>Swap Here</button>'}
          ${all || total > 1 ? `<button class="btn block ${all ? '' : 'secondary'}" data-swapall style="margin-top:${all ? 0 : 8}px">${total > 1 ? `Swap Every ${esc(name)} (${total})` : `Swap ${esc(name)}`}</button>` : ''}`}
          <div class="group-f" style="padding:10px 4px 0">Swapping changes the song itself. You can undo it.</div>`;
      };
      const doSwap = async which => {
        const prev = { body: song.body, voicingAt: song.voicingAt || {} };
        const r = swapChord(song, name, which, pick);
        await save({ voicingAt: r.voicingAt });
        await saveContent({ body: r.body });
        undo = { prev, to: pick, count: r.count };
        drawBody(); drawHead(); draw();
      };
      draw();
      sh.el.addEventListener('click', async e => {
        const c = e.target.closest('[data-sub]'); if (c) { pick = c.dataset.sub; vi = 0; ask = false; draw(); hear(songVoicings(song, pick)[0].frets); return; }
        const v = e.target.closest('[data-sv]'); if (v) { const vs = songVoicings(song, pick); vi = (vi + Number(v.dataset.sv) + vs.length) % vs.length; draw(); return; }
        if (e.target.closest('[data-hearsub]')) { hear(songVoicings(song, pick)[vi].frets); return; }
        if (e.target.closest('[data-hearorig]')) { const vo = songVoicings(song, name); if (vo.length) hear(vo[0].frets); return; }
        if (e.target.closest('[data-swaphere]')) { await doSwap(n); return; }
        if (e.target.closest('[data-swapall]')) { if (ownSpots().length) { ask = true; draw(); return; } await doSwap('all'); return; }
        if (e.target.closest('[data-swapforce]')) { ask = false; await doSwap('all'); return; }
        if (e.target.closest('[data-swapcancel]')) { ask = false; draw(); return; }
        if (e.target.closest('[data-swapskip]')) {
          const own = new Set(ownSpots()); ask = false;
          await doSwap(new Set([...Array(total).keys()].filter(k => !own.has(k)))); return;
        }
        if (e.target.closest('[data-undo]')) { await save({ voicingAt: undo.prev.voicingAt }); await saveContent({ body: undo.prev.body }); undo = null; drawBody(); drawHead(); sh.close(); toast('Swap undone'); return; }
        if (e.target.closest('[data-close2]')) sh.close();
      });
    }

    // Long-press detection on chord pills (hold still ~0.45s).
    let lp = null, longPressAt = 0;
    const lpDown = e => {
      if (lp) { lpCancel(); pinchAt = Date.now(); return; } // a second finger means a pinch, not a press
      if (Date.now() - pinchAt < 700) return;
      const ch = e.target.closest('.ch[data-chord]'); if (!ch) return;
      ch.classList.add('pressing');
      lp = { x: e.clientX, y: e.clientY, ch, t: setTimeout(() => {
        ch.classList.remove('pressing'); longPressAt = Date.now(); lp = null;
        openSubs(ch.dataset.chord, Number(ch.dataset.n) || 0, !!ch.dataset.all);
      }, 450) };
    };
    const lpCancel = () => { if (lp) { clearTimeout(lp.t); lp.ch.classList.remove('pressing'); lp = null; } };
    const lpMove = e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) lpCancel(); };
    sc.addEventListener('pointerdown', lpDown); sc.addEventListener('pointermove', lpMove);
    sc.addEventListener('pointerup', lpCancel); sc.addEventListener('pointercancel', lpCancel); sc.addEventListener('scroll', lpCancel, { passive: true });
    const noMenu = e => { if (e.target.closest('.ch')) e.preventDefault(); };
    sc.addEventListener('contextmenu', noMenu);
    cleanups.push(() => { lpCancel(); sc.removeEventListener('pointerdown', lpDown); sc.removeEventListener('pointermove', lpMove); sc.removeEventListener('pointerup', lpCancel); sc.removeEventListener('pointercancel', lpCancel); sc.removeEventListener('scroll', lpCancel); sc.removeEventListener('contextmenu', noMenu); });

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
