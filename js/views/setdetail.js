// One set list: name, date, songs in order. Edit to reorder or remove; add songs; play.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon, sheet, confirmDanger, toast, todayISO } from '../ui.js';
import { songMeta, byTitle } from './common.js';
import { buildShare, shareName, sendFile } from '../backup.js';

export async function render(root, [id], query) {
  let set = await db.get('setlists', id);
  if (!set) { go('#/sets', { replace: true }); return; }
  let songs = await db.getAll('songs');
  const byId = new Map(songs.map(s => [s.id, s]));
  let editing = !!query.new;
  root.innerHTML = `<div class="view grouped" id="v"></div>`;
  const v = root.querySelector('#v');

  const persist = async patch => { set = { ...set, ...patch, updatedAt: db.now() }; await db.put('setlists', set); };

  function draw() {
    const ids = (set.songIds || []).filter(x => byId.has(x));
    v.innerHTML = `
      <div class="navbar"><a class="nb" href="#/sets">${icon.back}<span>Set Lists</span></a><span class="spacer"></span>${editing || !ids.length ? '' : `<button class="nb" id="shareset" aria-label="Share this set list">${icon.share}</button>`}<button class="nb${editing ? ' strong' : ''}" id="edit">${editing ? 'Done' : 'Edit'}</button></div>
      <div class="scroll" style="padding-bottom:${ids.length ? 110 : 30}px">
        ${editing ? `<div style="padding:0 16px 10px"><div class="group" style="margin:0">
            <div class="field"><label for="nm">Name</label><input id="nm" value="${esc(set.name)}" placeholder="e.g. Open Mic" autocapitalize="words"></div>
            <div class="field"><label for="dt">Date</label><input id="dt" type="date" value="${esc(set.date || todayISO())}"></div>
          </div></div>`
        : `<h1 class="largetitle">${esc(set.name || 'Untitled Set')}</h1><div class="subtitle">${esc(new Date((set.date || todayISO()) + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))} · ${ids.length} ${ids.length === 1 ? 'song' : 'songs'}</div>`}
        ${ids.length ? `<div class="group" id="rows">${ids.map((sid, i) => {
          const s = byId.get(sid);
          return editing
            ? `<div class="row" data-i="${i}"><button class="del" data-del="${i}" aria-label="Remove ${esc(s.title)}">${icon.minusCircle}</button><span class="body"><span class="grow"><span class="t" style="display:block">${esc(s.title || 'Untitled')}</span><span class="s" style="display:block">${esc(songMeta(s))}</span></span><span class="handle" data-handle="${i}" aria-label="Drag to reorder">${icon.handle}</span></span></div>`
            : `<a class="row" href="#/song/${esc(sid)}?set=${esc(set.id)}&i=${i}"><span style="width:22px;text-align:center;font-weight:600;color:var(--tint);font-variant-numeric:tabular-nums">${i + 1}</span><span class="body"><span class="grow"><span class="t" style="display:block">${esc(s.title || 'Untitled')}</span><span class="s" style="display:block">${esc(songMeta(s))}</span></span>${icon.chev}</span></a>`;
        }).join('')}</div>` : `<div class="empty" style="padding:30px">No songs in this set yet.</div>`}
        <div style="padding:12px 16px 0"><button class="btn secondary block" id="add">${icon.plus} Add Songs</button></div>
        <div class="group-f" style="padding-left:20px">Each song plays in its own saved key, capo and scroll speed. While playing, swipe left or right to move between songs; auto-scroll pauses on each new song.</div>
        ${editing ? `<div class="group" style="margin-top:22px"><button class="row" id="dup"><span class="body"><span class="grow t">Duplicate Set</span></span></button><button class="row" id="delset"><span class="body"><span class="grow t" style="color:var(--danger)">Delete Set</span></span></button></div>` : ''}
      </div>
      ${ids.length && !editing ? `<div style="position:absolute;left:0;right:0;bottom:0;padding:12px 16px calc(12px + var(--safe-bottom));background:var(--material);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)"><a class="btn block" href="#/song/${esc(ids[0])}?set=${esc(set.id)}&i=0">${icon.play} Play Set</a></div>` : ''}`;
    if (editing && query.new) { const nm = v.querySelector('#nm'); if (nm) { nm.focus(); nm.select(); nm.setSelectionRange(0, nm.value.length); } document.getElementById('kbproxy')?.remove(); query.new = 0; }
  }
  draw();

  v.addEventListener('change', async e => {
    if (e.target.id === 'nm') await persist({ name: e.target.value.trim() || 'Untitled Set' });
    if (e.target.id === 'dt' && e.target.value) await persist({ date: e.target.value });
  });
  v.addEventListener('click', async e => {
    if (e.target.closest('#edit')) {
      const nm = v.querySelector('#nm'); if (nm) await persist({ name: nm.value.trim() || 'Untitled Set' });
      editing = !editing; draw(); return;
    }
    const d = e.target.closest('[data-del]');
    if (d) { const ids = [...set.songIds]; ids.splice(Number(d.dataset.del), 1); await persist({ songIds: ids }); draw(); return; }
    if (e.target.closest('#add')) { pick(); return; }
    if (e.target.closest('#shareset')) {
      try {
        const songs = (await Promise.all((set.songIds || []).map(id => db.get('songs', id)))).filter(Boolean);
        if (await sendFile(buildShare({ songs, setlists: [set] }), shareName(set.name), set.name || 'Set list')) toast('Set list shared');
      } catch (err) { toast('Sharing didn’t finish. Try again.'); }
      return;
    }
    if (e.target.closest('#dup')) {
      const t = db.now();
      const copy = { ...set, id: db.uid(), name: set.name + ' (copy)', date: todayISO(), createdAt: t, updatedAt: t };
      await db.put('setlists', copy); toast('Set duplicated'); go(`#/set/${copy.id}?new=1`); return;
    }
    if (e.target.closest('#delset')) {
      if (await confirmDanger('Delete this set list?', 'The songs stay in your library.', 'Delete')) { await db.del('setlists', set.id); go('#/sets'); }
    }
  });

  // Drag to reorder (edit mode).
  v.addEventListener('pointerdown', e => {
    const h = e.target.closest('[data-handle]'); if (!h) return;
    e.preventDefault();
    const rowsEl = v.querySelector('#rows');
    const rows = [...rowsEl.querySelectorAll('.row')];
    const from = Number(h.dataset.handle);
    const row = rows[from];
    const rh = row.offsetHeight;
    const startY = e.clientY;
    let to = from;
    row.classList.add('dragging');
    const move = ev => {
      const dy = ev.clientY - startY;
      row.style.transform = `translateY(${dy}px)`;
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / rh)));
      rows.forEach((r, i) => {
        if (r === row) return;
        let shift = 0;
        if (from < to && i > from && i <= to) shift = -rh;
        if (from > to && i < from && i >= to) shift = rh;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
        r.style.transition = 'transform 0.15s';
      });
    };
    const up = async () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (to !== from) { const ids = [...set.songIds]; const [m] = ids.splice(from, 1); ids.splice(to, 0, m); await persist({ songIds: ids }); }
      draw();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });

  function pick() {
    songs = [...byId.values()].sort(byTitle);
    const chosen = new Set();
    let q = '';
    const s = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Add Songs</h3><button class="nb strong" id="addok">Add</button></div>
      <label class="search" style="margin:0 20px 10px">${icon.search}<span class="sr">Search</span><input id="pq" type="search" placeholder="Search" autocomplete="off"></label>
      <div class="sheet-b" id="pl"></div>`);
    const pl = s.el.querySelector('#pl');
    const drawList = () => {
      const shown = songs.filter(x => !q || (x.title + ' ' + x.artist).toLowerCase().includes(q));
      pl.innerHTML = shown.length ? `<div class="group" style="margin:0">${shown.map(x => `<button class="row" data-pick="${esc(x.id)}"><span class="body"><span class="grow"><span class="t" style="display:block">${esc(x.title || 'Untitled')}</span><span class="s" style="display:block">${esc(songMeta(x))}${(set.songIds || []).includes(x.id) ? ' · in this set' : ''}</span></span><span class="dot" style="width:24px;height:24px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;${chosen.has(x.id) ? 'background:var(--tint)' : 'border:1.5px solid #C4C4C7'}">${chosen.has(x.id) ? icon.tick : ''}</span></span></button>`).join('')}</div>` : '<div class="empty">No songs to add yet.</div>';
    };
    drawList();
    s.el.querySelector('#pq').addEventListener('input', e => { q = e.target.value.toLowerCase(); drawList(); });
    s.el.addEventListener('click', async e => {
      const b = e.target.closest('[data-pick]');
      if (b) { const pid = b.dataset.pick; chosen.has(pid) ? chosen.delete(pid) : chosen.add(pid); drawList(); return; }
      if (e.target.closest('#addok')) {
        // Keep the order they were tapped in.
        if (chosen.size) await persist({ songIds: [...(set.songIds || []), ...chosen] });
        s.close(); draw();
      }
    });
  }
}
