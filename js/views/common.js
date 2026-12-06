// Shared bits used by several screens.
import { esc, icon } from '../ui.js';
import { parseBody, layoutLine } from '../chordpro.js';
import { transposeChord, prefersFlats, chordsIn, transposeKey, isNoChord } from '../theory.js';
import { voicingsFor, miniDiagramSVG } from '../voicings.js';

// Review: freshly imported, still needs a look (chords, zoom, scroll speed). Remove it when the song is in shape.
export const TAGS = ['Learning', 'Gig-ready', 'Review', 'Cover', 'Original'];

// Remembers how far down a song someone was scrolled, for one trip through Edit and back
// (in either direction). Read once, then forgotten, so a later visit to the song from
// somewhere else (Songs, a set list) starts at the top as usual.
const scrollFracs = new Map();

// Chord strip display: names or diagrams, shown or hidden. A personal choice kept on this
// device only, so it never travels with a song or a backup file.
const pref = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
// A song's diagram size as a number for --dz ('auto' and missing both read as 1; 'auto' is drawn by CSS).
export const stripDz = s => (typeof s.stripZoom === 'number' ? s.stripZoom : 1);
export const stripMode = () => (pref('bp-strip', 'diagrams') === 'names' ? 'names' : 'diagrams');
export const stripHidden = () => pref('bp-strip-hidden', '') === '1';
export function setStripMode(m) { setPref('bp-strip', m === 'names' ? 'names' : 'diagrams'); }
export function setStripHidden(h) { setPref('bp-strip-hidden', h ? '1' : ''); }

// The shape this song uses for a chord everywhere: its "every" pick, else the first choice.
function songShape(song, name) {
  const vs = voicingsFor(name, { tuning: song.tuning, song: song.title });
  if (!vs.length) return null;
  const p = (song.voicings || {})[name];
  let i = typeof p === 'number' ? Math.min(p, vs.length - 1) : p != null ? vs.findIndex(v => v.frets.join(',') === p || (v.std && v.std.join(',') === p)) : 0;
  return vs[Math.max(0, i)];
}
export function rememberScroll(id, frac) { if (id != null) scrollFracs.set(id, frac); }
export function takeScroll(id) { const f = scrollFracs.get(id); scrollFracs.delete(id); return f; }
export function scrollFraction(el) { const max = el.scrollHeight - el.clientHeight; return max > 0 ? el.scrollTop / max : 0; }

export function songMeta(s) {
  const who = s.artist || (s.tags?.includes('Original') ? 'Original' : '');
  const extra = s.capo ? `Capo ${s.capo}` : (s.key ? `Key of ${transposeKey(s.key, s.transpose || 0)}` : '');
  return [who, extra].filter(Boolean).join(' · ');
}

export const byTitle = (a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' });

// Display mapping for a song's chords (applies its saved transpose).
export function chordMapper(song) {
  const t = song.transpose || 0;
  if (!t) return c => c;
  const flats = prefersFlats(song.key, t, chordsIn(song.body));
  return c => transposeChord(c, t, flats);
}

// The song's words and chords as HTML. Chords are tappable buttons.
export function songHTML(song, { tappable = true, strip = true } = {}) {
  const map = chordMapper(song);
  const out = [];
  const count = {}, picked = song.voicingAt || {}; // the nth time each chord appears, for per-spot shapes
  const order = []; // every chord in the song, in order of first appearance, for the chord strip
  for (const sec of parseBody(song.body)) {
    out.push('<div class="sec">');
    if (sec.name) out.push(`<div class="sec-name">${esc(sec.name)}</div>`);
    for (const it of sec.items) {
      if (it.type === 'tab') { out.push(`<pre class="tab">${esc(it.lines.join('\n'))}</pre>`); continue; }
      if (it.type === 'note') { out.push(`<p class="note">${esc(it.text)}</p>`); continue; }
      const lay = layoutLine(it.text, map);
      out.push(`<div class="ln${lay.chordOnly ? ' chords-only' : ''}${lay.hasChords ? '' : ' no-chords'}">`);
      lay.words.forEach((w, wi) => {
        const pad = lay.tail && wi === lay.words.length - 1 ? ` style="padding-right:${lay.tail}em"` : '';
        out.push(w.marker ? `<span class="wd marker"${pad}>` : `<span class="wd"${pad}>`);
        for (const p of w.parts) {
          let chord = '';
          if (p.chord && isNoChord(p.chord)) chord = `<span class="ch nc" title="No chord">N.C.</span>`;
          else if (p.chord && !order.includes(p.chord)) order.push(p.chord);
          if (chord) { /* N.C. drawn above */ } else if (p.chord && tappable) {
            const n = count[p.chord] = (count[p.chord] ?? -1) + 1;
            const own = picked[p.chord + '|' + n] != null;
            chord = `<button class="ch${own ? ' own' : ''}" data-chord="${esc(p.chord)}" data-n="${n}"${own ? ` aria-label="${esc(p.chord)}, shape picked for this spot"` : ''}>${esc(p.chord)}</button>`;
          } else if (p.chord) chord = `<span class="ch">${esc(p.chord)}</span>`;
          out.push(`<span class="pt${p.chord && !p.fit && !lay.chordOnly ? ' hang' : ''}"><span class="slot">${chord}</span>${p.text ? `<span class="lyr">${esc(p.text)}</span>` : ''}</span>`);
        }
        out.push('</span>');
      });
      out.push('</div>');
    }
    out.push('</div>');
  }
  if (!out.length) out.push('<div class="empty">This song has no words or chords yet. Tap Edit to add them.</div>');
  // Chord strip: each chord once, above the song. Its picks and swaps apply to the whole song.
  if (strip && order.length) out.unshift(stripHTML(song, order, tappable));
  return out.join('');
}

function stripHTML(song, order, tappable) {
  const hidden = stripHidden(), mode = stripMode();
  const head = tappable ? `<div class="striphead"><span class="striplabel">Chords · ${order.length}</span>${hidden ? '' : `<div class="seg stripseg" role="group" aria-label="Show chords as">${[['names', 'Names'], ['diagrams', 'Diagrams']].map(([k, l]) => `<button data-stripmode="${k}" class="${mode === k ? 'on' : ''}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>`}<button class="striptoggle" data-striptoggle aria-expanded="${!hidden}">${hidden ? 'Show' : 'Hide'}</button></div>` : '';
  if (hidden) return tappable ? `<div class="stripwrap off">${head}</div>` : '';
  const tag = tappable ? 'button' : 'span';
  const attrs = c => (tappable ? ` data-chord="${esc(c)}" data-all="1"` : '');
  const items = mode === 'names'
    ? `<div class="strip">${order.map(c => `<${tag} class="ch"${attrs(c)}>${esc(c)}</${tag}>`).join('')}</div>`
    : `<div class="stripd${song.stripZoom === 'auto' ? ' auto' : ''}">${order.map(c => {
        const v = songShape(song, c), yours = v && /^Your voicing/.test(v.label || '');
        return `<${tag} class="ch sd"${attrs(c)} aria-label="${esc(c)}${yours ? ', your voicing' : ''}"><span class="sdn">${esc(c)}</span>${v ? miniDiagramSVG(v.frets) : '<span class="sdq">?</span>'}<span class="sdy">${yours ? 'Yours' : ''}</span></${tag}>`;
      }).join('')}${'<i class="sdf" aria-hidden="true"></i>'.repeat(10)}</div>`; // zero-height fillers keep the last row lined up with the rows above
  return `<div class="stripwrap">${head}${items}</div>`;
}

export function backButton(href, label) {
  return `<a class="nb" href="${esc(href)}">${icon.back}<span>${esc(label)}</span></a>`;
}
