// Editor: tap a letter to add a chord, tap a chord to select it, drag or nudge it,
// change it from the palette; raw text mode; undo; version history.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon, sheet, dialog, confirmDanger, toast, fmtDate } from '../ui.js';
import { parseBody, serializeBody, splitLine, joinLine } from '../chordpro.js';
import { chordsIn, parseKey, keyName, parseChord, transposeChord, transposeKey, prefersFlats, isNoChord } from '../theory.js';
import { importText } from '../importer.js';
import { TAGS, rememberScroll, takeScroll, scrollFraction } from './common.js';

const COMMON = ['G', 'C', 'D', 'Em', 'Am', 'A', 'E', 'F', 'Bm', 'D/F#', 'Cadd9', 'Dsus2', 'Dsus4', 'Asus2', 'Asus4', 'G/B', 'C/G', 'E7', 'A7', 'B7', 'F#m', 'Dm', 'Bb'];

export async function render(root, params) {
  const isNew = !params.length || !params[0];
  const original = isNew ? db.newSong() : await db.get('songs', params[0]);
  if (!original) { go('#/songs', { replace: true }); return; }
  const draft = { title: original.title, artist: original.artist, key: original.key, tuning: original.tuning || 'Standard', tags: [...(original.tags || [])], body: original.body || '', transpose: original.transpose || 0 };
  let capo = original.capo || 0;
  const startJSON = JSON.stringify(draft);
  let mode = isNew || !draft.body.trim() ? 'text' : 'chords';
  let sel = null; // {li, ci}
  let lastChord = chordsIn(draft.body)[0] || 'G';
  const undo = [];
  const dirty = () => JSON.stringify(draft) !== startJSON;
  const pushUndo = () => { undo.push(JSON.stringify(draft)); if (undo.length > 100) undo.shift(); };

  root.innerHTML = `
    <div class="view grouped editor">
      <div class="navbar">
        <button class="nb" id="cancel">Cancel</button>
        <div class="title">${isNew ? 'New Song' : esc(original.title || 'Edit')}</div>
        <button class="nb strong" id="done">Done</button>
      </div>
      <div style="display:flex;align-items:center;gap:10px;padding:4px 16px 10px">
        <div class="seg" role="group" aria-label="Editing mode" style="flex:1"><button data-mode="chords">Chords</button><button data-mode="text">Text</button></div>
        <button class="nb" id="undo" aria-label="Undo">${icon.undo}</button>
      </div>
      <div class="scroll" id="sc"></div>
      <div id="bar"></div>
    </div>`;
  const sc = root.querySelector('#sc'), bar = root.querySelector('#bar');
  const offs = [];
  const on = (type, fn) => { root.addEventListener(type, fn); offs.push(() => root.removeEventListener(type, fn)); };

  // Text mode: the text box grows to fit the whole song (no scrolling inside it), and while the
  // keyboard is up the page gets extra room at the bottom, so the last lines can scroll above it.
  const fitRaw = () => { const t = root.querySelector('#raw'); if (t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 4) + 'px'; } };
  const vv = window.visualViewport;
  // Keyboard opening, closing or changing height: room at the bottom so even the last lines can
  // reach the middle of the space above it; then finish a pending tap-to-center, or just keep the caret in view.
  const makeRoom = () => {
    const ta = root.querySelector('#raw');
    if (!ta || document.activeElement !== ta) { sc.style.paddingBottom = ''; return; }
    const kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    sc.style.paddingBottom = Math.round(kb + (vv ? vv.height : window.innerHeight) / 2) + 'px';
  };
  const onKeyboard = () => {
    makeRoom();
    if (centerPending) { clearTimeout(centerTimer); centerTimer = setTimeout(runCenter, 150); } else keepCaretVisible();
  };
  if (vv) { vv.addEventListener('resize', onKeyboard); offs.push(() => vv.removeEventListener('resize', onKeyboard)); }

  // Where the caret sits inside #raw, in px from the top of its text (handles wrapped lines).
  // A plain textarea has no API for this, so a hidden mirror div with identical font and width
  // measures it: copy the text up to the caret into the mirror, then read where that lands.
  let mirror = null;
  const caretOffset = ta => {
    if (!mirror) {
      mirror = document.createElement('div');
      Object.assign(mirror.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', wordWrap: 'break-word', top: '0', left: '-9999px' });
      document.body.appendChild(mirror);
      offs.push(() => mirror.remove());
    }
    const cs = getComputedStyle(ta);
    for (const p of ['font', 'letterSpacing', 'padding', 'borderWidth', 'boxSizing', 'lineHeight']) mirror.style[p] = cs[p];
    mirror.style.width = ta.clientWidth + 'px';
    mirror.textContent = ta.value.slice(0, ta.selectionStart);
    const marker = document.createElement('span');
    marker.textContent = '.';
    mirror.appendChild(marker);
    return marker.offsetTop;
  };
  // Like iOS: a tap puts the caret's line in the middle of the space between the top bar and the
  // keyboard, with a smooth scroll once the keyboard has finished opening. While typing, the page
  // stays put unless the caret gets within a couple of lines of either edge; then it moves just enough.
  let centerPending = false, centerTimer = 0, guardUntil = 0, guardTimer = 0;
  const caretInfo = () => {
    const ta = root.querySelector('#raw');
    if (!ta || document.activeElement !== ta) return null;
    const lineH = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    const y = ta.getBoundingClientRect().top + caretOffset(ta); // top of the caret's line
    const top = Math.max(sc.getBoundingClientRect().top, vv ? vv.offsetTop : 0);
    const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    return { y, lineH, top, bottom };
  };
  // Smooth for a tap (one move); instant for nudges while typing, so fast typing never lags behind.
  const scrollByPx = (d, smooth = true) => {
    const t = Math.max(0, Math.min(sc.scrollHeight - sc.clientHeight, sc.scrollTop + d));
    if (Math.abs(t - sc.scrollTop) >= 2) sc.scrollTo({ top: t, behavior: smooth ? 'smooth' : 'auto' });
  };
  const runCenter = (again = false) => {
    centerPending = false;
    const c = caretInfo(); if (!c) return;
    // iOS may still scroll on its own after a tap (to "reveal" the caret, ignoring the keyboard).
    // Watch for a moment; if that leaves the caret under the keyboard, center once more.
    guardUntil = again ? 0 : Date.now() + 1000;
    scrollByPx(c.y + c.lineH / 2 - (c.top + c.bottom) / 2);
  };
  // Scrolling while a center is pending (iOS's own scroll after the tap): wait for it to finish.
  // Scrolling just after centering: when it settles, check the caret is still clear of the keyboard.
  const onScroll = () => {
    if (centerPending) { clearTimeout(centerTimer); centerTimer = setTimeout(runCenter, 150); return; }
    if (Date.now() < guardUntil) {
      clearTimeout(guardTimer);
      guardTimer = setTimeout(() => {
        const c = caretInfo();
        if (c && (c.y + c.lineH > c.bottom - c.lineH || c.y < c.top)) runCenter(true);
      }, 150);
    }
  };
  sc.addEventListener('scroll', onScroll, { passive: true });
  offs.push(() => { sc.removeEventListener('scroll', onScroll); clearTimeout(centerTimer); clearTimeout(guardTimer); });
  const requestCenter = () => {
    makeRoom();
    centerPending = true; clearTimeout(centerTimer);
    // Keyboard already up: center right away. Otherwise wait for it (onKeyboard picks this up);
    // the timer is a fallback for when no resize comes (a hardware keyboard, say).
    const kbUp = vv && vv.height < window.innerHeight * 0.85;
    centerTimer = setTimeout(runCenter, kbUp ? 220 : 500);
  };
  const keepCaretVisible = () => {
    if (centerPending) return;
    const c = caretInfo(); if (!c) return;
    const hi = c.top + c.lineH * 1.5, lo = c.bottom - c.lineH * 2.5;
    if (c.y < hi) scrollByPx(c.y - hi, false);
    else if (c.y + c.lineH > lo) scrollByPx(c.y + c.lineH - lo, false);
  };

  // Flat list of editable lines across sections.
  let sections = [], lines = [];
  const reparse = () => {
    sections = parseBody(draft.body);
    lines = [];
    sections.forEach((s, si) => s.items.forEach((it, ii) => { if (it.type === 'line') lines.push({ si, ii, ...splitLine(it.text) }); }));
  };
  const commitLine = li => {
    const L = lines[li];
    sections[L.si].items[L.ii].text = joinLine(L.lyric, L.chords);
    draft.body = serializeBody(sections);
  };

  function metaHTML() {
    return `<div class="group" style="margin-top:4px">
        <div class="field"><label for="ti">Title</label><input id="ti" value="${esc(draft.title)}" placeholder="Song title" autocomplete="off"></div>
        <div class="field"><label for="ar">Artist</label><input id="ar" value="${esc(draft.artist)}" placeholder="Artist or leave blank" autocomplete="off"></div>
      </div>`;
  }
  function detailsHTML() {
    return `<div class="group-h">Details</div><div class="group">
        <div class="field"><label for="ke">Key</label><input id="ke" value="${esc(draft.key)}" placeholder="As written, e.g. G" autocomplete="off"></div>
        <div class="field"><span class="k" style="flex:1">Capo</span><b id="capov" style="min-width:44px;text-align:center">${capo || 'None'}</b><span class="stepper"><button data-cap="-1" aria-label="Capo down">−</button><i></i><button data-cap="1" aria-label="Capo up">+</button></span></div>
        <div class="field"><label for="tu">Tuning</label><input id="tu" value="${esc(draft.tuning)}" autocomplete="off"></div>
        <div class="field" style="flex-wrap:wrap;gap:6px;padding:9px 16px"><span class="k" style="flex-basis:100%;font-size:17px">Tags</span>${TAGS.map(t => `<button class="chip small${draft.tags.includes(t) ? ' on' : ''}" data-tag="${t}">${t}</button>`).join('')}</div>
      </div>`;
  }
  // Version history and delete stay at the very bottom.
  function bottomHTML() {
    return `${isNew ? '' : `<div class="group" style="margin-top:22px"><button class="row" id="hist"><span class="body"><span class="grow t">Version History</span>${icon.chev}</span></button></div>
      <div class="group" style="margin-top:22px;margin-bottom:30px"><button class="row" id="delsong"><span class="body"><span class="grow t" style="color:var(--danger)">Delete Song</span></span></button></div>`}`;
  }

  function linesHTML() {
    reparse();
    if (!lines.length && !sections.some(s => s.items.length)) return `<div class="empty" style="padding:30px 16px">No words yet. Switch to <b>Text</b> to type or paste your lyrics, then come back here to add chords.</div>`;
    let li = 0;
    const out = [];
    sections.forEach(s => {
      if (s.name) out.push(`<div class="ed-sec">${esc(s.name)}</div>`);
      s.items.forEach(it => {
        if (it.type === 'tab') { out.push(`<div class="ed-other">${esc(it.lines.join('\n'))}</div>`); return; }
        if (it.type === 'note') { out.push(`<div class="note">${esc(it.text)}</div>`); return; }
        out.push(`<div class="eline" data-li="${li}">${lineInner(li)}</div>`);
        li++;
      });
    });
    return out.join('');
  }
  const isChordRow = L => L.chords.length && !/[a-z]{2}/i.test(L.lyric.replace(/\bx\d\b|\(x?\d+x?\)/gi, ''));
  function lineInner(li) {
    const L = lines[li];
    if (isChordRow(L)) {
      // Chords-only line (an intro or a run): show the chords as a row; nudge swaps order.
      const marker = L.lyric.trim();
      return `<span class="chordrow">${L.chords.map((c, ci) => { const on = sel && sel.li === li && sel.ci === ci; return `<span class="ecd static${on ? ' sel' : ''}" data-li="${li}" data-ci="${ci}">${esc(c.name)}</span>`; }).join('')}<button class="chip small" data-addto="${li}" aria-label="Add a chord">+</button>${marker ? `<span style="color:var(--secondary);margin-left:4px">${esc(marker)}</span>` : ''}</span>`;
    }
    const maxPos = L.chords.reduce((m, c) => Math.max(m, c.pos), -1);
    const text = L.lyric.length > maxPos ? L.lyric : L.lyric + ' '.repeat(maxPos + 1 - L.lyric.length);
    const display = text.length ? text : ' ';
    const words = []; let cur = '';
    let wordStart = 0; const spans = [];
    // Chords closer together than their labels are wide (an intro run like "Am F Dm G" before
    // the words) would sit on top of each other. Open up space before the next chord instead,
    // the way the song view does. Mono text is ~0.6em a letter; a label is ~0.53em a letter + padding.
    const room = {}, lw = n => n.length * 0.53 + 0.95; // label width in em
    const at = {}; L.chords.forEach((c, ci) => (at[c.pos] = at[c.pos] || []).push(ci)); // chords sharing a spot ("[C][G]") sit side by side
    const spots = Object.keys(at).map(Number).sort((a, b) => a - b);
    spots.forEach((p, k) => {
      const next = spots[k + 1]; if (next == null) return;
      const extra = at[p].reduce((w, ci) => w + lw(L.chords[ci].name), 0) - (next - p) * 0.6;
      if (extra > 0) room[next - 1] = (room[next - 1] || 0) + extra;
    });
    for (let i = 0; i < display.length; i++) {
      const here = at[i] || [], ci = here.length ? here[0] : -1;
      const isSel = sel && sel.li === li && here.includes(sel.ci);
      let off = 0;
      const labels = here.map(cj => { const on = sel && sel.li === li && sel.ci === cj; const h = `<span class="ecd${on ? ' sel' : ''}" data-li="${li}" data-ci="${cj}"${off ? ` style="left:calc(-5px + ${off.toFixed(2)}em)"` : ''}>${esc(L.chords[cj].name)}</span>`; off += lw(L.chords[cj].name); return h; }).join('');
      void ci;
      cur += `<span class="ec${isSel ? ' sel' : ''}" data-li="${li}" data-pos="${i}"${room[i] ? ` style="margin-right:${room[i].toFixed(2)}em"` : ''}>${esc(display[i])}${labels}</span>`;
      if (display[i] === ' ' && display[i + 1] !== ' ') { words.push(cur); cur = ''; }
    }
    if (cur) words.push(cur);
    void wordStart; void spans;
    return words.map(w => `<span class="eword">${w}</span>`).join('');
  }

  // The editor shows chords as written; the song view applies the song's transpose. Say so, and
  // offer to write the transposed chords into the song (which resets transpose to 0).
  function transposeNoteHTML() {
    const t = draft.transpose || 0;
    if (!t) return '';
    const flats = prefersFlats(draft.key, t, chordsIn(draft.body));
    const first = chordsIn(draft.body)[0];
    const eg = first ? ` (${esc(first)}&nbsp;→&nbsp;${esc(transposeChord(first, t, flats))})` : '';
    return `<div class="infobox" role="note"><div style="flex-basis:100%">Song view plays these chords ${t > 0 ? 'up' : 'down'} ${Math.abs(t)} ${Math.abs(t) === 1 ? 'half step' : 'half steps'}${eg}. Here they're shown as written.</div><button class="chip on" id="bake" style="height:36px;font-size:14px;font-weight:600">Write In Transposed Chords</button></div>`;
  }
  function bakeTranspose() {
    const t = draft.transpose || 0;
    if (!t) return;
    if (mode === 'text') fromText();
    pushUndo();
    const flats = prefersFlats(draft.key, t, chordsIn(draft.body));
    draft.body = draft.body.replace(/\[([^\]\n]+)\]/g, (m, c) => (parseChord(c) ? `[${transposeChord(c, t, flats)}]` : m));
    if (draft.key) draft.key = transposeKey(draft.key, t);
    draft.transpose = 0;
    sel = null; draw();
    toast('Chords written in. Transpose is now 0.');
  }

  function draw() {
    root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    root.querySelector('#undo').disabled = !undo.length;
    if (mode === 'text') {
      sc.innerHTML = `${transposeNoteHTML()}${metaHTML()}${detailsHTML()}<div style="padding:16px 16px 8px;font-size:13px;color:var(--secondary);line-height:1.4">Type or paste lyrics. Chords above the lyrics are converted automatically when you switch to <b>Chords</b>. Put chords in brackets like [G] to place them inline.</div>
        <div style="padding:0 16px"><textarea class="raw" id="raw" spellcheck="false" autocapitalize="sentences" placeholder="{comment: Verse 1}&#10;[G]First line of the [D]song">${esc(draft.body)}</textarea></div>${bottomHTML()}`;
      bar.innerHTML = '';
      requestAnimationFrame(fitRaw);
    } else {
      sc.innerHTML = `${transposeNoteHTML()}${metaHTML()}${detailsHTML()}<div class="edlines" style="padding:8px 20px 20px;--fs:${(17 * (original.zoom || 1)).toFixed(1)}px">${linesHTML()}</div>
        <div style="padding:0 20px 6px;font-size:13px;color:var(--secondary);line-height:1.4">Tap a letter to add a chord. Tap a chord to select it, then drag it, nudge it, or pick a new one below.</div>${bottomHTML()}`;
      drawBar();
    }
  }
  function drawBar() {
    if (mode !== 'chords' || !sel || !lines[sel.li] || !lines[sel.li].chords[sel.ci]) { bar.innerHTML = ''; return; }
    const name = lines[sel.li].chords[sel.ci].name;
    const used = [...new Set(chordsIn(draft.body))];
    const pal = [...used, ...COMMON.filter(c => !used.includes(c))];
    bar.innerHTML = `<div class="edbar">
      <div style="display:flex;align-items:center;gap:8px">
        <span class="stepper" style="height:38px"><button data-nudge="-1" aria-label="Nudge chord left" style="height:38px;color:var(--tint)">${icon.left}</button><i></i><button data-nudge="1" aria-label="Nudge chord right" style="height:38px;color:var(--tint)">${icon.right}</button></span>
        <div style="flex:1;text-align:center;font-size:20px;font-weight:600;font-family:var(--mono)">${esc(name)}</div>
        <button class="nb" data-delchord aria-label="Delete chord" style="color:var(--danger)">${icon.trash}</button>
      </div>
      <div class="palette">${pal.map(c => `<button class="chip small${c === name ? ' on' : ''}" data-pal="${esc(c)}">${esc(c)}</button>`).join('')}<button class="chip small${isNoChord(name) ? ' on' : ''}" data-pal="N.C." aria-label="No chord">N.C.</button><button class="chip small" data-other>Other…</button></div>
    </div>`;
  }
  function redrawLine(li) {
    const el = sc.querySelector(`.eline[data-li="${li}"]`);
    if (el) el.innerHTML = lineInner(li);
  }
  function select(li, ci) {
    const prev = sel; sel = ci === null ? null : { li, ci };
    if (prev && prev.li !== li) redrawLine(prev.li);
    redrawLine(li); drawBar();
  }

  // Leaving text mode: convert chords-over-lyrics if there are no inline chords.
  function fromText() {
    const raw = draft.body;
    if (raw.trim() && !/\[[^\]]+\]/.test(raw)) {
      const r = importText(raw);
      if (chordsIn(r.body).length) {
        draft.body = r.body;
        if (!draft.title && r.title) draft.title = r.title;
        if (!draft.artist && r.artist) draft.artist = r.artist;
        toast('Chords placed over the lyrics');
      }
    }
  }

  draw();
  // Opening Edit from partway through the song: start the editor at that same spot too
  // (an approximation, since the two layouts differ), rather than always at the top.
  {
    const frac0 = takeScroll(original.id);
    if (frac0 != null) requestAnimationFrame(() => { sc.scrollTop = frac0 * Math.max(0, sc.scrollHeight - sc.clientHeight); });
  }

  on('input', onInput);
  function onInput(e) {
    if (e.target.id === 'raw') { if (!onInput.pushed) { pushUndo(); onInput.pushed = true; } draft.body = e.target.value; root.querySelector('#undo').disabled = !undo.length; fitRaw(); keepCaretVisible(); }
    if (e.target.id === 'ti') draft.title = e.target.value;
    if (e.target.id === 'ar') draft.artist = e.target.value;
    if (e.target.id === 'tu') draft.tuning = e.target.value;
  }
  on('change', e => {
    if (e.target.id === 'raw') onInput.pushed = false;
    if (e.target.id === 'ke') {
      const v = e.target.value.trim(), k = parseKey(v);
      if (v && !k) { toast('Use a key like G, Em or Bb'); e.target.value = draft.key; return; }
      draft.key = k ? keyName(k) : ''; e.target.value = draft.key;
    }
  });

  on('keyup', e => { if (e.target.id === 'raw' && /^(Arrow|Page|Home|End)/.test(e.key)) keepCaretVisible(); });
  on('focusin', e => { if (e.target.id === 'raw') requestCenter(); });
  on('focusout', e => { if (e.target.id === 'raw') setTimeout(makeRoom, 0); });
  on('click', async e => {
    if (e.target.id === 'raw') requestCenter(); // a tap that moves the caret centers its line
    const m = e.target.closest('[data-mode]');
    if (m && m.dataset.mode !== mode) { if (mode === 'text') fromText(); mode = m.dataset.mode; sel = null; draw(); return; }
    if (e.target.closest('#bake')) { bakeTranspose(); return; }
    const cp = e.target.closest('[data-cap]');
    if (cp) { capo = Math.max(0, Math.min(11, capo + Number(cp.dataset.cap))); const v = root.querySelector('#capov'); if (v) v.textContent = capo || 'None'; return; }
    const tg = e.target.closest('[data-tag]');
    if (tg) { const t = tg.dataset.tag; draft.tags = draft.tags.includes(t) ? draft.tags.filter(x => x !== t) : TAGS.filter(x => x === t || draft.tags.includes(x)); tg.classList.toggle('on'); return; }
    if (e.target.closest('#undo')) {
      if (!undo.length) return;
      Object.assign(draft, JSON.parse(undo.pop())); sel = null; draw(); return;
    }
    const nd = e.target.closest('[data-nudge]');
    if (nd && sel) { nudge(Number(nd.dataset.nudge)); return; }
    if (e.target.closest('[data-delchord]') && sel) {
      pushUndo(); lines[sel.li].chords.splice(sel.ci, 1); commitLine(sel.li); const li = sel.li; sel = null; redrawLine(li); drawBar(); root.querySelector('#undo').disabled = false; return;
    }
    const pl = e.target.closest('[data-pal]');
    if (pl && sel) { setName(pl.dataset.pal); return; }
    if (e.target.closest('[data-other]') && sel) { askChord(); return; }
    if (e.target.closest('#cancel')) {
      if (dirty() && !(await confirmDanger('Discard changes?', 'Your edits to this song will be lost.', 'Discard'))) return;
      if (!isNew) rememberScroll(original.id, scrollFraction(sc));
      go(isNew ? '#/songs' : `#/song/${original.id}`); return;
    }
    if (e.target.closest('#done')) { await finish(); return; }
    if (e.target.closest('#hist')) { showHistory(); return; }
    if (e.target.closest('#delsong')) {
      if (await confirmDanger('Delete this song?', 'It will be removed from this device and from any set lists. This can’t be undone.', 'Delete')) {
        await db.deleteSong(original.id);
        for (const s of await db.getAll('setlists')) if ((s.songIds || []).includes(original.id)) await db.put('setlists', { ...s, songIds: s.songIds.filter(x => x !== original.id), updatedAt: db.now() });
        toast('Song deleted'); go('#/songs');
      }
      return;
    }
    if (mode !== 'chords' || dragging) return;
    const add = e.target.closest('[data-addto]');
    if (add) {
      const li = Number(add.dataset.addto), L = lines[li];
      pushUndo();
      const marker = L.lyric.trim();
      const last = L.chords.reduce((m, c) => Math.max(m, c.pos), -2);
      L.lyric = ' '.repeat(last + 3) + (marker ? ' ' + marker : '');
      L.chords.push({ pos: last + 2, name: lastChord });
      // keep chords spaced two apart, marker after them
      L.chords.sort((a, b) => a.pos - b.pos).forEach((c, i) => { c.pos = i * 2; });
      L.lyric = ' '.repeat(L.chords.length * 2) + (marker ? marker : '');
      commitLine(li); select(li, L.chords.length - 1); root.querySelector('#undo').disabled = false;
      return;
    }
    const cd = e.target.closest('.ecd');
    if (cd) { select(Number(cd.dataset.li), Number(cd.dataset.ci)); return; }
    const ch = e.target.closest('.ec');
    if (ch) {
      const li = Number(ch.dataset.li), pos = Number(ch.dataset.pos);
      const L = lines[li];
      pushUndo();
      if (pos >= L.lyric.length && L.lyric.trim()) L.lyric = L.lyric + ' '.repeat(pos - L.lyric.length + 1);
      L.chords.push({ pos, name: lastChord }); L.chords.sort((a, b) => a.pos - b.pos);
      commitLine(li);
      select(li, L.chords.findIndex(c => c.pos === pos));
      root.querySelector('#undo').disabled = false;
    }
  });

  function nudge(d) {
    const L = lines[sel.li], c = L.chords[sel.ci];
    if (isChordRow(L)) {
      const j = sel.ci + d; if (j < 0 || j >= L.chords.length) return;
      pushUndo(); const n = L.chords[j].name; L.chords[j].name = c.name; c.name = n; sel.ci = j;
      commitLine(sel.li); redrawLine(sel.li); drawBar(); root.querySelector('#undo').disabled = false; return;
    }
    const maxPos = Math.max(L.lyric.length - 1 + 8, c.pos + 1);
    const np = Math.max(0, Math.min(maxPos, c.pos + d));
    if (np === c.pos || L.chords.some((o, k) => k !== sel.ci && o.pos === np)) return;
    pushUndo(); c.pos = np; L.chords.sort((a, b) => a.pos - b.pos); sel.ci = L.chords.indexOf(c);
    commitLine(sel.li); redrawLine(sel.li); root.querySelector('#undo').disabled = false;
  }
  function setName(n) {
    pushUndo(); lines[sel.li].chords[sel.ci].name = n; lastChord = n; commitLine(sel.li); redrawLine(sel.li); drawBar(); root.querySelector('#undo').disabled = false;
  }
  function askChord() {
    const s = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Chord</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div>
      <div class="sheet-b"><div class="group" style="margin:0"><div class="field"><label for="oc">Name</label><input id="oc" placeholder="e.g. F#m7, C/G or N.C." autocapitalize="characters" autocomplete="off"></div></div>
      <button class="btn block" id="ocok" style="margin-top:14px">Use Chord</button></div>`);
    const inp = s.el.querySelector('#oc'); setTimeout(() => inp.focus(), 300);
    const ok = () => {
      let v = inp.value.trim(); if (!v) return;
      v = v[0].toUpperCase() + v.slice(1);
      if (isNoChord(v)) v = 'N.C.';
      else if (!parseChord(v)) { toast('That doesn’t look like a chord name'); return; }
      s.close(); setName(v);
    };
    s.el.querySelector('#ocok').addEventListener('click', ok);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
  }

  // Dragging a chord along its line.
  let dragging = false;
  on('pointerdown', e => {
    const cd = e.target.closest('.ecd'); if (!cd || mode !== 'chords' || cd.classList.contains('static')) return;
    const li = Number(cd.dataset.li), ci = Number(cd.dataset.ci);
    const L = lines[li], chord = L.chords[ci];
    const startX = e.clientX; let moved = false, pushed = false;
    if (!sel || sel.li !== li || sel.ci !== ci) select(li, ci);
    const move = ev => {
      if (!moved && Math.abs(ev.clientX - startX) < 6) return;
      moved = true; dragging = true;
      const el = document.elementFromPoint(ev.clientX, ev.clientY + 30);
      const ch = el && el.closest && el.closest('.ec');
      if (!ch || Number(ch.dataset.li) !== li) return;
      const pos = Number(ch.dataset.pos);
      if (pos === chord.pos || L.chords.some(o => o !== chord && o.pos === pos)) return;
      if (!pushed) { pushUndo(); pushed = true; }
      if (pos >= L.lyric.length && L.lyric.trim()) L.lyric = L.lyric + ' '.repeat(pos - L.lyric.length + 1);
      chord.pos = pos; L.chords.sort((a, b) => a.pos - b.pos); sel = { li, ci: L.chords.indexOf(chord) };
      commitLine(li); redrawLine(li);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (moved) { drawBar(); root.querySelector('#undo').disabled = !undo.length; }
      setTimeout(() => { dragging = false; }, 50);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });

  async function finish() {
    if (mode === 'text') fromText();
    const song = { ...original, ...draft, title: draft.title.trim() || 'Untitled', artist: draft.artist.trim() };
    let saved = await db.saveSong(song);
    const set = {};
    if (capo !== (original.capo || 0)) set.capo = capo;
    if ((draft.transpose || 0) !== (original.transpose || 0)) set.transpose = draft.transpose;
    if (Object.keys(set).length) saved = (await db.saveSettings(saved.id, set)) || saved;
    rememberScroll(saved.id, scrollFraction(sc));
    go(`#/song/${saved.id}`, { replace: true });
  }

  async function showHistory() {
    const hist = await db.historyFor(original.id);
    const s = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Version History</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div>
      <div class="sheet-b">${hist.length ? `<div class="group" style="margin:0">${hist.map((h, i) => `<button class="row" data-h="${i}"><span class="body"><span class="grow"><span class="t" style="display:block">${esc(fmtDate(h.savedAt, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span><span class="s" style="display:block">${esc(h.note || (h.version.title || '') + ' · ' + chordsIn(h.version.body).length + ' chords')}</span></span><span style="color:var(--tint);font-size:15px">Restore</span></span></button>`).join('')}</div>
      <div class="group-f" style="padding-left:16px">Restoring loads that version here. Tap Done to keep it; your current version is saved to history too.</div>` : '<div class="empty" style="padding:24px">No earlier versions yet. Each time you save changes, the previous version is kept here.</div>'}</div>`);
    s.el.addEventListener('click', e => {
      const b = e.target.closest('[data-h]'); if (!b) return;
      const v = hist[Number(b.dataset.h)].version;
      pushUndo();
      Object.assign(draft, { title: v.title ?? draft.title, artist: v.artist ?? draft.artist, key: v.key ?? draft.key, tuning: v.tuning ?? draft.tuning, tags: v.tags ?? draft.tags, body: v.body ?? draft.body });
      s.close(); sel = null; draw(); toast('Earlier version loaded. Tap Done to keep it.');
    });
  }

  void dialog;
  return () => offs.forEach(f => f());
}
