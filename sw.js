// Back Pocket service worker: keeps the app working offline and updates it
// the next time it's opened with an internet connection.
// The PDF import engines (vendor/) live in their own cache, kept across app updates: they're big
// and rarely change. Bump VENDOR when they do.
const VENDOR = 'bp-vendor-1';
const VERSION = 'bp-ab7c0fdea8';
const FILES = [
  './',
  'css/app.css',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'index.html',
  'js/app.js',
  'js/backup.js',
  'js/chartocr.js',
  'js/chordpro.js',
  'js/db.js',
  'js/importer.js',
  'js/pdfimport.js',
  'js/pdfshapes.js',
  'js/pitch.js',
  'js/pluck.js',
  'js/prefs.js',
  'js/songshapes.js',
  'js/subs.js',
  'js/theory.js',
  'js/ugshortcut.js',
  'js/ui.js',
  'js/views/backup.js',
  'js/views/chords.js',
  'js/views/common.js',
  'js/views/editor.js',
  'js/views/importfile.js',
  'js/views/library.js',
  'js/views/paste.js',
  'js/views/playback.js',
  'js/views/setdetail.js',
  'js/views/sets.js',
  'js/views/song.js',
  'js/views/song/chordsheet.js',
  'js/views/song/gestures.js',
  'js/views/song/sheets.js',
  'js/views/song/sidebar.js',
  'js/views/song/subsheet.js',
  'js/views/stage.js',
  'js/voicings.js',
  'manifest.webmanifest',
  'voicings.json',
];

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's own HTTP cache, so an update never mixes old and new files.
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== VENDOR).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

// App files come from the cache first (instant, works offline).
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.includes('/vendor/')) {
    e.respondWith(caches.open(VENDOR).then(c => c.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok) c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  // The voicings library changes between app releases, so get the newest copy when online.
  if (new URL(req.url).pathname.endsWith('/voicings.json')) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || Response.error())));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
