// Back Pocket — part of the song view (views/song.js). Each sheet gets the song view's context:
//   ctx.song (the current song, always fresh), ctx.save(patch) for playback settings,
//   ctx.saveContent(patch) for edits, ctx.drawHead(), ctx.drawBody(), ctx.body (the song's element).
import { esc, icon, sheet, toast } from '../../ui.js';
import { songVoicings, diagramSVG } from '../../voicings.js';
import { substitutions, swapChord } from '../../subs.js';
import { hear } from './chordsheet.js';

// Long-press a chord: try other chords in its place (songwriting mode). Swapping rewrites
// the song itself, so it goes into Version History, and Undo is right there in the sheet.
// From the chord strip (all = true) a swap covers the whole song. Spots with their own
// shape are swapped only if you say so.
export function openSubs(ctx, name, n, all = false) {
  const cands = substitutions(name, ctx.song.tuning);
  const total = Array.from(ctx.body.querySelectorAll('.ch[data-chord]:not([data-all])')).filter(b => b.dataset.chord === name).length;
  const ownSpots = () => Object.keys(ctx.song.voicingAt || {}).filter(k => k.startsWith(name + '|')).map(k => Number(k.slice(name.length + 1)));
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
    const vs = songVoicings(ctx.song, pick); vi = Math.min(vi, vs.length - 1);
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
    const prev = { body: ctx.song.body, voicingAt: ctx.song.voicingAt || {} };
    const r = swapChord(ctx.song, name, which, pick);
    await ctx.save({ voicingAt: r.voicingAt });
    await ctx.saveContent({ body: r.body });
    undo = { prev, to: pick, count: r.count };
    ctx.drawBody(); ctx.drawHead(); draw();
  };
  draw();
  sh.el.addEventListener('click', async e => {
    const c = e.target.closest('[data-sub]'); if (c) { pick = c.dataset.sub; vi = 0; ask = false; draw(); hear(ctx, songVoicings(ctx.song, pick)[0].frets); return; }
    const v = e.target.closest('[data-sv]'); if (v) { const vs = songVoicings(ctx.song, pick); vi = (vi + Number(v.dataset.sv) + vs.length) % vs.length; draw(); return; }
    if (e.target.closest('[data-hearsub]')) { hear(ctx, songVoicings(ctx.song, pick)[vi].frets); return; }
    if (e.target.closest('[data-hearorig]')) { const vo = songVoicings(ctx.song, name); if (vo.length) hear(ctx, vo[0].frets); return; }
    if (e.target.closest('[data-swaphere]')) { await doSwap(n); return; }
    if (e.target.closest('[data-swapall]')) { if (ownSpots().length) { ask = true; draw(); return; } await doSwap('all'); return; }
    if (e.target.closest('[data-swapforce]')) { ask = false; await doSwap('all'); return; }
    if (e.target.closest('[data-swapcancel]')) { ask = false; draw(); return; }
    if (e.target.closest('[data-swapskip]')) {
      const own = new Set(ownSpots()); ask = false;
      await doSwap(new Set([...Array(total).keys()].filter(k => !own.has(k)))); return;
    }
    if (e.target.closest('[data-undo]')) { await ctx.save({ voicingAt: undo.prev.voicingAt }); await ctx.saveContent({ body: undo.prev.body }); undo = null; ctx.drawBody(); ctx.drawHead(); sh.close(); toast('Swap undone'); return; }
    if (e.target.closest('[data-close2]')) sh.close();
  });
}
