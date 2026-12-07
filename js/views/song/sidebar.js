// Back Pocket — part of the song view (views/song.js): the iPad landscape sidebar, a song list
// beside the song (all songs, or the current set list).
import * as db from '../../db.js';
import { esc, icon } from '../../ui.js';
import { songMeta, byTitle } from '../common.js';

export async function drawSidebar(sb, { song, set, setIds, setIdx, mode }) {
  if (!sb) return;
  const all = (await db.getAll('songs')).sort(byTitle);
  const byId = new Map(all.map(s => [s.id, s]));
  const rows = mode === 'set' && set
    ? setIds.map((sid, i) => ({ s: byId.get(sid), i })).filter(r => r.s)
    : all.map(s => ({ s }));
  sb.innerHTML = `<div class="sbhead"><h2>Back Pocket</h2>
    ${set ? `<div class="seg" role="group"><button class="${mode === 'songs' ? 'on' : ''}" data-sbmode="songs">Songs</button><button class="${mode === 'set' ? 'on' : ''}" data-sbmode="set">${esc(set.name || 'Set')}</button></div>` : `<a class="nb" href="#/songs" style="padding:0">${icon.back}<span>All Songs</span></a>`}</div>
    <div class="scroll" style="padding-bottom:20px">${rows.map(({ s, i }) => {
      const on = s.id === song.id && (i === undefined || i === setIdx);
      const href = i !== undefined ? `#/song/${s.id}?set=${set.id}&i=${i}` : (set ? `#/song/${s.id}?set=${set.id}` : `#/song/${s.id}`);
      return `<button class="sbrow${on ? ' on' : ''}" data-song="${esc(href)}" style="width:calc(100% - 20px);text-align:left">${i !== undefined ? `<span class="n">${i + 1}</span>` : ''}<span class="grow"><span class="t" style="display:block">${esc(s.title || 'Untitled')}</span><span class="s" style="display:block">${esc(songMeta(s))}</span></span>${s.favorite && i === undefined ? `<span style="color:${on ? '#fff' : 'var(--tint)'}">${icon.heartFill}</span>` : ''}</button>`;
    }).join('')}</div>`;
  const cur = sb.querySelector('.sbrow.on'); if (cur) cur.scrollIntoView({ block: 'center' });
}
