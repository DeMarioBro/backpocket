// Back Pocket — turning an Ultimate Guitar PDF's OCR into a song (1.0.65), and a PDF with real
// text in it into text for the Paste importer (1.0.67).
// Input: each page's text lines as read by the OCR engine, each word with its box on the page.
// Output: ChordPro text (for importText), plus what the header said and where the chord
// diagrams are, so the review screen can show them. No DOM, no OCR here: pdfimport.js does that.
//
// An Ultimate Guitar PDF page 1 looks like:
//   Winter Acoustic Chords by Bayside            <- header: artist after "by"
//   Difficulty : intermediate / Tuning : E A D G B E / Key: D / Capo ...
//   CHORDS                                        <- diagram row starts
//   B   G#m   E   F#   Em                         <- the song's chords (names above the diagrams)
//   (diagram drawings: OCR junk)
//   234 34 231 342 12                             <- finger numbers: diagram row ends
//   [Intro] ...                                   <- the song
// Later pages are just the song. Each page ends with "Page 1/3".

// Words OCR commonly misreads in chord lines.
import { isChordLine as isTextChordLine } from './importer.js';

const FIX = { Bn: 'Bm', Bn7: 'Bm7', Fit: 'F#', 'F#t': 'F#', Fi: 'F#', 'Fit,': 'F#' };
// A chord as written in a chart: G, F#m7, Dsus4, Cadd9, Em(add11)/B, G6/9, Bbsus2, N.C.
export const CH = /^(N\.C\.|[A-G][#b]?(?:maj|min|m|dim|aug|sus|add|\+|°|ø)?\d*(?:(?:sus|add|maj|b|#)\d*)*(?:\([^)]*\))?(?:\/\d+)?(?:\/[A-G][#b]?)?)$/;
const SPLIT = /[A-G][#b]?(?:maj|min|sus|add|dim|aug|m)?\d*(?:\/[A-G][#b]?)?/g;
// "Bb" looks like a doubled letter (B, b) but it's B flat.
const isFlatB = t => /^[Bb]b$/.test(t);
const median = a => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// One page's OCR lines -> [{top, bottom, ws: [[left, width, text]]}], sorted top to bottom,
// page footer words dropped, slash chords OCR split apart joined back ("Dsus /F#").
function pageLines(page) {
  const out = [];
  for (const line of page.lines) {
    let ws = line.words.filter(w => w.text && w.text.trim());
    ws = ws.filter((w, k) => !(w.text === 'Page' || (k > 0 && ws[k - 1].text === 'Page' && /^\d+\/\d+$/.test(w.text))));
    if (!ws.length) continue;
    const toks = ws.map(w => [w.x0, w.x1 - w.x0, FIX[w.text] || w.text]).sort((a, b) => a[0] - b[0]);
    const j = [];
    for (const t of toks) {
      const prev = j[j.length - 1];
      if (prev && (t[2] === '/' || t[2].startsWith('/') || prev[2].endsWith('/') || t[2] === '?' || t[2] === '(2)') && /^[A-G]/.test(prev[2])) {
        prev[1] = t[0] + t[1] - prev[0]; prev[2] += t[2];
      } else j.push([...t]);
    }
    out.push({ top: median(ws.map(w => w.y0)), bottom: median(ws.map(w => w.y1)), ws: j });
  }
  return out.sort((a, b) => a.top - b.top);
}
const text = l => l.ws.map(w => w[2]).join(' ');

// Fit a chord-line token to this song's chords: case slips (c, Cc) and run-together chords (FC).
function normTok(t, vocab) {
  if (!vocab.length || vocab.includes(t)) return [t];
  const low = new Map(vocab.map(v => [v.toLowerCase(), v]));
  if (low.has(t.toLowerCase())) return [low.get(t.toLowerCase())];
  const m = !isFlatB(t) && t.match(/^([A-Ga-g])\1+$/i);
  if (m && vocab.includes(m[1].toUpperCase())) return [m[1].toUpperCase()];
  for (const v of [...vocab].sort((a, b) => b.length - a.length)) {
    if (t.length > v.length && t.slice(0, v.length).toLowerCase() === v.toLowerCase()) {
      const rest = normTok(t.slice(v.length), vocab);
      if (rest.every(r => vocab.includes(r))) return [v, ...rest];
    }
  }
  return [t];
}
function splitTokens(ws, vocab) {
  const spread = (list, fn, gap) => {
    const out = [];
    for (const [l, w, t] of list) {
      const parts = fn(t), cw = w / Math.max(1, t.length); let x = l;
      for (const p of parts) { out.push([Math.round(x), Math.round(cw * p.length), p]); x += cw * (p.length + gap); }
    }
    return out;
  };
  const v = vocab.length ? spread(ws, t => normTok(t, vocab), 0.5) : ws;
  // Run-together chords OCR read as one word ("DA" -> D A), when the pieces are all chords.
  return spread(v, t => { const parts = t.match(SPLIT) || []; return !CH.test(t) && parts.length > 1 && parts.join('') === t ? parts : [t]; }, 1);
}
const isChordLine = (l, vocab) => splitTokens(l.ws, vocab).every(([, , t]) => CH.test(t) || vocab.includes(t));

// A chord line over a lyric line -> one ChordPro line, each chord at the lyric letter nearest
// its left edge. Jeff's rule: chords stay where the chart put them, except for OCR jitter.
function lyricWithChords(lyr, chords) {
  const merged = [];
  for (const w of lyr) { // a lone comma or period read as its own word joins the word before it
    const p = merged[merged.length - 1];
    if (p && /^[,.!?;:]+$/.test(w[2])) merged[merged.length - 1] = [p[0], w[0] + w[1] - p[0], p[2] + w[2]];
    else merged.push([...w]);
  }
  const chars = [];
  for (const [l, w, t] of merged) {
    const cw = !/[,.!?;:]$/.test(t) || t.length < 2 ? w / t.length : w / (t.length - 0.4);
    if (chars.length) chars.push([l - cw * 0.5, ' ']);
    for (let k = 0; k < t.length; k++) chars.push([l + cw * k, t[k]]);
  }
  const txt = chars.map(c => c[1]).join('');
  const ins = new Map(), tail = [];
  for (const [l, , t] of chords) {
    if (l > chars[chars.length - 1][0] + 12) { tail.push(t); continue; }
    let idx = 0, best = Infinity;
    chars.forEach(([x], k) => { const d = Math.abs(x - l); if (d < best) { best = d; idx = k; } });
    if (txt[idx] === ' ') idx++;
    let ws = idx; while (ws > 0 && txt[ws - 1] !== ' ') ws--;
    if (idx - ws > 0 && idx - ws <= 1) idx = ws; // one letter into a word: jitter, so the word start
    let we = idx; while (we < txt.length && txt[we] !== ' ') we++;
    if (idx - ws >= 2 && we < txt.length && we - idx <= 2) idx = we + 1; // last letters, word after: the next word
    else if (idx - ws >= 2 && we >= txt.length && we - idx <= 2) { tail.push(t); continue; } // end of the line
    if (!ins.has(idx)) ins.set(idx, []);
    ins.get(idx).push(t);
  }
  let s = '';
  for (let k = 0; k < txt.length; k++) { if (ins.has(k)) s += ins.get(k).map(t => `[${t}]`).join(''); s += txt[k]; }
  if (tail.length) s += ' ' + tail.map(t => `[${t}]`).join(' ');
  return s.replace(/\s+([,.!?])/g, '$1');
}

function clean(l) {
  return l.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/(?<=\d)@|@(?=\d)/g, '0')
    .replace(/(\w'\w+)'(?=\s|$)/g, '$1')
    .replace(/(\w) '+(?=[\s,.]|$)/g, "$1'")
    .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
}

const NOTE = '[A-G][#b]?';
// Header lines on page 1, before the chord diagrams.
function readHeader(lines) {
  const h = { artist: '', key: '', capo: null, tuning: '' };
  lines.forEach((l, i) => {
    const t = text(l);
    let m;
    // A long name can wrap onto the next line ("by Death Cab for" / "Cutie").
    const wrap = () => { const n = lines[i + 1]; const nt = n ? text(n) : ''; return n && n.ws.length <= 3 && /^[A-Z][\w'.&-]*( [\w'.&-]+)*$/.test(nt) && !/^(Difficulty|Tuning|Key|Capo|CHORDS?|Description)\b/i.test(nt) ? ' ' + nt : ''; };
    if (!h.artist && (m = t.match(/\bby\s+(.+)$/))) h.artist = m[1].split(' ').filter((w, k, a) => !(k === a.length - 1 && (w.length <= 2 || !/^[A-Za-z][\w'.&-]*$/.test(w)))).join(' ').trim() + wrap();
    if ((m = t.match(/^Tuning\s*:?\s*(.+)$/i))) {
      const notes = m[1].replace(/\s+/g, '').match(new RegExp(NOTE, 'g')) || [];
      if (notes.length === 6) h.tuning = notes.join(' ');
    }
    if ((m = t.match(/^Key\s*:?\s*([A-G][#b]?m?)\b/))) h.key = m[1];
    if ((m = t.match(/^Capo\s*:?\s*(?:on\s+)?(\d+)/i))) h.capo = Number(m[1]);
    if (/^Capo\s*:?\s*no/i.test(t)) h.capo = 0;
  });
  return h;
}

// pages: [{width, height, lines: [{words: [{text, x0, y0, x1, y1}]}]}]
export function chartFromOcr(pages, { title = '' } = {}) {
  const P = pages.map(pageLines);
  const first = P[0] || [];
  // The diagram row: CHORDS, then the chord names, then (after the drawings) the finger numbers.
  const ci = first.findIndex(l => /^CHORDS?$/i.test(text(l).replace(/[^A-Za-z]/g, '')));
  let vocab = [], bodyStart = 0, diagram = null, header = first;
  if (ci >= 0) {
    header = first.slice(0, ci);
    const names = first[ci + 1];
    if (names) {
      // Case slips in the names: "Cc" and "c" are C. (Bb is B flat, never a doubled B.)
      const toks = names.ws.map(w => w[2]).map(t => { if (isFlatB(t)) return 'Bb'; const m = t.match(/^([A-Ga-g])\1*$/i); return m ? m[1].toUpperCase() : t; });
      vocab = [...new Set(toks.filter(t => CH.test(t)))];
    }
    // Finger numbers: a line of digits (and x) only, within the next few lines.
    let fi = -1;
    for (let k = ci + 2; k < Math.min(first.length, ci + 8); k++) {
      if (first[k].ws.every(w => /^[\dx×Xo]+$/.test(w[2])) && first[k].ws.some(w => /\d/.test(w[2]))) { fi = k; break; }
    }
    const end = fi >= 0 ? fi : ci + 1;
    bodyStart = end + 1;
    const h = first[end].bottom - first[end].top;
    // Left to right: just the diagrams (from the names and finger numbers), not the whole page width.
    const row = [first[ci + 1], first[end]].filter(Boolean).flatMap(l => l.ws);
    const x0 = Math.min(...row.map(w => w[0])), x1 = Math.max(...row.map(w => w[0] + w[1]));
    diagram = { page: 0, y0: Math.max(0, first[ci + 1] ? first[ci + 1].top - h * 1.2 : first[ci].bottom), y1: first[end].bottom + h * 0.8, x0: Math.max(0, x0 - h * 2.5), x1: x1 + h * 3 };
  } else {
    // No diagram row: skip the header lines (title, difficulty, tuning, key, capo).
    while (bodyStart < first.length && bodyStart < 6 && /(\bby\b|^Difficulty|^Tuning|^Key\b|^Capo|^Description)/i.test(text(first[bodyStart]))) bodyStart++;
    header = first.slice(0, bodyStart);
  }
  const head = readHeader(header);
  const all = [...first.slice(bodyStart), ...P.slice(1).flat()];

  const out = [];
  for (let i = 0; i < all.length; i++) {
    const l = all[i], t = text(l);
    if (t.startsWith('[')) { out.push(`{comment: ${t.replace(/[[\]]/g, '').trim()}}`); continue; }
    if (isChordLine(l, vocab)) {
      const next = all[i + 1];
      if (next && !isChordLine(next, vocab) && !text(next).startsWith('[')) { out.push(lyricWithChords(next.ws, splitTokens(l.ws, vocab))); i++; continue; }
      out.push(splitTokens(l.ws, vocab).map(([, , c]) => `[${c}]`).join(' '));
      continue;
    }
    out.push(t.replace(/\s+([,.!?])/g, '$1'));
  }
  const meta = [`{title: ${title}}`];
  if (head.artist) meta.push(`{artist: ${head.artist}}`);
  if (head.key) meta.push(`{key: ${head.key}}`);
  if (head.capo != null) meta.push(`{capo: ${head.capo}}`);
  if (head.tuning) meta.push(`{tuning: ${head.tuning}}`);
  return { chordpro: [...meta, ...out.map(clean)].join('\n'), ...head, vocab, diagram };
}

// A PDF that has real text inside (not a picture, like charts made by chart sites and apps):
// rebuild each line from the text pieces and their positions, as fixed-width text the Paste
// importer reads. pages: [[{str, x, y, w}]] (PDF units: y goes up the page).
// Some chart sites print dots where the spaces go ("Hark!.the.herald"); those become spaces.
export function textFromPdfItems(pages) {
  const out = [];
  for (const items of pages) {
    const its = items.filter(i => i.str);
    if (!its.length) continue;
    const sized = its.filter(i => i.str.length >= 3 && i.w > 0);
    const cw = sized.length ? median(sized.map(i => i.w / i.str.length)) : 6;
    const x0 = Math.min(...its.map(i => i.x));
    const rows = new Map();
    for (const it of its) { const y = Math.round(it.y / 2) * 2; if (!rows.has(y)) rows.set(y, []); rows.get(y).push(it); }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      let s = '';
      for (const it of rows.get(y).sort((a, b) => a.x - b.x)) {
        const col = Math.round((it.x - x0) / cw);
        if (col > s.length) s += ' '.repeat(col - s.length);
        s += it.str;
      }
      // Dots as spaces: a line with no spaces of its own, or runs of dots between words.
      if (/\S\.+\S/.test(s) && (!/ /.test(s.trim()) || /\.\.|[a-z]\.[a-z]/i.test(s))) s = s.replace(/\.(?=\.|\S|$)/g, ' ').replace(/(\S)\.(?=\s)/g, '$1 ');
      if (/©|\bCCLI\b|^\s*(Page\s*)?\d+(\s*(\/|of)\s*\d+)?\s*$/i.test(s)) continue; // page footers
      out.push(s.replace(/\s+$/, ''));
    }
    out.push('');
  }
  return alignChords(out).join('\n');
}

// Some charts set every chord one column right of the letter it belongs to (H[G]ark). If chords
// land on a word's first letter far more often one column to the left, move the chord lines.
function alignChords(lines) {
  const score = shift => {
    let starts = 0;
    for (let i = 0; i + 1 < lines.length; i++) {
      if (!isTextChordLine(lines[i]) || /^\s*\|/.test(lines[i]) || !lines[i + 1].trim() || isTextChordLine(lines[i + 1])) continue;
      const lyr = lines[i + 1];
      for (const m of lines[i].matchAll(/\S+/g)) {
        const c = m.index + shift;
        if (c >= 0 && c < lyr.length && /\S/.test(lyr[c]) && (c === 0 || lyr[c - 1] === ' ')) starts++;
      }
    }
    return starts;
  };
  const here = score(0), left = score(-1);
  // Only chord lines that sit over words, and only when they all start with a space to give up.
  const over = i => isTextChordLine(lines[i]) && !/^\s*\|/.test(lines[i]) && lines[i + 1] && lines[i + 1].trim() && !isTextChordLine(lines[i + 1]);
  const idx = lines.map((_, i) => i).filter(over);
  if (left > here * 1.5 && left >= 4 && idx.every(i => lines[i][0] === ' ')) return lines.map((l, i) => (idx.includes(i) ? l.slice(1) : l));
  return lines;
}

// A key at the end of a file name: "Hark The Herald Angels Sing - G.pdf" -> "G".
export function keyFromFile(name) {
  const m = String(name || '').replace(/\.pdf$/i, '').replace(/_/g, ' ').match(/\s[-–(\[]\s*([A-G][#b]?m?)\s*[)\]]?\s*$/);
  return m ? m[1] : '';
}

// A song title from a PDF's file name: "Title_and_Registration.pdf" -> "Title and Registration",
// "disarm_chords.pdf" -> "Disarm".
export function titleFromFile(name) {
  let t = String(name || '').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/\s[-–(\[]\s*[A-G][#b]?m?\s*[)\]]?$/, '').trim(); // a key at the end ("- G")
  t = t.replace(/\s+(chords|official|tab|tabs|acoustic)(\s+(chords|official|tab|tabs))*$/i, '').trim();
  return t && t === t.toLowerCase() ? t.replace(/\b[a-z]/g, c => c.toUpperCase()) : t;
}
