// Set lists: upcoming sets and a dated archive of what you played.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon, fmtDate, todayISO } from '../ui.js';

export async function render(root) {
  const sets = await db.getAll('setlists');
  const today = todayISO();
  const up = sets.filter(s => (s.date || '') >= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  const past = sets.filter(s => (s.date || '') < today).sort((a, b) => (a.date > b.date ? -1 : 1));
  const row = (s, isPast) => `<a class="row" href="#/set/${esc(s.id)}" style="min-height:68px"><span class="datebox${isPast ? ' past' : ''}"><small>${esc(fmtDate(s.date, { month: 'short' }).toUpperCase())}</small><b>${esc(fmtDate(s.date, { day: 'numeric' }))}</b></span><span class="body"><span class="grow"><span class="t" style="display:block">${esc(s.name || 'Untitled Set')}</span><span class="s" style="display:block">${esc(fmtDate(s.date, isPast ? { year: 'numeric' } : { weekday: 'long' }))} · ${(s.songIds || []).length} ${(s.songIds || []).length === 1 ? 'song' : 'songs'}</span></span>${icon.chev}</span></a>`;
  root.innerHTML = `
    <div class="view grouped" id="v">
      <div class="navbar"><span class="spacer"></span><button class="nb" id="new" aria-label="New set list">${icon.plus}</button></div>
      <div class="scroll">
        <h1 class="largetitle">Set Lists</h1>
        ${!sets.length ? `<div class="empty"><h2>No set lists yet</h2>Build a set for your next gig or open mic. Each set keeps its date, so you can look back at what you played.<br><br><button class="btn" id="new2">New Set List</button></div>` : ''}
        ${up.length ? `<div class="group-h">Upcoming</div><div class="group">${up.map(s => row(s, false)).join('')}</div>` : ''}
        ${past.length ? `<div class="group-h">Played · Archive</div><div class="group">${past.map(s => row(s, true)).join('')}</div><div class="group-f">Sets move here after their date. Open one to see what you played, or duplicate it for a new gig.</div>` : ''}
      </div>
    </div>`;
  const create = async () => {
    // iOS only opens the keyboard for focus that starts inside the tap itself, so focus a
    // stand-in field now; the set's name field takes the focus over once it appears.
    const proxy = document.createElement('input');
    proxy.id = 'kbproxy'; proxy.setAttribute('aria-hidden', 'true');
    proxy.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0';
    document.body.append(proxy); proxy.focus();
    setTimeout(() => proxy.remove(), 3000);
    const t = db.now();
    const s = { id: db.uid(), name: 'New Set', date: today, songIds: [], createdAt: t, updatedAt: t };
    await db.put('setlists', s);
    go(`#/set/${s.id}?new=1`);
  };
  root.querySelector('#new').addEventListener('click', create);
  const n2 = root.querySelector('#new2'); if (n2) n2.addEventListener('click', create);
}
