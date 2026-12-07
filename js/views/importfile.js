// Import review: what's in the file, then Merge (recommended) or Replace Everything.
import * as db from '../db.js';
import { go, state } from '../app.js';
import { esc, icon, toast, fmtDate, confirmDanger } from '../ui.js';
import { planMerge, applyMerge, applyReplace, deviceName } from '../backup.js';
import { moveAllShapes } from '../songshapes.js';

export async function render(root) {
  const pend = state.pendingImport;
  if (!pend) { go('#/backup', { replace: true }); return; }
  const { data, name } = pend;
  const local = { songs: await db.getAll('songs'), setlists: await db.getAll('setlists') };
  const p = planMerge(local, data);
  let mode = 'merge';
  root.innerHTML = `<div class="view grouped" id="v"></div>`;
  const v = root.querySelector('#v');
  const names = arr => arr.slice(0, 3).map(s => s.title || 'Untitled').join(', ') + (arr.length > 3 ? ` +${arr.length - 3}` : '');

  function draw() {
    const rows = [
      ['New songs', p.newSongs.length, 'var(--ok)', p.newSongs],
      ['Newer than yours', p.newerSongs.length, 'var(--tint)', p.newerSongs],
      ['Older than yours · yours kept', p.olderSongs.length, 'var(--tertiary)', p.olderSongs],
      ['Same as yours', p.sameSongs.length, 'var(--tertiary)', p.sameSongs],
      ['New set lists', p.newSets.length, 'var(--ok)', null],
      ['Updated set lists', p.updatedSets.length, 'var(--tint)', null]
    ].filter(r => r[1]);
    v.innerHTML = `
      <div class="navbar"><a class="nb" href="#/backup">Cancel</a><div class="title">Import</div><span style="width:70px"></span></div>
      <div class="scroll" style="padding-bottom:110px">
        <div class="group" style="margin-top:8px"><div class="row" style="min-height:64px"><span class="body"><span class="grow"><span class="t" style="display:block;font-size:15px;font-weight:600">${esc(name)}</span><span class="s" style="display:block;font-size:13px">${data.from === 'shared' ? 'Shared' : 'Exported'} ${esc(fmtDate(data.exportedAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}${data.from && data.from !== 'browser' && data.from !== 'shared' ? ' from ' + esc(data.from) : ''} · ${data.songs.length} songs, ${data.setlists.length} set lists</span></span></span></div></div>
        <div class="group-h">What’s in this file</div>
        <div class="group">${rows.length ? rows.map(([k, n, c, list]) => `<div class="row" style="min-height:50px"><span style="width:10px;height:10px;border-radius:50%;background:${c};flex:none"></span><span class="body"><span class="grow"><span class="t" style="display:block;font-size:16px">${esc(k)}</span>${list && list.length ? `<span class="s" style="display:block;font-size:13px">${esc(names(list))}</span>` : ''}</span><span class="meta" style="font-size:15px">${n}</span></span></div>`).join('') : '<div class="row"><span class="body"><span class="grow t">Nothing in this file</span></span></div>'}</div>
        <div class="group-h">How to import</div>
        <div class="group">
          <button class="radio${mode === 'merge' ? ' on' : ''}" data-mode="merge"><span class="dot">${mode === 'merge' ? icon.tick : ''}</span><span><b>Merge (recommended)</b><small>Adds new songs and set lists. Where a song is on both devices, keeps the newer edit and saves the older one in its version history.</small></span></button>
          <button class="radio dangerous${mode === 'replace' ? ' on' : ''}" data-mode="replace"><span class="dot">${mode === 'replace' ? icon.tick : ''}</span><span><b>Replace Everything</b><small style="${mode === 'replace' ? 'color:var(--danger)' : ''}">Deletes this device’s library and loads the file instead.</small></span></button>
        </div>
        <div class="group-f" style="padding:8px 32px 0">${data.from && data.from === deviceName() ? `This file came from an ${esc(data.from)}, so each song's zoom and scroll speed come with it.` : `Zoom and scroll speed stay as they are on this ${esc(deviceName())}. New songs start at normal size and speed.`}</div>
      </div>
      <div style="position:absolute;left:0;right:0;bottom:0;padding:12px 16px calc(12px + var(--safe-bottom));background:var(--material);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)">
        <button class="btn block${mode === 'replace' ? ' danger' : ''}" id="go">${mode === 'merge' ? 'Merge Into Library' : 'Replace Library'}</button>
      </div>`;
  }
  draw();
  v.addEventListener('click', async e => {
    const m = e.target.closest('[data-mode]');
    if (m) { mode = m.dataset.mode; draw(); return; }
    if (e.target.closest('#go')) {
      if (mode === 'replace' && !(await confirmDanger('Replace your library?', `This deletes the ${local.songs.length} songs and ${local.setlists.length} set lists on this device and loads the file instead.`, 'Replace'))) return;
      try {
        mode === 'merge' ? await applyMerge(data) : await applyReplace(data);
        try { await moveAllShapes(); } catch (e) { /* songs keep their picks as they are */ }
        state.pendingImport = null;
        toast(mode === 'merge' ? 'Library merged' : 'Library replaced');
        go('#/songs', { replace: true });
      } catch (err) { console.error(err); toast('Import failed. Nothing was changed.'); }
    }
  });
}
