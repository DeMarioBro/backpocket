// My Chords: every shape in Jeff's chord library (voicings.json), with diagrams, grouped by
// root A–G. Viewing only for now; new shapes are added by Claude to voicings.json.
import { esc, icon } from '../ui.js';
import * as db from '../db.js';
import { libraryEntries, diagramSVG, chordLibrary } from '../voicings.js';
import { parseChord, tuningLabel } from '../theory.js';
import { strum } from '../pluck.js';

const ROOTS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

export async function render(root) {
  const all = libraryEntries();
  // Which songs on this device use each shape, from the songs' own picks (so a renamed song
  // still shows up, and a song only counts once it actually uses the shape).
  const songs = await db.getAll('songs').catch(() => []);
  const usedBy = v => {
    const names = new Set([v.name, ...(v.aliases || [])]), f = v.frets.map(x => String(x)).join(',');
    const uses = s => Object.entries(s.voicings || {}).some(([k, p]) => names.has(k) && p === f)
      || Object.entries(s.voicingAt || {}).some(([k, p]) => names.has(k.slice(0, k.lastIndexOf('|'))) && p === f);
    const t = songs.filter(uses).map(s => s.title || 'Untitled').sort((a, b) => a.localeCompare(b));
    return t.length > 3 ? t.slice(0, 3).join(', ') + ` +${t.length - 3}` : t.join(', ');
  };
  const groups = new Map(ROOTS.map(r => [r, []]));
  const other = [];
  all.forEach((v, i) => {
    const p = parseChord(v.name);
    const letter = p ? p.root[0].toUpperCase() : '';
    (groups.get(letter) || other).push({ ...v, i });
  });
  for (const list of groups.values()) list.sort((a, b) => a.name.localeCompare(b.name) || a.i - b.i);
  const cs = getComputedStyle(document.documentElement);
  const colors = { ink: cs.getPropertyValue('--label').trim(), grid: cs.getPropertyValue('--grid').trim(), dot: cs.getPropertyValue('--chord').trim(), muted: cs.getPropertyValue('--secondary').trim() };
  const fretText = f => f.map(x => String(x)).join(' ');
  const card = v => `
    <button class="chordcard" data-i="${v.i}" aria-label="${esc(v.name)}, ${esc(fretText(v.frets))}. Tap to hear it">
      <span class="cc-name">${esc(v.name)}</span>
      ${diagramSVG(v.frets, colors)}
      ${v.label ? `<span class="cc-tag">${esc(v.label)}</span>` : ''}
      ${v.tuning ? `<span class="cc-tag">${esc(tuningLabel(v.tuning))} tuning</span>` : ''}
      ${(u => (u ? `<span class="cc-tag">${esc(u)}</span>` : ''))(usedBy(v))}
    </button>`;
  const sections = [...groups.entries(), ['Other', other]].filter(([, l]) => l.length);
  // One root at a time, like tabs. Remembers the last one picked.
  let cur = (() => { try { return sessionStorage.getItem('bp-chordtab'); } catch (e) { return null; } })();
  if (!sections.some(([r]) => r === cur)) cur = sections.length ? sections[0][0] : '';
  root.innerHTML = `<div class="view grouped" id="v">
    <div class="navbar"><a class="nb" href="#/backup">${icon.back}<span>Backup</span></a><div class="title">My Chords</div><span style="width:70px"></span></div>
    <div class="jump" role="tablist">${sections.map(([r]) => `<button role="tab" data-tab="${r}">${r}</button>`).join('')}</div>
    <div class="scroll" id="sc"></div>
  </div>`;
  const sc = root.querySelector('#sc');
  const draw = () => {
    root.querySelectorAll('[data-tab]').forEach(b => { const on = b.dataset.tab === cur; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const list = (sections.find(([r]) => r === cur) || [, []])[1];
    sc.innerHTML = `${chordLibrary() === 'jeff' ? '' : `<div class="group-f" style="padding-top:4px">Chord shapes is set to Built-in Only, so songs aren't using these right now.</div>`}
      <div class="chordgrid">${list.map(card).join('')}</div>
      <div class="group-f" style="padding:18px 20px 40px">${all.length} shapes in all. Tap a chord to hear it. To add shapes, send them to Claude; they show up here the next time you open the app online.</div>`;
    sc.scrollTop = 0;
  };
  draw();
  root.querySelector('#v').addEventListener('click', e => {
    const t = e.target.closest('[data-tab]');
    if (t) { cur = t.dataset.tab; try { sessionStorage.setItem('bp-chordtab', cur); } catch (err) { /* private mode */ } draw(); return; }
    const c = e.target.closest('[data-i]');
    if (c) { const it = all[Number(c.dataset.i)]; strum(it.frets, { tuning: it.tuning || 'Standard' }); c.classList.add('played'); setTimeout(() => c.classList.remove('played'), 250); }
  });
}
