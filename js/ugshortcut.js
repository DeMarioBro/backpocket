// The script for the "Send to Back Pocket" iPhone Shortcut (action: Run JavaScript on Web Page).
// It runs on an Ultimate Guitar song page in Safari and hands back the song as text that
// Back Pocket's paste importer understands: a short header, then the song between ``` fences.
export const UG_SCRIPT = `var out = '';
try {
  var el = document.querySelector('.js-store');
  var d = el && JSON.parse(el.getAttribute('data-content'));
  var p = d && d.store && d.store.page && d.store.page.data;
  var tv = p && p.tab_view, tab = p && p.tab;
  var c = tv && tv.wiki_tab && tv.wiki_tab.content;
  if (c) {
    var m = tv.meta || {}, info = [];
    if (m.tuning && m.tuning.value) info.push('Tuning: ' + m.tuning.value);
    if (tab && tab.tonality_name) info.push('Key: ' + tab.tonality_name);
    if (m.capo) info.push('Capo: ' + m.capo);
    out = (tab ? tab.song_name + ' Chords\\nby ' + tab.artist_name + '\\n' : '') + info.join(' ') +
      '\\n\`\`\`\\n' + c.replace(/\\[\\/?(ch|tab)\\]/g, '') + '\\n\`\`\`';
  }
} catch (e) {}
if (!out) {
  var pre = document.querySelector('pre');
  var h = document.querySelector('h1');
  if (pre) out = (h ? h.innerText + '\\n' : '') + '\`\`\`\\n' + pre.innerText + '\\n\`\`\`';
}
completion(out || 'Back Pocket could not find a song on this page.');`;
