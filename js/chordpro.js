// Back Pocket — the song text format (ChordPro) and how it is laid out on screen.
// A song body is plain ChordPro: [G]chords inline, {comment: Verse 1} section labels,
// {start_of_tab}…{end_of_tab} blocks and {comment_italic: …} notes.

export function parseBody(body) {
  const sections = [];
  let cur = null, tab = null;
  const ensure = () => { if (!cur) { cur = { name: '', items: [] }; sections.push(cur); } };
  for (const raw of String(body || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (tab) {
      if (/^\{\s*(end_of_tab|eot)\s*\}$/i.test(line.trim())) { cur.items.push({ type: 'tab', lines: tab }); tab = null; }
      else tab.push(raw.replace(/\s+$/, ''));
      continue;
    }
    const d = line.trim().match(/^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i);
    if (d) {
      const k = d[1].toLowerCase(), v = d[2] || '';
      if (k === 'comment' || k === 'c' || k === 'start_of_verse' || k === 'start_of_chorus' || k === 'start_of_bridge' || k === 'section') {
        cur = { name: v || (k.includes('chorus') ? 'Chorus' : k.includes('bridge') ? 'Bridge' : k.includes('verse') ? 'Verse' : ''), items: [] };
        sections.push(cur);
      } else if (k === 'comment_italic' || k === 'ci') { ensure(); cur.items.push({ type: 'note', text: v }); }
      else if (k === 'start_of_tab' || k === 'sot') { ensure(); tab = []; }
      continue; // other directives (title, key…) live in the song's fields
    }
    if (!line.trim()) continue;
    ensure();
    cur.items.push({ type: 'line', text: line });
  }
  if (tab && cur) cur.items.push({ type: 'tab', lines: tab });
  return sections.filter(s => s.items.length || s.name);
}

export function serializeBody(sections) {
  const out = [];
  sections.forEach((s, i) => {
    if (out.length) out.push('');
    // An unlabeled part after another part keeps its boundary with an empty label.
    if (s.name) out.push('{comment: ' + s.name + '}');
    else if (i > 0) out.push('{comment: }');
    for (const it of s.items) {
      if (it.type === 'line') out.push(it.text);
      else if (it.type === 'note') out.push('{comment_italic: ' + it.text + '}');
      else if (it.type === 'tab') { out.push('{start_of_tab}', ...it.lines, '{end_of_tab}'); }
    }
  });
  return out.join('\n') + '\n';
}

// "[G]Porch light's [D]on" -> {lyric:"Porch light's on", chords:[{pos:0,name:'G'},{pos:14,name:'D'}]}
export function splitLine(text) {
  let lyric = '';
  const chords = [];
  const re = /\[([^\]]*)\]|([^\[]+)/g; let m;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) { if (m[1].trim()) chords.push({ pos: lyric.length, name: m[1].trim() }); }
    else lyric += m[2];
  }
  return { lyric, chords };
}

export function joinLine(lyric, chords) {
  const sorted = [...chords].sort((a, b) => a.pos - b.pos);
  let out = '', last = 0;
  for (const c of sorted) {
    const pos = Math.min(c.pos, Math.max(lyric.length, c.pos));
    if (pos > lyric.length) { out += lyric.slice(last) + ' '.repeat(pos - lyric.length); last = lyric.length; }
    else { out += lyric.slice(last, pos); last = pos; }
    out += '[' + c.name + ']';
  }
  return out + lyric.slice(last);
}

// Lay a line out as words for the song view. A word never breaks across lines and
// every chord stays attached to the syllable it sits on.
// Returns {chordOnly, hasChords, words:[{parts:[{chord, text}]}]}
export function layoutLine(text, mapChord) {
  const { lyric, chords } = splitLine(text);
  // Chords that share a spot ([E][F#m7]) are all kept, in order.
  const at = {}, show = n => mapChord ? mapChord(n) : n;
  for (const c of chords) (at[c.pos] = at[c.pos] || []).push(show(c.name));
  const hasChords = chords.length > 0;
  const marker = lyric.trim();
  if (hasChords && (!marker || /^(\(?\s*x\s?\d+\s*\)?|\(?\d+\s?x\)?|\|+|%)$/i.test(marker))) {
    // Chords only (an intro or a run), plus a repeat marker like "x2" if there is one.
    const words = chords.map(c => ({ parts: [{ chord: show(c.name), text: '' }] }));
    if (marker) words.push({ parts: [{ chord: '', text: marker }], marker: true });
    return { chordOnly: true, hasChords, words };
  }
  const words = [];
  let cur = null;
  for (let i = 0; i < lyric.length; i++) {
    if (!cur) cur = { parts: [] };
    if (at[i]) at[i].forEach(ch => cur.parts.push({ chord: ch, text: '', pos: i }));
    else if (!cur.parts.length) cur.parts.push({ chord: '', text: '', pos: i });
    cur.parts[cur.parts.length - 1].text += lyric[i];
    if (lyric[i] === ' ' && lyric[i + 1] !== ' ') { words.push(cur); cur = null; }
  }
  if (cur) words.push(cur);
  Object.keys(at).map(Number).filter(p => p >= lyric.length).sort((a, b) => a - b)
    .forEach(p => at[p].forEach(ch => words.push({ parts: [{ chord: ch, text: ' ', pos: p }] })));
  // A long chord over a short word may hang over the next word instead of pushing it away,
  // as long as it doesn't run into the next chord (or off the end of the line). Only then does
  // its part get 'fit' and take the chord's full width. Mono letters are ~0.6em; a chord label
  // is ~0.53em a letter plus ~0.65em of padding.
  // The last chord always hangs; if it runs past the end of the lyric, the line gets that much
  // padding at its end (tail, in em) rather than a gap in the middle.
  const withChord = words.flatMap(w => w.parts).filter(pt => pt.chord);
  let tail = 0;
  withChord.forEach((pt, k) => {
    const next = withChord[k + 1];
    const need = pt.chord.length * 0.53 + 0.65;
    if (next) { if (need > (next.pos - pt.pos) * 0.6 - 0.1) pt.fit = true; }
    else tail = Math.max(0, need - (Math.max(lyric.length, pt.pos + 1) - pt.pos) * 0.6);
  });
  return { chordOnly: false, hasChords, words, tail: Math.round(tail * 100) / 100 };
}
