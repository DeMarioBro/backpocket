// The "Send to Back Pocket" iPhone Shortcut (action: Run JavaScript on Webpage) runs UG_SCRIPT
// on an Ultimate Guitar page in Safari. The script only gathers the raw page (including its
// full HTML); all the reading happens here in the app, so the app can get smarter without
// anyone touching the shortcut again.
export const UG_SCRIPT = `var r = { bp: 'ug', v: 3, url: location.href, title: document.title };
try { var pre = document.querySelector('pre'); if (pre) r.pre = pre.innerText; } catch (e) {}
try { var h = document.querySelector('h1'); if (h) r.h1 = h.innerText; } catch (e) {}
try { r.meta = (document.body.innerText.match(/(Tuning|Key|Capo):[^\\n]{0,40}/g) || []).join('\\n'); } catch (e) {}
try { r.html = document.documentElement.outerHTML; } catch (e) {}
completion(JSON.stringify(r));`;

// Is this text what the shortcut copied?
export function isShortcutData(text) { return /^\s*\{\s*"bp"\s*:\s*"ug"/.test(text || ''); }

const unescapeHtml = s => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const tryJSON = s => { try { return JSON.parse(s); } catch (e) { return null; } };

// Every JSON blob the page carries that might hold the song: UG's js-store (a data-content
// attribute, in any attribute order), JSON scripts, and inline scripts that mention wiki_tab.
function blobs(r) {
  const out = [];
  if (r.store) out.push(tryJSON(r.store));
  const html = r.html || '';
  for (const m of html.matchAll(/data-content="([^"]*)"/g)) if (m[1].includes('wiki_tab') || m[1].includes('tab_view')) out.push(tryJSON(unescapeHtml(m[1])));
  for (const s of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/application\/(ld\+)?json/.test(s[1])) out.push(tryJSON(s[2]));
    else if (s[2].includes('wiki_tab')) out.push(...jsonIn(s[2]));
  }
  return out.filter(Boolean);
}
// Pull JSON objects out of script code like  window.X = {...};  by matching braces.
function jsonIn(code) {
  const found = [];
  // Data handed over as a string: JSON.parse("{\"data\":...}")
  for (const m of code.matchAll(/JSON\.parse\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g)) {
    const j = tryJSON(tryJSON('"' + m[1] + '"') || '');
    if (j && JSON.stringify(j).includes('wiki_tab')) return [j];
  }
  for (let start = code.indexOf('{'), tries = 0; start >= 0 && tries < 30; start = code.indexOf('{', start + 1), tries++) {
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let i = start; i < code.length; i++) {
      const c = code[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { if (--depth === 0) { end = i; break; } }
    }
    if (end < 0) break;
    const j = tryJSON(code.slice(start, end + 1));
    if (j && JSON.stringify(j).includes('wiki_tab')) { found.push(j); break; }
    if (end - start > 1000) start = end; // skip past a big non-JSON block
  }
  return found;
}
// Find the first object (depth-first) that has the given key.
function findWith(v, key, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 12) return null;
  if (!Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, key)) return v;
  for (const k of Object.keys(v)) { const f = findWith(v[k], key, depth + 1); if (f) return f; }
  return null;
}
function pageParts(r) {
  for (const b of blobs(r)) {
    const tv = findWith(b, 'wiki_tab');
    if (tv) return { tv, tab: findWith(b, 'song_name') || {} };
  }
  return { tv: {}, tab: {} };
}

// Turn the shortcut's data into the same text a copy from the UG page gives, for the importer.
// Returns { text, source } where source says which part of the page the song came from.
export function shortcutToText(raw) {
  const r = tryJSON(raw); if (!r) return { text: raw, source: 'unreadable' };
  const { tv, tab } = pageParts(r);
  const meta = tv.meta || {};
  let title = tab.song_name || '', artist = tab.artist_name || '';
  // UG page titles look like "SONG CHORDS by ARTIST @ Ultimate-Guitar.Com".
  const m = String(r.title || '').match(/^(.*?)\s+(?:Official\s+)?(?:Chords|Tabs?|Ukulele Chords|Bass Tabs)\s+by\s+(.*?)\s*@/i);
  if (!title && m) title = titleCase(m[1]); if (!artist && m) artist = m[2];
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
// UG page titles are in capitals ("COAL"); make them read like a title.
function titleCase(s) { return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(\-])(\w)/g, (a, b, c) => b + c.toUpperCase()) : s; }

// A map of how the page is laid out, with no lyrics: short values only, long text left out.
// Lets Jeff send Claude the layout so chord shapes can be read from it.
export function shortcutLayout(raw) {
  const r = tryJSON(raw); if (!r) return 'Could not read the shortcut data.';
  const html = r.html || '';
  const count = w => (html.match(new RegExp(w, 'g')) || []).length;
  const out = [`v${r.v || 1} · title: ${r.title || ''}`, `page text: ${!!r.pre} · html: ${html.length} chars`,
    `js-store: ${count('js-store')} · applicature: ${count('applicature')} · wiki_tab: ${count('wiki_tab')} · tab_view: ${count('tab_view')} · __NEXT_DATA__: ${count('__NEXT_DATA__')} · svg: ${count('<svg')}`,
    `scripts: ${[...html.matchAll(/<script([^>]*)>/g)].map(m => (m[1].match(/(?:id|type|src)="[^"]{0,60}"/g) || ['inline']).join(' ')).slice(0, 40).join(' | ')}`];
  const dc = [...html.matchAll(/data-content="([^"]*)"/g)].map(m => m[1].length);
  out.push(`data-content attributes: ${dc.length ? dc.join(', ') + ' chars' : 'none'}`);
  out.push(`svg tags: ${[...html.matchAll(/<svg([^>]*)>/g)].slice(0, 4).map(m => (m[1].match(/(?:class|viewBox|width)="[^"]{0,40}"/g) || []).join(' ')).join(' | ')}`);
  // What surrounds UG's data markers, with runs of ordinary words blanked so no lyrics come along.
  const around = w => { const out2 = []; let k = -1; while ((k = html.indexOf(w, k + 1)) >= 0 && out2.length < 2) out2.push(html.slice(Math.max(0, k - 160), k + 160).replace(/\s+/g, ' ').replace(/[A-Za-z']+(?:[ ,]+[A-Za-z']+){2,}/g, m => m.length > 12 ? '…' : m)); return out2; };
  for (const w of ['js-store', 'wiki_tab', 'tab_view']) for (const c of around(w)) out.push(`around ${w}: ${c}`);
  const i = html.indexOf('applicature');
  if (i >= 0) out.push('near applicature: ' + html.slice(i, i + 300).replace(/[a-z]{4,}\s+[a-z]{4,}\s+[a-z]{4,}/gi, '…'));
  const walk = (v, path, depth) => {
    if (out.length > 400) return;
    if (Array.isArray(v) && v.every(x => x === null || typeof x !== 'object')) { out.push(`${path}: ${JSON.stringify(v).slice(0, 80)}`); return; }
    if (Array.isArray(v)) { out.push(`${path}: list of ${v.length}`); if (v.length && depth < 7) walk(v[0], path + '[0]', depth + 1); return; }
    if (v && typeof v === 'object') { if (depth >= 7) { out.push(`${path}: {…}`); return; } for (const k of Object.keys(v)) walk(v[k], path ? path + '.' + k : k, depth + 1); return; }
    if (typeof v === 'string') out.push(`${path}: ${v.length <= 24 && !/content|lyrics|text/i.test(path) ? JSON.stringify(v) : `text (${v.length} chars)`}`);
    else out.push(`${path}: ${JSON.stringify(v)}`);
  };
  const { tv, tab } = pageParts(r);
  out.push(`song data found: ${!!(tv && tv.wiki_tab)} · tab_view keys: ${Object.keys(tv || {}).join(', ')}`);
  walk(tv.applicature, 'applicature', 0); walk(tv.meta, 'meta', 0); walk(tab, 'tab', 0);
  return out.join('\n');
}
