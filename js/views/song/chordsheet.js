// Back Pocket — part of the song view (views/song.js). Each sheet gets the song view's context:
//   ctx.song (the current song, always fresh), ctx.save(patch) for playback settings,
//   ctx.saveContent(patch) for edits, ctx.drawHead(), ctx.drawBody(), ctx.body (the song's element).
import { esc, icon, sheet, toast } from '../../ui.js';
import { isStandardTuning, tuningLabel } from '../../theory.js';
import { songVoicings, pickIndex, diagramSVG, tuningShift } from '../../voicings.js';
import { strum } from '../../pluck.js';

// Chord shapes sheet. A shape can be picked for one spot (the nth time this chord
// appears) or for every time it appears in the song. Picks are saved by fret
// pattern, so they survive changes to the order of shapes in voicings.json.
// From the chord strip (all = true) a pick always covers the whole song. Spots that have
// their own shape are never replaced without asking.
export function openChord(ctx, name, n = 0, all = false) {
  const vs = songVoicings(ctx.song, name);
  const fk = v => v.frets.join(',');
  const slot = name + '|' + n, prefix = name + '|';
  const find = v => pickIndex(vs, v);
  const everyIdx = () => Math.max(0, find((ctx.song.voicings || {})[name]));
  const hereIdx = () => { if (all) return everyIdx(); const k = find((ctx.song.voicingAt || {})[slot]); return k >= 0 ? k : everyIdx(); };
  const overrides = () => Object.keys(ctx.song.voicingAt || {}).filter(k => k.startsWith(prefix));
  // Section-wide picks: the spot's section type ("Verse 1" -> Verse), and every spot of this
  // chord in a section of that type (all the verses, say), so a shape can cover just those.
  const secType = el => { const nm = el && el.closest('.sec')?.querySelector('.sec-name'); let t = nm ? nm.textContent.trim() : ''; for (let k = 0; k < 3; k++) t = t.replace(/\s*(\(.*\)|x\s*\d+|\d+\s*x|\d+|[:\-–])\s*$/i, '').trim(); return t; };
  const spotEl = all ? null : ctx.body.querySelector(`.ch[data-chord="${CSS.escape(name)}"][data-n="${n}"]:not([data-all])`);
  const sType = secType(spotEl);
  const typeSlots = () => sType ? [...body.querySelectorAll('.ch[data-chord]:not([data-all])')].filter(b => b.dataset.chord === name && secType(b).toLowerCase() === sType.toLowerCase()).map(b => name + '|' + b.dataset.n) : [];
  const typeSecs = () => new Set([...body.querySelectorAll('.sec')].filter(sec => secType(sec.querySelector('.sec-name')).toLowerCase() === sType.toLowerCase() && [...sec.querySelectorAll('.ch[data-chord]')].some(b => b.dataset.chord === name))).size;
  const differ = () => overrides().filter(k => find(ctx.song.voicingAt[k]) !== i);
  let ask = false, i = Math.min(hereIdx(), Math.max(0, vs.length - 1));
  const cs = getComputedStyle(document.documentElement);
  const colors = { ink: cs.getPropertyValue('--label').trim(), grid: cs.getPropertyValue('--grid').trim(), dot: cs.getPropertyValue('--chord').trim(), muted: cs.getPropertyValue('--secondary').trim() };
  const s = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>${esc(name)}</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div><div class="sheet-b chordsheet" id="cs"></div>`);
  const drawSheet = () => {
    const cont = s.el.querySelector('#cs');
    if (!vs.length) { cont.innerHTML = `<div class="empty" style="padding:24px">No shape for ${esc(name)} yet.</div>`; return; }
    const here = hereIdx() === i;
    const d = differ().length, every = everyIdx() === i && !d;
    const spots = d === 1 ? '1 spot' : `${d} spots`;
    const everyBtns = ask
      ? `<div class="warnbox">${spots} in this song ${d === 1 ? 'has' : 'have'} ${d === 1 ? 'its' : 'their'} own ${esc(name)} shape.</div>
         <button class="btn block" data-keep>Keep ${d === 1 ? 'That Spot' : 'Those Spots'}</button>
         <button class="btn block secondary" data-replace style="margin-top:8px">Replace All ${esc(name)}</button>`
      : `<button class="btn block secondary" data-every style="margin-top:8px" ${every ? 'disabled' : ''}>${every ? `✓ Every ${esc(name)} Uses This` : (everyIdx() === i && d ? `Every ${esc(name)} but ${spots} Uses This` : `Use for Every ${esc(name)} in This Song`)}</button>`;
    cont.innerHTML = `
      <div class="dia"><button class="round" data-v="-1" aria-label="Previous shape"${vs.length < 2 ? ' disabled' : ''}>‹</button>${diagramSVG(vs[i].frets, colors)}<button class="round" data-v="1" aria-label="Next shape"${vs.length < 2 ? ' disabled' : ''}>›</button></div>
      <div class="dots">${vs.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('')}</div>
      <div class="vlabel">${esc(vs[i].label || `Shape ${i + 1} of ${vs.length}`)}</div>
      <button class="hear" data-hear aria-label="Hear this shape">${icon.play}<span>Hear it</span></button>
      ${all ? '' : `<button class="btn block ${here ? 'secondary' : ''}" data-here ${here ? 'disabled' : ''}>${here ? '✓ Used Here' : 'Use Here'}</button>`}
      ${!all && sType && typeSecs() > 1 ? (() => { const done = typeSlots().every(k => { const v = (ctx.song.voicingAt || {})[k], idx = v != null ? find(v) : -1; return (idx >= 0 ? idx : everyIdx()) === i; }); return `<button class="btn block secondary" data-type style="margin-top:8px" ${done ? 'disabled' : ''}>${done ? `✓ Every ${esc(sType)} Uses This` : `Use in Every ${esc(sType)}`}</button>`; })() : ''}
      ${everyBtns}
      ${ctx.song.capo ? `<div class="vlabel" style="margin-top:10px">The shape you play with capo ${ctx.song.capo}</div>` : ''}
      ${isStandardTuning(ctx.song.tuning) ? '' : (vs[i].tuned ? `<div class="vlabel" style="margin-top:6px">Shape for this song's tuning (${esc(tuningLabel(ctx.song.tuning))}).</div>` : (tuningShift(ctx.song.tuning) !== null ? `<div class="vlabel" style="margin-top:6px">Shape as written. In ${esc(tuningLabel(ctx.song.tuning))} it sounds ${Math.abs(tuningShift(ctx.song.tuning)) === 1 ? 'a half step' : Math.abs(tuningShift(ctx.song.tuning)) === 2 ? 'a whole step' : Math.abs(tuningShift(ctx.song.tuning)) + ' half steps'} ${tuningShift(ctx.song.tuning) < 0 ? 'lower' : 'higher'}.</div>` : `<div class="vlabel" style="margin-top:6px">Shown in standard tuning. This song uses ${esc(tuningLabel(ctx.song.tuning))}.</div>`))}`;
  };
  drawSheet();
  s.el.addEventListener('click', async e => {
    const v = e.target.closest('[data-v]');
    if (v) { i = (i + Number(v.dataset.v) + vs.length) % vs.length; ask = false; drawSheet(); return; }
    if (e.target.closest('[data-hear]')) { hear(ctx, vs[i].frets); return; }
    if (e.target.closest('[data-here]')) {
      const at = { ...(ctx.song.voicingAt || {}) };
      if (i === everyIdx()) delete at[slot]; else at[slot] = fk(vs[i]);
      await ctx.save({ voicingAt: at }); ctx.drawBody(); drawSheet(); return;
    }
    if (e.target.closest('[data-type]')) {
      const at = { ...(ctx.song.voicingAt || {}) };
      for (const k of typeSlots()) { if (i === everyIdx()) delete at[k]; else at[k] = fk(vs[i]); }
      await ctx.save({ voicingAt: at }); ctx.drawBody(); drawSheet(); toast(`Every ${sType} uses this ${name}`); return;
    }
    const keep = e.target.closest('[data-keep]'), replace = e.target.closest('[data-replace]');
    if (e.target.closest('[data-every]') && differ().length) { ask = true; drawSheet(); return; }
    if (e.target.closest('[data-every]') || keep || replace) {
      const at = { ...(ctx.song.voicingAt || {}) };
      const others = new Set(keep ? differ() : []);
      for (const k of overrides()) if (!others.has(k)) delete at[k];
      ask = false;
      await ctx.save({ voicings: { ...(ctx.song.voicings || {}), [name]: fk(vs[i]) }, voicingAt: at }); ctx.drawBody(); drawSheet();
      if (replace) toast(`Every ${name} uses this shape`);
    }
  });
}

export function hear(ctx, frets) {
  if (!strum(frets, { tuning: ctx.song.tuning, capo: ctx.song.capo || 0 })) toast('This device can\'t play sounds here');
}
