// Backup and settings: export the library, import a file, appearance, speed step.
import * as db from '../db.js';
import { go, state, applyTheme, APP_VERSION } from '../app.js';
import { esc, icon, toast, fmtDate } from '../ui.js';
import { buildExport, fileName, parseFile, deviceName, sendFile } from '../backup.js';
import { chordLibrary, setChordLibrary, libraryEntries } from '../voicings.js';
import { moveAllShapes } from '../songshapes.js';

export async function render(root) {
  const [songs, sets, lastExport, theme, step] = await Promise.all([
    db.getAll('songs'), db.getAll('setlists'), db.getSetting('lastExport', null), db.getSetting('theme', 'auto'), db.getSetting('speedStep', 5)
  ]);
  const dev = deviceName();
  const devLabel = dev === 'browser' ? 'this device' : 'this ' + dev;
  root.innerHTML = `
    <div class="view grouped" id="v">
      <div class="navbar"><a class="nb" href="#/songs">${icon.back}<span>Songs</span></a></div>
      <div class="scroll" style="padding-bottom:40px">
        <h1 class="largetitle">Backup</h1>
        <div class="subtitle">Move songs between your iPhone and iPad, and keep a safety copy.</div>
        <div class="group-h">${esc(devLabel)}</div>
        <div class="group">
          <div class="field"><span class="k">Songs</span><span style="flex:1;text-align:right;color:var(--secondary)">${songs.length}</span></div>
          <div class="field"><span class="k">Set lists</span><span style="flex:1;text-align:right;color:var(--secondary)">${sets.length}</span></div>
          <div class="field"><span class="k">Last export</span><span style="flex:1;text-align:right;color:var(--secondary)">${lastExport ? esc(fmtDate(lastExport, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : 'Never'}</span></div>
        </div>
        <div class="group-h">Export</div>
        <div class="group" style="padding:16px">
          <div style="font-size:15px;line-height:1.4;margin-bottom:12px">Saves every song, set list and setting (keys, capo, chord shapes) in one file. Then AirDrop it to your other device or save it to iCloud Drive. Zoom and scroll speed stay with each device.</div>
          <button class="btn block" id="export"${songs.length ? '' : ' disabled'}>Export Library…</button>
        </div>
        <div class="group-h">Import</div>
        <div class="group"><label class="row" style="cursor:pointer"><span class="body"><span class="grow t" style="color:var(--tint)">Import from File…</span>${icon.chev}</span><input type="file" id="file" accept="application/json,.json,.backpocket" class="sr"></label></div>
        <div class="group-f">Pick a Back Pocket file from Files, iCloud Drive or Downloads. You’ll see what’s in it before anything changes.</div>
        <div class="warnbox">${icon.warn}<div>Songs are stored only on ${esc(devLabel)}. Removing Back Pocket from your Home Screen deletes them, so export regularly.</div></div>
        <div class="group-h">Appearance</div>
        <div style="padding:0 16px"><div class="seg" role="group" aria-label="Appearance">${['auto', 'light', 'dark'].map(t => `<button data-thm="${t}" class="${theme === t ? 'on' : ''}">${t === 'auto' ? 'Match Phone' : t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
        <div class="group-h">Chords</div>
        <div class="group"><a class="row" href="#/chords"><span class="body"><span class="grow t">My Chords</span><span class="d">${libraryEntries().length}</span>${icon.chev}</span></a></div>
        <div class="group-h">Chord shapes</div>
        <div style="padding:0 16px"><div class="seg" role="group" aria-label="Chord shapes">${[['jeff', "Jeff's Library"], ['builtin', 'Built-in Only']].map(([k, l]) => `<button data-lib="${k}" class="${chordLibrary() === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="group-f">Jeff's Library puts Jeff's own voicings first in every chord diagram. Built-in Only shows standard shapes.</div>
        <div class="group-h">Scroll speed step</div>
        <div style="padding:0 16px"><div class="seg" role="group" aria-label="Scroll speed step">${[5, 10].map(s => `<button data-step="${s}" class="${step === s ? 'on' : ''}">${s}% per tap</button>`).join('')}</div></div>
        <div class="group-f">Used by the + and − buttons and the stage-mode tap zones.</div>
        <div class="group-f" style="text-align:center;padding-top:30px">Back Pocket ${APP_VERSION}</div>
      </div>
    </div>`;
  const v = root.querySelector('#v');

  v.addEventListener('click', async e => {
    const th = e.target.closest("[data-thm]");
    if (th) { await db.setSetting('theme', th.dataset.thm); applyTheme(th.dataset.thm); v.querySelectorAll("[data-thm]").forEach(b => b.classList.toggle('on', b === th)); return; }
    const lb = e.target.closest('[data-lib]');
    if (lb) { setChordLibrary(lb.dataset.lib); await db.setSetting('chordLib', lb.dataset.lib); try { await moveAllShapes(); } catch (err) { /* picks stay as they are */ } v.querySelectorAll('[data-lib]').forEach(b => b.classList.toggle('on', b === lb)); toast(lb.dataset.lib === 'jeff' ? "Using Jeff's chord library" : 'Using built-in chord shapes'); return; }
    const st = e.target.closest('[data-step]');
    if (st) { await db.setSetting('speedStep', Number(st.dataset.step)); v.querySelectorAll('[data-step]').forEach(b => b.classList.toggle('on', b === st)); return; }
    if (e.target.closest('#export')) {
      try {
        if (!(await sendFile(await buildExport(), fileName(), 'Back Pocket Library'))) return; // they closed the share sheet
        await db.setSetting('lastExport', db.now());
        toast('Library exported');
        render(root);
      } catch (err) {
        toast('Export didn’t finish. Try again.');
      }
    }
  });
  v.querySelector('#file').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    try {
      const data = parseFile(await f.text());
      state.pendingImport = { data, name: f.name };
      go('#/import');
    } catch (err) { toast(err.message); }
    e.target.value = '';
  });
}
