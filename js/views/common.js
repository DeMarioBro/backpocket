// Shared bits used by several screens.
import { esc, icon } from '../ui.js';
import { parseBody, layoutLine } from '../chordpro.js';
import { transposeChord, prefersFlats, chordsIn, transposeKey } from '../theory.js';

// Review: freshly imported, still needs a look (chords, zoom, scroll speed). Remove it when the song is in shape.
export const TAGS = ['Learning', 'Gig-ready', 'Review', 'Cover', 'Original'];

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
          if (p.chord && !order.includes(p.chord)) order.push(p.chord);
          if (p.chord && tappable) {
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
  if (strip && order.length) out.unshift(`<div class="strip" aria-label="Chords in this song">${order.map(c => tappable
    ? `<button class="ch" data-chord="${esc(c)}" data-all="1">${esc(c)}</button>`
    : `<span class="ch">${esc(c)}</span>`).join('')}</div>`);
  return out.join('');
}

export function backButton(href, label) {
  return `<a class="nb" href="${esc(href)}">${icon.back}<span>${esc(label)}</span></a>`;
}
