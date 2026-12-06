// My Chords: every shape in Jeff's chord library (voicings.json), with diagrams, grouped by
// root A–G. Viewing only for now; new shapes are added by Claude to voicings.json.
import { esc, icon } from '../ui.js';
import { libraryEntries, diagramSVG, chordLibrary } from '../voicings.js';
import { parseChord, tuningLabel } from '../theory.js';
import { strum } from '../pluck.js';

const ROOTS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

export async function render(root) {
  const all = libraryEntries();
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
      <span class="cc-frets">${esc(fretText(v.frets))}</span>
      ${v.label ? `<span class="cc-tag">${esc(v.label)}</span>` : ''}
      ${v.tuning ? `<span class="cc-tag">${esc(tuningLabel(v.tuning))} tuning</span>` : ''}
      ${v.song ? `<span class="cc-tag">${esc(v.song)} only</span>` : (v.songs && v.songs.length ? `<span class="cc-tag">${esc(v.songs.join(', '))}</span>` : '')}
    </button>`;
  const sections = [...groups.entries(), ['Other', other]].filter(([, l]) => l.length);
  root.innerHTML = `<div class="view grouped" id="v">
    <div class="navbar"><a class="nb" href="#/backup">${icon.back}<span>Backup</span></a><div class="title">My Chords</div><span style="width:70px"></span></div>
    <div class="jump">${sections.map(([r]) => `<a href="#c-${r}" data-jump="${r}">${r}</a>`).join('')}</div>
    ${chordLibrary() === 'jeff' ? '' : `<div class="group-f" style="padding-top:4px">Chord shapes is set to Built-in Only, so songs aren't using these right now.</div>`}
    ${sections.map(([r, l]) => `<div class="group-h" id="c-${r}">${r}</div><div class="chordgrid">${l.map(card).join('')}</div>`).join('')}
    <div class="group-f" style="padding:18px 20px 40px">${all.length} shapes. Frets run low E to high E. Tap a chord to hear it. To add shapes, send them to Claude and they show up here the next time you open the app online.</div>
  </div>`;
  const v = root.querySelector('#v');
  v.addEventListener('click', e => {
    const j = e.target.closest('[data-jump]');
    if (j) { e.preventDefault(); root.querySelector('#c-' + j.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const c = e.target.closest('[data-i]');
    if (c) { const it = all[Number(c.dataset.i)]; strum(it.frets, { tuning: it.tuning || 'Standard' }); c.classList.add('played'); setTimeout(() => c.classList.remove('played'), 250); }
  });
}
