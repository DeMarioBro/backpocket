// Back Pocket — paste importer. Turns text copied from an Ultimate Guitar page
// (or any chords-over-lyrics text, or ChordPro) into a song.
import { serializeBody, parseBody } from './chordpro.js';
import { suggestKeys, chordsIn, parseKey, keyName, isNoChord, keyFit } from './theory.js';
import { shapesFromSound } from './pitch.js';
import { tuningShift } from './voicings.js';


const QUALITY = '(?:maj|min|dim|aug|sus|add|m(?!aj)|M|\\+|°|ø|\\d|[#b](?=\\d)|\\(|\\))*';
const CHORD_RE = new RegExp('^[A-G][#b]?' + QUALITY + '(?:/\\d+)*\\*?(?:/[A-G][#b]?)?$'); // a trailing * marks a special voicing on UG
const MARKER_RE = /^(?:\(?x\s?\d+\)?|\(?\d+\s?x\)?|\|+|-+|%|N\.?C\.?|\/+|\.\.\.?)$/i;
// Performance cues that sit on chord lines in some charts: (HIT), (STOP), BREAK. Capitals or in
// brackets only, so a lyric word like "break" never makes a lyric line look like chords.
const CUE_RE = /^(?:\([A-Z][A-Za-z!.]{0,9}\)|BREAK!?|HIT!?|STOP!?|HOLD|RIT\.?|FINE|END)$/;
const SECTION_WORDS = 'intro|verse|pre-?chorus|chorus|bridge|outro|solo|interlude|instrumental|refrain|hook|coda|break|tag|ending|riff|post-?chorus';
// "Verse 1", "Chorus x2", "Break and Intro", and "Verse 1 (Play it straight)", a note after the name.
const SEC_ONE = '(?:' + SECTION_WORDS + ')(?:\\s*\\d+)?';
const BARE_SECTION_RE = new RegExp('^\\s*(' + SEC_ONE + '(?:\\s+(?:and|&)\\s+' + SEC_ONE + ')*)\\s*:?\\s*(\\(?x\\s?\\d+\\)?)?\\s*(\\([^)]{3,80}\\))?\\s*$', 'i');
const BRACKET_SECTION_RE = /^\s*\[([^\]]{1,40})\]\s*:?\s*$/;
const TAB_RE = /^\s*[A-Ga-g][#b]?\s*\|.*-{2,}/; // a tab row, possibly with a side note
const NOTE_HINT_RE = /youtube|https?:|tabbed|transcribed|thanks to|from the album|hammer|pull[- ]?off|slide|fret|strum|pick(ing)?\b|tuning|capo|play(ed)? (it|this)/i;
const UG_CHROME_RE = [
  /^\s*[\d,]+\s*views/i, /^\s*Author:/i, /^\s*Speed\s*$/i, /^\s*Tr\.\s*-?\d+\s*$/i,
  /^\s*-?\d+(\.\d+)?\s*$/, /^\s*Difficulty:/i, /^\s*Capo:\s*$/i, /^\s*```\s*$/
];

export const isChord = t => CHORD_RE.test(t) || isNoChord(t); // N.C. sits on chord lines like a chord
const isMarker = t => MARKER_RE.test(t) || CUE_RE.test(t);

export function isChordLine(line) {
  const toks = line.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return false;
  return toks.every(t => isChord(t) || isMarker(t)) && toks.some(isChord);
}

function sectionName(line) {
  let m = line.match(BRACKET_SECTION_RE);
  if (m && !isChord(m[1].trim())) return m[1].trim();
  m = line.match(BARE_SECTION_RE);
  if (m) return m[1].replace(/\s+/g, ' ').replace(/^./, c => c.toUpperCase()) + (m[2] ? ' ' + m[2] : '');
  return null;
}
// The note after a section name, if any: "Verse 1 (Play it straight)" -> "Play it straight".
function sectionNote(line) {
  const m = line.match(BARE_SECTION_RE);
  return m && m[3] ? m[3].slice(1, -1).trim() : '';
}

// Put chords from a chords-over-lyrics pair into one ChordPro line, by column.
export function mergeLine(chordLine, lyric) {
  const hits = [];
  const re = /\S+/g; let m;
  while ((m = re.exec(chordLine))) hits.push({ pos: m.index, tok: m[0] });
  let out = lyric;
  let tail = '';
  for (let i = hits.length - 1; i >= 0; i--) {
    const { pos, tok } = hits[i];
    if (!isChord(tok)) { tail = ' ' + tok + tail; continue; }
    if (out.length < pos) out = out + ' '.repeat(pos - out.length);
    out = out.slice(0, pos) + '[' + tok + ']' + out.slice(pos);
  }
  return (out.replace(/\s+$/, '') + tail).replace(/\s+$/, '');
}

function chordOnlyLine(chordLine) {
  return chordLine.trim().split(/\s+/).map(t => isChord(t) ? '[' + t + ']' : t).join('  ');
}

function parseHeader(lines, song) {
  for (const l of lines) {
    const t = l.trim();
    let m;
    if (!song.title && (m = t.match(/^(?:Official\s+)?(.*?)\s+(?:Official\s+)?(?:Chords|Tabs?|Ukulele Chords|Bass Tabs)\s*$/i))) song.title = m[1].trim();
    if (!song.artist && (m = t.match(/^by\s+\[?([^\]\(]+?)\]?(?:\(.*\))?\s*$/i))) song.artist = m[1].trim();
    // UG can run Tuning, Key and Capo together on one line.
    if (song.capo == null && (m = t.match(/Capo:\s*(no capo|\d+)/i))) song.capo = /no/i.test(m[1]) ? 0 : Number(m[1]);
    if (!song.key && (m = t.match(/Key:\s*([A-G][#b]?m?)(?=Capo|Tuning|\s|$)/))) song.key = m[1];
    if (!song.tuning && (m = t.match(/Tuning:\s*\[?([A-Ga-g#b ]+?)\s*\]?(?=\(|Key:|Capo:|$)/))) song.tuning = m[1].trim();
  }
  if (/^E A D G B E$/i.test(song.tuning)) song.tuning = 'Standard';
}

// Tidy a merged line for display: chords sit above their syllable in the app,
// so the extra spaces UG uses to make room for chords are no longer needed.
export function tidy(cp) {
  if (!/[^\s]/.test(cp.replace(/\[[^\]]*\]/g, ''))) return cp; // chord-only: keep spacing
  return cp.replace(/^\s+/, '')
    // A chord that landed on the gap after a word belongs to the next word.
    .replace(/(?<=[^\s\]])\[([^\]]+)\]( +)(?=[^\s\[])/g, ' [$1]')
    .replace(/(?<=\S) {2,}/g, ' ')
    // Chords trailing after the last word get a space before them.
    .replace(/([^\s\]])((?:\[[^\]]+\]\s*)+)$/, '$1 $2');
}

function importUGCore(raw) {
  const text = raw.replace(/\r\n?/g, '\n').replace(/ /g, ' ')
    .replace(/\[\/?(ch|tab)\]/g, ''); // UG's raw markup, e.g. from the Back Pocket shortcut
  const song = { title: '', artist: '', capo: null, key: '', tuning: '', sections: [], skipped: [], warnings: [] };

  // Split UG page chrome (above the ``` fence) from the song body.
  let headerLines = [], body;
  const fence = text.indexOf('```');
  if (fence >= 0) {
    headerLines = text.slice(0, fence).split('\n');
    const end = text.indexOf('```', fence + 3);
    body = text.slice(fence + 3, end >= 0 ? end : undefined);
  } else {
    const all = text.split('\n');
    const firstSection = all.findIndex(l => sectionName(l) || TAB_RE.test(l) || isChordLine(l));
    headerLines = firstSection > 0 ? all.slice(0, firstSection) : [];
    body = (firstSection > 0 ? all.slice(firstSection) : all).join('\n');
  }
  parseHeader(headerLines, song);

  const lines = body.split('\n').map(l => l.replace(/\s+$/, ''))
    .filter(l => !UG_CHROME_RE.some(r => r.test(l)));

  let cur = null;           // current section
  let seenSection = false;
  let pendingNote = [];
  let gap = false; // a blank line inside a section: what follows may be an unlabeled part
  const section = name => { flushNote(); cur = { name, items: [] }; song.sections.push(cur); };
  const ensure = () => { if (!cur) section(''); };
  const flushNote = () => {
    if (pendingNote.length && cur) cur.items.push({ type: 'note', text: pendingNote.join(' ').replace(/\s+/g, ' ').trim() });
    pendingNote = [];
  };
  const looksLikeNote = (line) => {
    const inInstrumental = cur && /intro|outro|solo|instrumental|interlude|riff/i.test(cur.name);
    return (inInstrumental && line.trim().split(/\s+/).length >= 5) || NOTE_HINT_RE.test(line) || line.trim().length > 72;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { flushNote(); if (cur && cur.items.length) gap = (gap || 0) + 1; continue; }

    // Preamble metadata before the first section.
    if (!seenSection) {
      let m;
      if ((m = t.match(/^capo[:\s]+(?:on\s+)?(\d+)/i))) { if (song.capo == null) song.capo = Number(m[1]); continue; }
      if ((m = t.match(/^key[:\s]+([A-G][#b]?m?)\b/i))) { song.key = song.key || m[1]; continue; }
      if ((m = t.match(/^tuning[:\s]+(.+)$/i))) { song.tuning = song.tuning || m[1]; continue; }
      if (/^chords?:?$/i.test(t)) {
        // A chord-shape chart: optional chord-name line + tab lines. The app draws its own diagrams.
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && isChordLine(lines[j])) j++;
        while (j < lines.length && TAB_RE.test(lines[j])) j++;
        song.skipped.push('Chord shape chart at the top');
        i = j - 1; continue;
      }
      if (song.title && t.toLowerCase().startsWith(song.title.toLowerCase()) && /\s[-–]\s/.test(t)) { continue; }
    }

    // A chord chart line ("Dmaj7   xx022x"): the app draws its own shapes.
    if (/^\s*[A-G]\S*\s+[xX0-9OoQ@]{5,7}\s*$/.test(line)) { if (!song.skipped.includes('Chord shape chart')) song.skipped.push('Chord shape chart'); continue; }
    const sec = sectionName(line);
    if (sec && /^chords?$/i.test(sec)) { gap = false; continue; }
    if (sec) { seenSection = true; gap = false; section(sec); const note = sectionNote(line); if (note) pendingNote.push(note); continue; }
    // After a blank line, new chords or lyrics start an unlabeled part (UG often leaves
    // bridges and repeats unlabeled). Notes and tabs stay with the part above.
    if (gap && seenSection && cur && (isChordLine(line) || !(looksLikeNote(line) || pendingNote.length)) && !TAB_RE.test(line) && !(isChordLine(line) && lines[i + 1] && TAB_RE.test(lines[i + 1]))) { section(''); cur.gap = gap; }
    gap = false;

    // Tab block, optionally with a chord-name line on top.
    if (TAB_RE.test(line) || (isChordLine(line) && lines[i + 1] && TAB_RE.test(lines[i + 1]))) {
      ensure(); flushNote();
      const block = [];
      if (!TAB_RE.test(line)) { block.push(line); i++; }
      while (i < lines.length && TAB_RE.test(lines[i])) { block.push(lines[i]); i++; }
      i--;
      cur.items.push({ type: 'tab', lines: block });
      continue;
    }

    if (isChordLine(line)) {
      ensure(); flushNote();
      const next = lines[i + 1];
      const nextIsLyric = next && next.trim() && !isChordLine(next) && !TAB_RE.test(next) && !sectionName(next);
      // A long chord run over a short lyric that starts at the margin is usually
      // "play these chords, then sing this" (e.g. a closing Break), not chords over words.
      const nChords = line.trim().split(/\s+/).filter(isChord).length;
      // A row with bar lines (| G / Em / |) is something to play, not chords over words.
      const runThenSing = nextIsLyric && ((nChords >= 4 && /^\S/.test(next) && next.trim().length * 2 < line.trim().length) || /^\s*\|/.test(line));
      if (nextIsLyric && !runThenSing) {
        const raw = mergeLine(line, next);
        cur.items.push({ type: 'line', text: tidy(raw), raw, src: [line, next] });
        i++;
      } else {
        cur.items.push({ type: 'line', text: chordOnlyLine(line), src: [line] });
      }
      continue;
    }

    // Plain text: a lyric without chords, or a note from the transcriber.
    ensure();
    if (!seenSection || looksLikeNote(line) || pendingNote.length) { pendingNote.push(t); continue; }
    cur.items.push({ type: 'line', text: t, src: [line] });
  }
  flushNote();

  song.sections = song.sections.filter(s => s.items.length);
  // Join neighbouring unlabeled parts that are both lyrics (a bridge split by a blank line).
  const chordOnly = s => s.items.every(it => it.type === 'line' && !/[a-z]{2}/i.test(it.text.replace(/\[[^\]]*\]/g, '').replace(/\bx\d\b|\(x?\d+x?\)/gi, '')));
  const merged = [];
  for (const s of song.sections) {
    const prev = merged[merged.length - 1];
    if (prev && !prev.name && !s.name && s.gap === 1 && !chordOnly(prev) && !chordOnly(s)) prev.items.push(...s.items);
    else merged.push(s);
  }
  song.sections = merged;
  return song;
}


// Find runs of lines that probably belong to an unlabeled section: a section whose
// lines continue after a chords-only line and a gap (like a bridge with no label).
function findUnlabeled(sections) {
  const flags = [];
  // Only parts with chords or lyrics need a name; a lone transcriber's note doesn't.
  sections.forEach((s, i) => { if (!s.name && s.items.some(it => it.type === 'line' && it.text.trim())) flags.push(i); });
  return flags;
}

export function importText(raw) {
  const text = String(raw || '').replace(/\[\/?(ch|tab)\]/g, ''); // UG's raw markup
  let song;
  const lines = text.split('\n');
  const inlineChordLine = l => { const ms = [...l.matchAll(/\[([^\]]+)\]/g)]; return ms.length && ms.every(m => isChord(m[1].trim())) && /[a-z]/i.test(l.replace(/\[[^\]]*\]/g, '')); };
  const looksChordPro = /\{\s*(title|t|comment|c|start_of_\w+|key|capo)\s*[:}]/i.test(text) || lines.filter(inlineChordLine).length >= 2;
  if (looksChordPro) {
    song = { title: '', artist: '', capo: null, key: '', tuning: '', skipped: [], warnings: [] };
    const meta = (k) => { const m = text.match(new RegExp('\\{\\s*(?:' + k + ')\\s*:\\s*([^}]*)\\}', 'i')); return m ? m[1].trim() : ''; };
    song.title = meta('title|t'); song.artist = meta('artist|subtitle|st'); song.key = meta('key');
    const capo = meta('capo'); song.capo = capo ? Number(capo) || 0 : null; song.tuning = meta('tuning');
    song.sections = parseBody(text);
  } else {
    song = importUGCore(text);
  }
  const body = serializeBody(song.sections);
  const chords = chordsIn(body);
  const suggestions = suggestKeys(chords);
  let key = '';
  const stated = parseKey(song.key);
  if (stated) {
    key = keyName(stated);
    // With a capo or a lowered tuning, a stated key may be the sounding key. If the chords only
    // fit the key once those are taken off, use the shape key the chords are written in.
    const capo = song.capo || 0, tuning = song.tuning || '';
    // The chords decide: whichever key they fit better, as stated or with the capo/tuning taken off.
    if ((capo || tuningShift(tuning) !== null) && !suggestions.includes(key)) {
      const shape = shapesFromSound(key, { capo, tuning });
      if (suggestions.includes(shape) || keyFit(chords, shape) > keyFit(chords, key)) key = shape;
    }
  }
  return {
    title: song.title || '', artist: song.artist || '', key, capo: song.capo || 0,
    tuning: song.tuning || 'Standard', body, sections: parseBody(body),
    keySuggestions: suggestions, unlabeled: findUnlabeled(parseBody(body)),
    skipped: song.skipped || [], keyFromPaste: !!stated
  };
}
