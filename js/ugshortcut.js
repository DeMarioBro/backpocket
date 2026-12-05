// The "Send to Back Pocket" iPhone Shortcut (action: Run JavaScript on Webpage) runs UG_SCRIPT
// on an Ultimate Guitar page in Safari. The script only gathers the raw page data; all the
// reading happens here in the app, so the app can get smarter without changing the shortcut.
export const UG_SCRIPT = `var r = { bp: 'ug', v: 2, url: location.href, title: document.title };
try { var el = document.querySelector('.js-store'); if (el) r.store = el.getAttribute('data-content'); } catch (e) {}
try { if (!r.store && window.UGAPP && window.UGAPP.store) r.store = JSON.stringify({ store: window.UGAPP.store }); } catch (e) {}
try { var pre = document.querySelector('pre'); if (pre) r.pre = pre.innerText; } catch (e) {}
try { var h = document.querySelector('h1'); if (h) r.h1 = h.innerText; } catch (e) {}
try { r.meta = (document.body.innerText.match(/(Tuning|Key|Capo):[^\\n]{0,40}/g) || []).join('\\n'); } catch (e) {}
completion(JSON.stringify(r));`;

// Is this text what the shortcut copied?
export function isShortcutData(text) { return /^\s*\{\s*"bp"\s*:\s*"ug"/.test(text || ''); }

function pageData(r) {
  try { const d = JSON.parse(r.store); return (d && d.store && d.store.page && d.store.page.data) || null; } catch (e) { return null; }
}

// Turn the shortcut's data into the same text a copy from the UG page gives, for the importer.
// Returns { text, source } where source says which part of the page the song came from.
export function shortcutToText(raw) {
  let r; try { r = JSON.parse(raw); } catch (e) { return { text: raw, source: 'unreadable' }; }
  const p = pageData(r) || {};
  const tab = p.tab || {}, tv = p.tab_view || {}, meta = tv.meta || {};
  let title = tab.song_name || '', artist = tab.artist_name || '';
  // UG page titles look like "SONG CHORDS by ARTIST @ Ultimate-Guitar.Com".
  const m = String(r.title || '').match(/^(.*?)\s+(?:Official\s+)?(?:Chords|Tabs?|Ukulele Chords|Bass Tabs)\s+by\s+(.*?)\s*@/i);
  if (!title && m) title = m[1]; if (!artist && m) artist = m[2];
  if (!title && r.h1) title = String(r.h1).replace(/\s+(?:Official\s+)?(?:Chords|Tabs?)\s*$/i, '');
  const info = [];
  const tuning = meta.tuning && (meta.tuning.value || meta.tuning.name);
  if (tuning) info.push('Tuning: ' + tuning);
  if (tab.tonality_name) info.push('Key: ' + tab.tonality_name);
  if (meta.capo) info.push('Capo: ' + meta.capo);
  if (!info.length && r.meta) info.push(String(r.meta).replace(/\n/g, ' '));
  const content = tv.wiki_tab && tv.wiki_tab.content;
  const body = content ? String(content).replace(/\[\/?(ch|tab)\]/g, '') : (r.pre || '');
  const head = [title ? title + ' Chords' : '', artist ? 'by ' + artist : '', info.join(' ')].filter(Boolean).join('\n');
  return { text: head + '\n```\n' + body.replace(/\r\n?/g, '\n') + '\n```', source: content ? 'page data' : (r.pre ? 'page text' : 'nothing found') };
}

// A map of how the page data is laid out, with no lyrics: short values only, long text left out.
// Lets Jeff send Claude the layout so chord shapes can be read from it.
export function shortcutLayout(raw) {
  let r; try { r = JSON.parse(raw); } catch (e) { return 'Could not read the shortcut data.'; }
  const out = [`title: ${r.title || ''}`, `has page data: ${!!r.store}`, `has page text: ${!!r.pre}`];
  const walk = (v, path, depth) => {
    if (out.length > 400) return;
    if (Array.isArray(v) && v.every(x => x === null || typeof x !== 'object')) { out.push(`${path}: ${JSON.stringify(v).slice(0, 80)}`); return; }
    if (Array.isArray(v)) { out.push(`${path}: list of ${v.length}`); if (v.length && depth < 7) walk(v[0], path + '[0]', depth + 1); return; }
    if (v && typeof v === 'object') { if (depth >= 7) { out.push(`${path}: {…}`); return; } for (const k of Object.keys(v)) walk(v[k], path ? path + '.' + k : k, depth + 1); return; }
    if (typeof v === 'string') out.push(`${path}: ${v.length <= 24 && !/content|lyrics|text/i.test(path) ? JSON.stringify(v) : `text (${v.length} chars)`}`);
    else out.push(`${path}: ${JSON.stringify(v)}`);
  };
  const p = pageData(r);
  if (p) { walk(p.tab_view && p.tab_view.applicature, 'applicature', 0); walk(p.tab_view && p.tab_view.meta, 'meta', 0); walk(p.tab, 'tab', 0); }
  return out.join('\n');
}
