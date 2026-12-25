/* TattleTale NYC service worker: works offline after the first visit. */
const VERSION = 'tt-v21';
// The plate reader's five big files (28 MB as sent) have a cache of their own, so a new release of the app does not
// download them again. ocr-worker.js fills it (it also reads from it, so the files are kept even when they were asked
// for before this worker took charge of the page, as on a first visit). Change the name here and in ocr-worker.js
// together, and only when one of those files changes.
const MODELS = 'tt-models-1';
const BIG = /\/(vendor\/ort-wasm-simd-threaded\.wasm|models\/[\w.-]+\.onnx)$/;
const SHELL = ['./', 'index.html', 'app.js', 'ocr-worker.js', 'lib/exifr.lite.umd.js', 'lib/geocode.js', 'lib/mp4meta.js', 'lib/ai.js', 'lib/report.js', 'lib/idling.js', 'lib/sms311.js', 'lib/capture.js', 'lib/store.js', 'lib/queue.js', 'lib/backup.js', 'lib/misses.js', 'lib/followup.js', 'lib/redact.js', 'lib/record.js', 'lib/followup-ui.js', 'lib/phonecheck.js', 'check/test-plate.png', 'redact-worker.js', 'config.js', 'manifest.webmanifest', 'vendor/ort.wasm.min.js', 'vendor/ort-wasm-simd-threaded.mjs', 'models/keys.txt', 'geo/intersections.json', 'icons/icon-192.png', 'icons/icon-512.png', 'geo/index.json', 'geo/station-houses.json'];
// The face detector a record needs (232 KB, models/face-det.onnx) is fetched on the first visit and kept with the
// reader's files, so plates and faces can be covered with no signal later. If it cannot be fetched, the app still
// installs: a record then leaves its photos out (redact-worker.js fails closed).
const FACE = 'models/face-det.onnx';
const keepFace = () => caches.open(MODELS).then(async c => { if (!(await c.match(new URL(FACE, self.location).href))) await c.add(FACE); }).catch(() => {});
// no-cache, here and for the app's own files below: ask the server each time. The browser may otherwise answer from its own
// copy, up to ten minutes old, and a new release would be kept with the old release's app.js in it. Scripts are asked for
// by release (app.js?v=tt-v21), as index.html does, so what the browser remembers of one release never runs in another,
// also after a way back; each is kept once, under its plain name. All of them, or the install fails and the old one stays.
const plain = url => { const u = new URL(url, self.location); u.search = ''; return u.href; };
const keepShell = async c => {
  const got = await Promise.all(SHELL.map(async f => { const r = await fetch(new Request(/\.js$/.test(f) ? `${f}?v=${VERSION}` : f, { cache: 'no-cache' })); if (!r.ok) throw new Error(`${f}: ${r.status}`); return [f, r]; }));
  await Promise.all(got.map(([f, r]) => c.put(plain(f), r)));
};
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(keepShell).then(keepFace).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys(), models = await caches.open(MODELS);
    // releases up to tt-v12 kept the reader's files in the release's own cache: carry them over before it is dropped
    for (const k of keys.filter(k => /^tt-v\d+$/.test(k) && k !== VERSION)) {
      try { const c = await caches.open(k); for (const req of await c.keys()) if (BIG.test(new URL(req.url).pathname) && !(await models.match(req))) { const r = await c.match(req); if (r) await models.put(req, r); } } catch (err) {}
    }
    await Promise.all(keys.filter(k => /^(tt|curb)-/.test(k) && ![VERSION, MODELS, 'tt-share'].includes(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // photos and videos shared to TattleTale from the gallery or camera app
  if (e.request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const form = await e.request.formData();
        const files = form.getAll('media').filter(x => x && typeof x !== 'string');
        if (files.length) {
          const c = await caches.open('tt-share');
          for (let i = 0; i < files.length; i++) { const f = files[i]; await c.put('shared-media-' + i, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'shared'), 'x-modified': String(f.lastModified || Date.now()) } })); }
        }
        // text alone: 311's reply shared from Messages, read for its service request number (lib/sms311.js)
        const text = String(form.get('text') || ''), title = String(form.get('title') || '');
        if (!files.length && (text || title)) await (await caches.open('tt-share')).put('shared-text', new Response(JSON.stringify({ at: Date.now(), title: title.slice(0, 500), text: text.slice(0, 4000) }), { headers: { 'content-type': 'application/json' } }));
      } catch (err) {}
      return Response.redirect(new URL('./#shared', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const heavy = /\/(vendor|models|geo|icons)\//.test(url.pathname);
  if (BIG.test(url.pathname)) {
    // kept copy first; the reader's worker stores what it downloads, so nothing is written twice
    e.respondWith(caches.open(MODELS).then(async c => (await c.match(e.request)) || fetch(e.request)));
  } else if (heavy) {
    e.respondWith(caches.open(VERSION).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  } else {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(VERSION).then(c => c.put(plain(url), copy))); } return r; }).catch(() => caches.match(plain(url)).then(m => m || caches.match('index.html'))));
  }
});
