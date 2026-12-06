// Paste from Ultimate Guitar: paste, review what was read, fix flags, save.
import * as db from '../db.js';
import { go } from '../app.js';
import { esc, icon, toast, sheet } from '../ui.js';
import { UG_SCRIPT, isShortcutData, shortcutToText, shortcutLayout } from '../ugshortcut.js';
import { importText } from '../importer.js';
import { parseKey, keyName } from '../theory.js';
import { serializeBody } from '../chordpro.js';
import { songHTML } from './common.js';

let pending = '';

export async function render(root) {
  let result = null;
  root.innerHTML = `<div class="view grouped" id="v"></div>`;
  const v = root.querySelector('#v');

  function drawPaste() {
    v.innerHTML = `
      <div class="navbar"><span class="spacer"></span></div>
      <div class="scroll">
        <h1 class="largetitle">Paste</h1>
        <div class="subtitle">Open the song on the Ultimate Guitar website, copy everything from the first section to the last line, and paste it here. Text from anywhere else works too.</div>
        <div style="padding:0 16px 12px"><button id="ughelp" style="color:var(--tint);font-size:15px">Can't copy? Send it from Safari with a shortcut ›</button></div>
        <div style="padding:0 16px"><textarea class="raw" id="txt" style="min-height:42vh" placeholder="Paste the song here" spellcheck="false" autocapitalize="off" autocorrect="off">${esc(pending)}</textarea></div>
        <div style="padding:14px 16px 0;display:flex;gap:10px">
          <button class="btn secondary" id="clip" style="flex:1">Paste from Clipboard</button>
          <button class="btn" id="read" style="flex:1">Read Song</button>
        </div>
      </div>`;
    v.querySelector('#txt').addEventListener('input', e => { pending = e.target.value; });
    v.querySelector('#clip').addEventListener('click', async () => {
      try {
        const t = await navigator.clipboard.readText();
        if (!t) { toast('The clipboard is empty'); return; }
        pending = t;
        // From the UG shortcut: it's raw page data, so skip showing it and go straight to the review.
        if (isShortcutData(t)) { v.querySelector('#txt').value = 'Song from the Ultimate Guitar shortcut'; readSong(); }
        else v.querySelector('#txt').value = t;
      }
      catch (e) { toast('Tap and hold in the box, then choose Paste'); }
    });
    v.querySelector('#ughelp').addEventListener('click', shortcutHelp);
    v.querySelector('#read').addEventListener('click', readSong);
  }

  function readSong() {
    if (!pending.trim()) { toast('Paste a song first'); return; }
    let shortcut = null, text = pending;
    if (isShortcutData(pending)) { const c = shortcutToText(pending); shortcut = { raw: pending, source: c.source }; text = c.text; }
    result = importText(text);
    result.shortcut = shortcut;
    if (!result.sections.length) { toast(shortcut ? 'The shortcut found no song on that page' : 'No song found in that text'); return; }
    result.names = result.sections.map(s => s.name);
    drawReview();
  }

  function shortcutHelp() {
    const sh = sheet(`<div class="grabber"></div><div class="sheet-h"><h3>Ultimate Guitar Shortcut</h3><button class="xbtn" data-close aria-label="Close">${icon.x}</button></div>
      <div class="sheet-b" style="font-size:15px;line-height:1.45">
        <div class="group-h" style="padding-left:4px">1 · Allow scripts (once)</div>
        <ol style="margin:0 0 12px;padding-left:22px">
          <li>Open the <b>Settings</b> app › <b>Apps</b> › <b>Shortcuts</b> › <b>Advanced</b>. (Older iOS: Settings › Shortcuts › Advanced.)</li>
          <li>Turn on <b>Allow Running Scripts</b>. Also turn on <b>Allow Sharing Large Amounts of Data</b>.</li>
        </ol>
        <div class="group-h" style="padding-left:4px">2 · Build the shortcut (once)</div>
        <ol style="margin:0 0 12px;padding-left:22px">
          <li>Tap <b>Copy Script</b> below.</li>
          <li>Open the <b>Shortcuts</b> app and tap <b>+</b> (top right). Tap the name at the top and rename it <b>Send to Back Pocket</b>.</li>
          <li>In the search field at the bottom, type <b>Run JavaScript</b> and tap <b>Run JavaScript on Webpage</b>. A grey box with a sample script appears.</li>
          <li>Tap inside the grey box, tap <b>Select All</b>, then <b>Paste</b>. The sample is replaced by the script you copied.</li>
          <li>Search again for <b>Copy to Clipboard</b> and tap it so it sits under the first action.</li>
          <li>Optional, to jump back here afterwards: add <b>Open URLs</b> under it and type <b>webapp://</b> as the URL. (Unofficial iPhone trick; if you have several Home Screen web apps it may open a different one.)</li>
          <li>Tap <b>ⓘ</b> at the bottom. Turn on <b>Show in Share Sheet</b>. In the <b>Receive</b> row, leave only <b>Safari webpages</b> selected. Tap <b>Done</b>, then <b>Done</b> again.</li>
        </ol>
        <button class="btn" id="copyscript" style="width:100%">Copy Script</button>
        <div class="group-h" style="padding-left:4px;margin-top:18px">3 · Each time</div>
        <ol style="margin:0 0 12px;padding-left:22px">
          <li>Open the song on <b>ultimate-guitar.com in Safari</b> (the website, not the UG app). From the UG app: Share › Copy Link, then paste it into Safari's address bar.</li>
          <li>Tap Safari's <b>Share</b> button, scroll down the list, and tap <b>Send to Back Pocket</b>. The first time, tap <b>Allow</b> for ultimate-guitar.com.</li>
          <li>Open Back Pocket › <b>Paste</b> › <b>Paste from Clipboard</b> › <b>Read Song</b>.</li>
        </ol>
      </div>`);
    sh.el.querySelector('#copyscript').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(UG_SCRIPT); toast('Script copied'); }
      catch (e) { toast('Could not copy. Try again.'); }
    });
  }

  async function drawReview() {
    const r = result;
    const existing = (await db.getAll('songs')).find(s => s.title && r.title && s.title.toLowerCase() === r.title.toLowerCase() && (s.artist || '').toLowerCase() === (r.artist || '').toLowerCase());
    const unl = r.unlabeled;
    const tabs = r.sections.reduce((n, s) => n + s.items.filter(i => i.type === 'tab').length, 0);
    const notes = r.sections.reduce((n, s) => n + s.items.filter(i => i.type === 'note').length, 0);
    const done = [...r.skipped.map(x => x + ' removed'), tabs ? `${tabs} tab ${tabs === 1 ? 'block' : 'blocks'} kept` : '', notes ? `Transcriber’s ${notes === 1 ? 'note' : 'notes'} kept` : ''].filter(Boolean);
    const preview = { body: bodyWithNames(), transpose: 0, key: r.key };
    v.innerHTML = `
      <div class="navbar"><button class="nb" id="back">Back</button><div class="title">New Song</div><button class="nb strong" id="save">Save</button></div>
      <div class="scroll" style="padding-bottom:40px">
        <div class="group-h">Read from your paste</div>
        <div class="group">
          <div class="field"><label for="ti">Title</label><input id="ti" value="${esc(r.title)}" placeholder="Song title"></div>
          <div class="field"><label for="ar">Artist</label><input id="ar" value="${esc(r.artist)}" placeholder="Artist"></div>
          <div class="field"><label for="ke">Key</label><input id="ke" value="${esc(r.key)}" placeholder="Not set" style="${r.key ? '' : 'color:var(--warn)'}"></div>
          <div class="field"><label for="ca">Capo</label><input id="ca" type="number" inputmode="numeric" min="0" max="11" value="${r.capo || 0}"></div>
          <div class="field"><label for="tu">Tuning</label><input id="tu" value="${esc(r.tuning)}"></div>
        </div>
        ${!r.key && r.keySuggestions.length ? `<div class="group-f" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">Chords fit ${r.keySuggestions.map(k => `<button class="chip small tint" data-key="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : ''}
        ${existing ? `<div class="warnbox">${icon.warn}<div>You already have <b>${esc(existing.title)}</b>. Saving adds a second copy.</div></div>` : ''}
        ${unl.length || !r.key ? `<div class="group-h">Needs a look</div><div class="group">
          ${unl.map(i => `<div class="flag"><span class="ic">${icon.warn}</span><div class="grow">This part has no section label: <span style="color:var(--secondary)">“${esc(snippet(r.sections[i]))}”</span><input data-name="${i}" value="${esc(r.names[i] || '')}" placeholder="Name it (optional), e.g. Bridge" autocapitalize="words"></div></div>`).join('')}
          ${!r.key ? `<div class="flag"><span class="ic">${icon.warn}</span><div class="grow">The paste doesn’t state a key. ${r.keySuggestions.length ? 'Pick one above' : 'Type it above'} so transposing spells chords correctly.</div></div>` : ''}
        </div>` : ''}
        ${done.length ? `<div class="group-h">Cleaned up automatically</div><div class="group">${done.map(d => `<div class="flag"><span class="ic">${icon.check}</span><div class="grow">${esc(d)}</div></div>`).join('')}</div>` : ''}
        ${r.shortcut ? `<div class="group-f" style="padding:14px 32px 0">From the Ultimate Guitar shortcut (${esc(r.shortcut.source)}).</div>` : ''}
        <div class="group-h">Preview</div>
        <div class="preview songtext" style="--fs:15px">${songHTML(preview, { tappable: false, strip: false })}</div>
      </div>`;
  }

  function snippet(sec) {
    const line = sec.items.find(it => it.type === 'line');
    if (!line) return '…';
    const words = line.text.replace(/\[[^\]]*\]/g, '').trim();
    const t = /[a-z]{2}/i.test(words) ? words : (line.text.match(/\[([^\]]+)\]/g) || []).map(c => c.slice(1, -1)).join(' ');
    return t.length > 42 ? t.slice(0, 40) + '…' : t;
  }

  function bodyWithNames() {
    const secs = result.sections.map((s, i) => ({ ...s, name: result.names[i] || '' }));
    return serializeBody(secs);
  }

  v.addEventListener('click', async e => {
    if (e.target.closest('#layout') && result && result.shortcut) {
      try { await navigator.clipboard.writeText(shortcutLayout(result.shortcut.raw)); toast('Copied. Paste it to Claude.'); } catch (err) { toast('Could not copy'); }
      return;
    }
    if (e.target.closest('#back')) { drawPaste(); return; }
    const kb = e.target.closest('[data-key]');
    if (kb) { readFields(); result.key = kb.dataset.key; drawReview(); return; }
    if (e.target.closest('#save')) {
      readFields();
      const song = db.newSong({
        title: result.title.trim() || 'Untitled', artist: result.artist.trim(), key: result.key, capo: result.capo,
        tuning: result.tuning.trim() || 'Standard', body: bodyWithNames(), tags: result.artist.trim() ? ['Review', 'Cover'] : ['Review']
      });
      await db.saveSong(song);
      pending = '';
      toast('Song saved');
      go(`#/song/${song.id}`);
    }
  });
  v.addEventListener('input', e => {
    const n = e.target.dataset.name;
    if (n !== undefined) result.names[Number(n)] = e.target.value.trim();
  });
  function readFields() {
    const val = id => { const el = v.querySelector('#' + id); return el ? el.value : null; };
    if (val('ti') !== null) result.title = val('ti');
    if (val('ar') !== null) result.artist = val('ar');
    if (val('tu') !== null) result.tuning = val('tu');
    if (val('ca') !== null) result.capo = Math.max(0, Math.min(11, parseInt(val('ca'), 10) || 0));
    const k = val('ke');
    if (k !== null && k.trim() && k.trim() !== result.key) { const pk = parseKey(k.trim()); if (pk) result.key = keyName(pk); else toast('Key not recognised, left blank'); }
    else if (k !== null && !k.trim()) result.key = '';
  }

  drawPaste();
}
