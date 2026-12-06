// Songs: search, tag and favorite filters, a sort menu, and the list (one column on every device).
import * as db from '../db.js';
import { esc, icon, sheet, isTablet, fmtDate, todayISO } from '../ui.js';
import { TAGS, songMeta } from './common.js';

const ui = { q: '', tag: 'All' };

// Sort order, remembered on this device only (the iPad can stay on Recently Added while the phone stays on Title).
const SORTS = [['title', 'Title (A–Z)', 'Title'], ['artist', 'Artist (A–Z)', 'Artist'], ['new', 'Recently Added', 'Newest First'], ['old', 'Oldest First', 'Oldest First']];
const getSort = () => { try { const v = localStorage.getItem('bp-sort'); return SORTS.some(x => x[0] === v) ? v : 'title'; } catch (e) { return 'title'; } };
const setSort = v => { try { localStorage.setItem('bp-sort', v); } catch (e) { /* private mode */ } };
const noThe = t => (t || '').replace(/^the\s+/i, '');
const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
// Date added: when the song was first created (it travels with the song, so both devices agree).
const added = s => s.createdAt || s.updatedAt || '';
function sortSongs(list, sort) {
  if (sort === 'artist') return list.sort((a, b) => cmp(noThe(a.artist || (a.tags?.includes('Original') ? 'Original' : '')), noThe(b.artist || (b.tags?.includes('Original') ? 'Original' : ''))) || cmp(noThe(a.title), noThe(b.title)));
  if (sort === 'new') return list.sort((a, b) => (added(b) > added(a) ? 1 : added(b) < added(a) ? -1 : 0));
  if (sort === 'old') return list.sort((a, b) => (added(a) > added(b) ? 1 : added(a) < added(b) ? -1 : 0));
  return list.sort((a, b) => cmp(noThe(a.title), noThe(b.title)));
}

export async function render(root) {
  const [songs, sets] = await Promise.all([db.getAll('songs'), db.getAll('setlists')]);
  const today = todayISO();
  const next = sets.filter(s => (s.date || '') >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];

  root.innerHTML = `
    <div class="view">
      <div class="navbar">
        <a class="nb" href="#/backup" aria-label="Settings and backup">${icon.gear}</a>
        <span class="spacer"></span>
        <button class="nb" id="add" aria-label="Add a song">${icon.plus}</button>
      </div>
      <div class="scroll" id="sc"><div class="libcol">
        <h1 class="largetitle">Songs</h1>
        <label class="search">${icon.search}<span class="sr">Search songs</span><input id="q" type="search" placeholder="Search songs or artists" value="${esc(ui.q)}" autocomplete="off" autocorrect="off"></label>
        <div class="chips" id="chips"></div>
        ${next && isTablet() ? `<a class="upnext" href="#/set/${esc(next.id)}"><div class="datebox"><small>${esc(fmtDate(next.date, { month: 'short' }).toUpperCase())}</small><b>${esc(fmtDate(next.date, { day: 'numeric' }))}</b></div><div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600;color:var(--secondary)">UP NEXT</div><div style="font-size:19px;font-weight:600">${esc(next.name)}</div><div style="font-size:15px;color:var(--secondary)">${(next.songIds || []).length} songs</div></div><span class="chip on small">Open</span></a>` : ''}
        <div id="list"></div>
      </div></div>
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
    const sort = getSort();
    sortSongs(shown, sort);
    const label = SORTS.find(x => x[0] === sort)[2];
    const who = s => s.artist || (s.tags?.includes('Original') ? 'Original' : '');
    const lines = s => {
      if (sort === 'artist') return [who(s) || 'No artist', [s.title || 'Untitled', s.capo ? `Capo ${s.capo}` : ''].filter(Boolean).join(' · ')];
      if (sort === 'new' || sort === 'old') return [s.title || 'Untitled', [who(s), added(s) ? 'Added ' + fmtDate(added(s), { month: 'short', day: 'numeric' }) : ''].filter(Boolean).join(' · ')];
      return [s.title || 'Untitled', songMeta(s)];
    };
    list.innerHTML = `<div class="listbar"><span>${shown.length} ${shown.length === 1 ? 'song' : 'songs'}</span><button id="sortbtn" aria-haspopup="dialog">Sort: ${esc(label)}<svg width="11" height="7" viewBox="0 0 11 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l4.5 4.5L10 1"/></svg></button></div>
      <ul class="list">${shown.map(s => { const [l1, l2] = lines(s); return `
        <li><a class="row" href="#/song/${esc(s.id)}"><span class="body">
          <span class="grow"><span class="t" style="display:block">${esc(l1)}</span><span class="s" style="display:block">${esc(l2)}</span></span>
          ${s.favorite ? `<span style="color:var(--tint)" role="img" aria-label="Favorite">${icon.heartFill}</span>` : ''}
          ${(s.tags || []).filter(t => t === 'Learning' || t === 'Gig-ready').map(t => `<span class="meta">${t}</span>`).join('')}
          ${icon.chev}</span></a></li>`; }).join('')}</ul>`;
  }
  draw();

  list.addEventListener('click', e => {
    if (!e.target.closest('#sortbtn')) return;
    const cur = getSort();
    const sh = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Sort Songs</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div>
      <div class="group">${SORTS.map(([k, l]) => `<button class="row" data-sort="${k}" role="menuitemradio" aria-checked="${k === cur}"><span class="body"><span class="grow t">${l}</span>${k === cur ? `<svg width="16" height="12" viewBox="0 0 14 11" fill="none" stroke="var(--tint)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 5.5 5 9l7.5-7.5"/></svg>` : ''}</span></button>`).join('')}</div><div style="height:16px"></div>`);
    sh.el.addEventListener('click', ev => { const b = ev.target.closest('[data-sort]'); if (!b) return; setSort(b.dataset.sort); sh.close(); draw(); });
  });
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
