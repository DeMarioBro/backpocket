// Songs: search, tag and favorite filters, and the list (cards on iPad).
import * as db from '../db.js';
import { esc, icon, sheet, isTablet, fmtDate, todayISO } from '../ui.js';
import { TAGS, songMeta, byTitle } from './common.js';

const ui = { q: '', tag: 'All' };

export async function render(root) {
  const [songs, sets] = await Promise.all([db.getAll('songs'), db.getAll('setlists')]);
  songs.sort(byTitle);
  const today = todayISO();
  const next = sets.filter(s => (s.date || '') >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];

  root.innerHTML = `
    <div class="view">
      <div class="navbar">
        <a class="nb" href="#/backup" aria-label="Settings and backup">${icon.gear}</a>
        <span class="spacer"></span>
        <button class="nb" id="add" aria-label="Add a song">${icon.plus}</button>
      </div>
      <div class="scroll" id="sc">
        <h1 class="largetitle">Songs</h1>
        <label class="search">${icon.search}<span class="sr">Search songs</span><input id="q" type="search" placeholder="Search songs or artists" value="${esc(ui.q)}" autocomplete="off" autocorrect="off"></label>
        <div class="chips" id="chips"></div>
        ${next && isTablet() ? `<a class="upnext" href="#/set/${esc(next.id)}"><div class="datebox"><small>${esc(fmtDate(next.date, { month: 'short' }).toUpperCase())}</small><b>${esc(fmtDate(next.date, { day: 'numeric' }))}</b></div><div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600;color:var(--secondary)">UP NEXT</div><div style="font-size:19px;font-weight:600">${esc(next.name)}</div><div style="font-size:15px;color:var(--secondary)">${(next.songIds || []).length} songs</div></div><span class="chip on small">Open</span></a>` : ''}
        <div id="list"></div>
      </div>
    </div>`;

  const list = root.querySelector('#list');
  const chips = root.querySelector('#chips');

  function draw() {
    const q = ui.q.trim().toLowerCase();
    const shown = songs.filter(s => {
      if (q && !((s.title || '') + ' ' + (s.artist || '')).toLowerCase().includes(q)) return false;
      if (ui.tag === 'All') return true;
      if (ui.tag === 'Favorites') return s.favorite;
      return (s.tags || []).includes(ui.tag);
    });
    chips.innerHTML = ['All', 'Favorites', ...TAGS].map(t => `<button class="chip${ui.tag === t ? ' on' : ''}" data-tag="${t}" aria-pressed="${ui.tag === t}"${t === 'Favorites' ? ' aria-label="Favorites"' : ''}>${t === 'Favorites' ? icon.heartFill : t}</button>`).join('');
    if (!songs.length) {
      list.innerHTML = `<div class="empty"><h2>No songs yet</h2>Copy a song from the Ultimate Guitar website and paste it in, or write one of your own.<br><br>
        <a class="btn" href="#/paste">Paste a Song</a><br><br><a class="btn plain" href="#/new">Write a New Song</a></div>`;
      return;
    }
    if (!shown.length) { list.innerHTML = `<div class="empty">No songs match.</div>`; return; }
    if (isTablet()) {
      list.innerHTML = `<div class="group-h" style="padding-left:24px">${shown.length} ${shown.length === 1 ? 'song' : 'songs'}</div><div class="cards">${shown.map(s => `
        <a class="card" href="#/song/${esc(s.id)}">
          <div style="display:flex;gap:8px;align-items:flex-start"><div class="t" style="flex:1">${esc(s.title || 'Untitled')}</div>${s.favorite ? `<span style="color:var(--tint)">${icon.heartFill}</span>` : ''}</div>
          <div class="s">${esc(songMeta(s))}</div>
          <div class="tags">${(s.tags || []).map(t => `<span>${esc(t)}</span>`).join('')}</div>
        </a>`).join('')}</div>`;
    } else {
      list.innerHTML = `<ul class="list">${shown.map(s => `
        <li><a class="row" href="#/song/${esc(s.id)}"><span class="body">
          <span class="grow"><span class="t" style="display:block">${esc(s.title || 'Untitled')}</span><span class="s" style="display:block">${esc(songMeta(s))}</span></span>
          ${s.favorite ? `<span style="color:var(--tint)" role="img" aria-label="Favorite">${icon.heartFill}</span>` : ''}
          ${(s.tags || []).filter(t => t === 'Learning' || t === 'Gig-ready').map(t => `<span class="meta">${t}</span>`).join('')}
          ${icon.chev}</span></a></li>`).join('')}</ul>
        <div class="empty" style="padding:16px">${shown.length} ${shown.length === 1 ? 'Song' : 'Songs'}</div>`;
    }
  }
  draw();

  root.querySelector('#q').addEventListener('input', e => { ui.q = e.target.value; draw(); });
  chips.addEventListener('click', e => { const b = e.target.closest('[data-tag]'); if (!b) return; ui.tag = b.dataset.tag; draw(); });
  root.querySelector('#add').addEventListener('click', () => {
    const s = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Add a Song</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div>
      <div class="sheet-b"><div class="group" style="margin:0">
        <a class="row" href="#/paste"><span class="body"><span class="grow"><span class="t" style="display:block">Paste from Ultimate Guitar</span><span class="s" style="display:block">Copy the song text on their website, then paste</span></span>${icon.chev}</span></a>
        <a class="row" href="#/new"><span class="body"><span class="grow"><span class="t" style="display:block">Write a New Song</span><span class="s" style="display:block">Type or paste your own lyrics, then add chords</span></span>${icon.chev}</span></a>
      </div></div>`);
    s.el.addEventListener('click', e => { if (e.target.closest('a')) s.close(); });
  });
}
