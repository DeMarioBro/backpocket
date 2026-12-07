// Back Pocket — part of the song view (views/song.js). Each sheet gets the song view's context:
//   ctx.song (the current song, always fresh), ctx.save(patch) for playback settings,
//   ctx.saveContent(patch) for edits, ctx.drawHead(), ctx.drawBody(), ctx.body (the song's element).
import { esc, icon, sheet, toast } from '../../ui.js';
import { tuningLabel, parseTuning, tuningString, TUNING_PRESETS, stringName, shiftNote } from '../../theory.js';
import { tuningShift } from '../../voicings.js';
import { songPitch, capoOptions, keyChoices } from '../../pitch.js';

// Tuning: presets or string by string.
export function openTuning(ctx) {
  let notes = parseTuning(ctx.song.tuning) || parseTuning('Standard');
  const sh = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Tuning</h3><button class="nb strong" id="tdone">Done</button></div><div class="sheet-b" id="tb"></div>`);
  const draw = () => {
    const cur = notes.join(' ');
    sh.el.querySelector('#tb').innerHTML = `
      <div class="chips" style="padding:0 0 12px;flex-wrap:wrap">${TUNING_PRESETS.map(([n, v]) => `<button class="chip small${v === cur ? ' on' : ''}" data-preset="${esc(v)}">${esc(n)}</button>`).join('')}</div>
      <div class="group" style="margin:0">${notes.map((n, i) => `<div class="field"><span class="k">${esc(stringName(5 - i))}</span><b style="flex:1;text-align:right;font-family:var(--mono)">${esc(notes[5 - i])}</b><span class="stepper"><button data-str="${5 - i}" data-d="-1" aria-label="Tune ${esc(stringName(5 - i))} down">−</button><i></i><button data-str="${5 - i}" data-d="1" aria-label="Tune ${esc(stringName(5 - i))} up">+</button></span></div>`).join('')}</div>
      <div class="group-f" style="padding-left:4px">${esc(tuningLabel(cur))} · low to high: ${esc(cur)}. ${tuningShift(cur) !== null ? `Chord diagrams show the shapes as written; everything sounds ${tuningShift(cur) < 0 ? 'lower' : 'higher'}.` : 'Chord diagrams follow this tuning.'}</div>`;
  };
  draw();
  sh.el.addEventListener('click', async e => {
    const p = e.target.closest('[data-preset]'); if (p) { notes = p.dataset.preset.split(' '); draw(); return; }
    const b = e.target.closest('[data-str]'); if (b) { const i = Number(b.dataset.str); notes[i] = shiftNote(notes[i], Number(b.dataset.d)); draw(); return; }
    if (e.target.closest('#tdone')) { sh.close(); await ctx.saveContent({ tuning: tuningString(notes) }); ctx.drawHead(); }
  });
}

// Sounds like: pick the key you want to hear (to suit your voice, or the band), then one of the
// ways to get there. Choosing one sets capo and transpose together; the key as written stays.
export function openKeyPicker(ctx) {
  let want = songPitch(ctx.song).sound;
  if (!want) return;
  const sh = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Sounds like</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div><div class="sheet-b" id="kb"></div>`);
  const draw = () => {
    const opts = capoOptions(ctx.song, want);
    sh.el.querySelector('#kb').innerHTML = `
      <div class="chips keychips" style="padding:0 0 12px;flex-wrap:wrap" role="group" aria-label="Key to hear">${keyChoices(ctx.song).map(k => `<button class="chip small${k === want ? ' on' : ''}" data-want="${esc(k)}">${esc(k)}</button>`).join('')}</div>
      <div class="group" style="margin:0">${opts.map((o, i) => `<button class="field" data-opt="${i}" style="width:100%;text-align:left"><span style="flex:1">${o.capo ? `Capo ${o.capo}` : 'No capo'} · <b>${esc(o.shapes)}</b> shapes</span>${o.current ? '<span style="color:var(--secondary)">Now</span>' : ''}</button>`).join('')}</div>
      <div class="group-f" style="padding-left:4px">Easiest shapes first. Choosing one sets the capo and transpose; the key as written stays ${esc(ctx.song.key)}.${songPitch(ctx.song).shift ? ` Includes the ${esc(tuningLabel(ctx.song.tuning).toLowerCase())} tuning.` : ''}</div>`;
    sh.el._opts = opts;
  };
  draw();
  sh.el.addEventListener('click', async e => {
    const w = e.target.closest('[data-want]'); if (w) { want = w.dataset.want; draw(); return; }
    const b = e.target.closest('[data-opt]'); if (!b) return;
    const o = sh.el._opts[Number(b.dataset.opt)];
    sh.close();
    await ctx.save({ capo: o.capo, transpose: o.transpose }); ctx.drawHead(); ctx.drawBody();
    toast(`${o.capo ? `Capo ${o.capo}` : 'No capo'} · ${o.shapes} shapes · sounds like ${want}`);
  });
}
