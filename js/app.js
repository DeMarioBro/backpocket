// Back Pocket — app start-up and screen routing.
import * as db from './db.js';
import { toast } from './ui.js';
import { setChordLibrary, hasChordLibraryChoice } from './voicings.js';
import { moveAllShapes } from './songshapes.js';
import { pref, setPref, PREFS } from './prefs.js';

export const APP_VERSION = '1.0.63';

const routes = [
  [/^#\/songs$/, () => import('./views/library.js')],
  [/^#\/song\/([^/?]+)$/, () => import('./views/song.js')],
  [/^#\/stage\/([^/?]+)$/, () => import('./views/stage.js')],
  [/^#\/edit\/([^/?]+)$/, () => import('./views/editor.js')],
  [/^#\/new$/, () => import('./views/editor.js')],
  [/^#\/paste$/, () => import('./views/paste.js')],
  [/^#\/sets$/, () => import('./views/sets.js')],
  [/^#\/set\/([^/?]+)$/, () => import('./views/setdetail.js')],
  [/^#\/backup$/, () => import('./views/backup.js')],
  [/^#\/chords$/, () => import('./views/chords.js')],
  [/^#\/import$/, () => import('./views/importfile.js')]
];
const TABS = { songs: /^#\/songs/, sets: /^#\/sets?(\/|$)/, paste: /^#\/paste/ };
const SHOW_TABS = [/^#\/songs$/, /^#\/sets$/, /^#\/paste$/];

let cleanup = null;
let navToken = 0;
export const state = { playing: false, pendingImport: null };

export function go(hash, { replace = false } = {}) {
  if (replace) { history.replaceState(null, '', hash); route(); }
  else location.hash = hash;
}

function parseHash() {
  const h = location.hash || '#/songs';
  const [path, qs] = h.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { path, query };
}

async function route() {
  const token = ++navToken;
  const { path, query } = parseHash();
  let match = null, loader = null;
  for (const [re, l] of routes) { const m = path.match(re); if (m) { match = m; loader = l; break; } }
  if (!loader) { go('#/songs', { replace: true }); return; }
  const mod = await loader();
  if (token !== navToken) return;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  document.getElementById('overlay').innerHTML = '';
  const app = document.getElementById('app');
  // The old screen stays up until the new one draws over it, so there's never a blank flash.
  const tabbar = document.getElementById('tabbar');
  const showTabs = SHOW_TABS.some(re => re.test(path));
  tabbar.hidden = !showTabs;
  document.body.classList.toggle('has-tabs', showTabs);
  for (const a of tabbar.querySelectorAll('a')) a.classList.toggle('on', TABS[a.dataset.tab].test(path));
  try {
    cleanup = (await mod.render(app, match.slice(1), query)) || null;
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="view"><div class="empty"><h2>Something went wrong</h2>${String(e.message || e)}<br><br><a class="btn" href="#/songs">Back to Songs</a></div></div>`;
  }
}

// Light / dark / follow the phone's setting.
let themePref = 'auto';
const mq = window.matchMedia('(prefers-color-scheme: dark)');
// The colour behind the iPhone clock is fixed when the Home Screen app starts, so when light/dark
// actually changes we restart the page (same screen) to repaint it. The status line is set from
// the inline script in index.html before anything draws.
export function applyTheme(pref) {
  if (pref) themePref = pref;
  const dark = themePref === 'dark' || (themePref === 'auto' && mq.matches);
  const was = document.documentElement.dataset.theme;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.remove());
  const tc = document.createElement('meta'); tc.name = 'theme-color'; tc.content = dark ? '#050505' : '#FEFDFB';
  document.head.append(tc);
  setPref('theme', themePref);
  if (themeReady && was && was !== document.documentElement.dataset.theme && isHomeScreenApp() && !state.playing) {
    setTimeout(() => location.reload(), 150);
  }
}
let themeReady = false;
const isHomeScreenApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
mq.addEventListener ? mq.addEventListener('change', () => applyTheme()) : mq.addListener(() => applyTheme());
// Coming back to the app after changing the phone's appearance in Settings.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && themeReady) applyTheme(); });

// Stop iOS from zooming the whole page on pinch; the song view handles pinch itself.
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });

async function start() {
  // 1.0.62: text size, speed and diagram size move out of the songs to this device. First, before
  // anything saves a song (saving now leaves them out).
  try { await db.moveViewsToDevice(); } catch (e) { /* songs open with this device's defaults */ }
  // 1.0.62: device preferences once kept in the database move to prefs.js (one place).
  try {
    const old = { theme: 'theme', chordLibrary: 'chordLib', speedStep: 'speedStep', sidebar: 'sidebar', lastExport: 'lastExport' };
    for (const [name, k] of Object.entries(old)) {
      const v = await db.getSetting(k, undefined);
      if (v === undefined) continue;
      if (localStorage.getItem(PREFS[name].key) == null) setPref(name, v);
      await db.del('settings', k);
    }
  } catch (e) { /* keep the defaults */ }
  applyTheme(pref('theme'));
  // Chord library default: an existing library (Jeff's devices) keeps Jeff's shapes; a brand-new
  // install (a friend trying the app) starts with built-in shapes. Changeable in the gear screen.
  try {
    if (!hasChordLibraryChoice()) setChordLibrary((await db.getAll('songs')).length ? 'jeff' : 'builtin');
  } catch (e) { /* keep the default */ }
  // The Unchecked tag was renamed Review (1.0.24). Rename it on any song that still has it,
  // including songs that arrive later from an older backup file.
  try {
    for (const sg of await db.getAll('songs')) {
      if ((sg.tags || []).includes('Unchecked')) {
        sg.tags = [...new Set(sg.tags.map(t => t === 'Unchecked' ? 'Review' : t))];
        sg.updatedAt = db.now(); await db.put('songs', sg);
      }
    }
  } catch (e) { /* leave tags as they are */ }
  // Song-specific chord shapes now live on each song (1.0.61).
  try { await moveAllShapes(); } catch (e) { /* songs keep their picks as they are */ }
  themeReady = true;
  db.requestPersistence();
  window.addEventListener('hashchange', route);
  if (!location.hash) history.replaceState(null, '', '#/songs');
  route();
  registerSW();
}

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  // Only an update should reload the page, not the very first install.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) w.postMessage('skipWaiting');
      });
    });
  }).catch(() => { /* offline or unsupported */ });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !hadController) return;
    const reload = () => { if (reloaded) return; reloaded = true; sessionStorage.setItem('bp-updated', '1'); location.reload(); };
    // Never reload in the middle of a song that's scrolling.
    if (!state.playing) reload();
    else { const t = setInterval(() => { if (!state.playing) { clearInterval(t); reload(); } }, 2000); }
  });
  if (sessionStorage.getItem('bp-updated')) { sessionStorage.removeItem('bp-updated'); setTimeout(() => toast('Back Pocket was updated'), 600); }
}

start();
