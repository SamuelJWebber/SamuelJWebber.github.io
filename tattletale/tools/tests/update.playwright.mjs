// The update a rider's phone makes when this branch replaces the live release, in headless Chromium:
//   node tools/tests/update.playwright.mjs [--old <a folder holding the old release's files>] [--ref <commit, or v14>]
// (from the repository's root). --ref is the live release's commit in this repository, by default LIVE below; v14 is the
// release before it, which a phone that has not opened the app since 2026-12-23 still has. Run both before a release.
// One server, one address (http://localhost:<port>/tattletale/, as GitHub Pages serves it, max-age=600), one browser
// profile kept on disk, like a phone. The old release (git archive of --ref) is served first; data is made through its
// own code (reports with photos, a second look, a queue of 12 drafts with 1-3 MB photos, bad reads, settings, a photo
// shared in); then the served folder is switched to this worktree and the page is reloaded the way a phone reloads.
// Every field, every photo's SHA-256, the queue order, the bad reads, the settings and the caches are compared.
// Also: an update whose download fails half-way, two tabs across the update, and going back to the old release.
// Synthetic only: TST plates, pictures of noise. No name but this machine's is found, so nothing leaves it. (Not by
// Playwright's route(): that switches the browser's own cache off, and step (e) then tests nothing.)
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const NEW = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
// tt-v16, live since 2026-12-24 (site commit 2076409): the commit here whose files are the ones served. Change it when a
// release is published, and MARK to a name only the newer code has.
const LIVE = '978ba4af011d7deb204586de0a3fab974371ec86';
const V14 = '6d508d6812b4a38532ff7054a5f2a85e41b96e78';
const REF = arg('--ref', LIVE) === 'v14' ? V14 : arg('--ref', LIVE);
const MARK = 'TTSms', MARK_FILE = 'lib/sms311.js'; // tells the new code from the old in a running page
const results = [], notes = [];
let now = ''; // the step a page error came in
const step = async (name, fn) => { const t = Date.now(); now = name.slice(0, 60); try { await fn(); results.push(['ok', name, Date.now() - t]); } catch (e) { results.push(['FAIL', name, Date.now() - t, String(e.message).slice(0, 900)]); } };

// ---------- the old release, as a folder ----------
function oldRelease() {
  if (arg('--old')) return path.resolve(arg('--old'));
  const repo = NEW;
  const sha = spawnSync('git', ['rev-parse', '--short', REF], { cwd: repo, encoding: 'utf8' }).stdout.trim();
  if (!sha) throw new Error(`cannot find ${REF}`);
  const dir = path.join(os.tmpdir(), `tt-update-old-${sha}`), app = path.join(dir, 'tattletale');
  if (fs.existsSync(path.join(app, 'sw.js'))) return app;
  fs.mkdirSync(dir, { recursive: true });
  const a = spawnSync('git', ['archive', '--prefix=tattletale/', '-o', path.join(dir, 'old.tar'), REF], { cwd: repo, encoding: 'utf8' });
  if (a.status) throw new Error('git archive failed: ' + a.stderr);
  const x = spawnSync('tar', ['-xf', 'old.tar'], { cwd: dir, encoding: 'utf8' }); // a relative name: no drive letter for tar to misread
  if (x.status) throw new Error('tar failed: ' + x.stderr);
  fs.rmSync(path.join(dir, 'old.tar'));
  return app;
}
const OLD = oldRelease();
if (fs.existsSync(path.join(OLD, MARK_FILE))) throw new Error(`the old release has ${MARK_FILE} too: choose another MARK`);
const verOf = dir => fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').match(/const VERSION = '([^']+)'/)[1];
const V_OLD = verOf(OLD), V_DISK = verOf(NEW), BUMPED = V_DISK !== V_OLD;
// Unbumped, the branch is served as the bumped copy would be (sw.js and app.js with the next version), and the last
// step fails: shipped as it is, the new worker would fill the old release's cache in place (see the report).
const V_NEW = BUMPED ? V_DISK : 'tt-v' + (Number(V_OLD.replace(/\D/g, '')) + 1);
const BIG = /^(vendor\/ort-wasm-simd-threaded\.wasm|models\/(det|rec|plate-det|plate-rec)\.onnx)$/;

// ---------- one server, one address; the folder behind it is switched ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.txt': 'text/plain', '.onnx': 'application/octet-stream' };
let ROOT = OLD; const hits = []; const fail = new Map(); // fail: file -> how many more times to answer 500
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!name.startsWith('/tattletale/')) { res.writeHead(404); res.end(); return; }
  let rel = name.slice('/tattletale/'.length); if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const root = ROOT, file = path.resolve(root, rel);
  if (!(file + path.sep).startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  hits.push({ rel, root: root === OLD ? 'old' : 'new', sw: req.headers['service-worker'] === 'script' });
  if (fail.get(rel) > 0) { fail.set(rel, fail.get(rel) - 1); res.writeHead(500, { 'content-type': 'text/plain' }); res.end('server error'); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end(); return; }
    let body = buf;
    if (root === NEW && !BUMPED && (rel === 'sw.js' || rel === 'app.js')) body = Buffer.from(buf.toString('utf8').split(`'${V_OLD}'`).join(`'${V_NEW}'`));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    res.end(body);
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${server.address().port}/tattletale/`;
const since = n => hits.slice(n);
const bigHits = list => list.filter(h => BIG.test(h.rel)).map(h => h.rel);

// ---------- what is on the phone, read straight from storage (not through either release's code) ----------
async function snapIn() {
  const q = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
  const names = (await indexedDB.databases()).map(d => d.name);
  const open = n => q(indexedDB.open(n));
  const out = { reports: [], photos: {}, misses: [], ls: {}, dbVersion: 0 };
  if (names.includes('tt-tattletale')) {
    const db = await open('tt-tattletale'); out.dbVersion = db.version;
    out.reports = (await q(db.transaction('tt-reports').objectStore('tt-reports').getAll())).sort((a, b) => (a.id < b.id ? -1 : 1));
    const os = db.transaction('tt-photos').objectStore('tt-photos'), kr = os.getAllKeys(), vr = os.getAll();
    const [keys, vals] = await Promise.all([q(kr), q(vr)]);
    for (let i = 0; i < keys.length; i++) out.photos[String(keys[i])] = { sha: await hex(vals[i]), size: vals[i].size, type: vals[i].type };
    db.close();
  }
  if (names.includes('tt-misses')) {
    const db = await open('tt-misses');
    const all = db.objectStoreNames.contains('misses') ? await q(db.transaction('misses').objectStore('misses').getAll()) : [];
    for (const { blob, ...m } of all.sort((a, b) => (a.id < b.id ? -1 : 1))) out.misses.push({ ...m, blobSha: blob ? await hex(blob) : '', blobSize: blob ? blob.size : 0 });
    db.close();
  }
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out.ls[k] = localStorage.getItem(k); }
  out.caches = (await caches.keys()).sort();
  const list = async n => (out.caches.includes(n) ? (await (await caches.open(n)).keys()).map(r => new URL(r.url).pathname.replace(/^\/tattletale\//, '')).sort() : null);
  out.models = await list('tt-models-1');
  out.shell = {}; for (const n of out.caches.filter(n => /^tt-v\d+/.test(n))) out.shell[n] = await list(n);
  out.share = [];
  if (out.caches.includes('tt-share')) { const c = await caches.open('tt-share'); for (const r of await c.keys()) { const m = await c.match(r); out.share.push({ url: new URL(r.url).pathname, sha: await hex(await m.clone().blob()), name: m.headers.get('x-name'), type: m.headers.get('content-type') }); } }
  return out;
}
const snap = p => p.evaluate(snapIn);
const queueOrder = reports => reports.filter(r => r.status === 'queued').sort((a, b) => String(a.observedAt || '').localeCompare(String(b.observedAt || ''))).map(r => r.id);
// no report claims a photo that is not there
function claims(s) {
  const bad = [];
  for (const r of s.reports) {
    if (r.photoKept && !s.photos[r.id]) bad.push(`${r.id} says photoKept`);
    for (const k of r.rechecks || []) if (k.photo && !s.photos[k.photo]) bad.push(`${r.id} second look ${k.photo}`);
  }
  return bad;
}
// every field and photo of `a` is in `b` unchanged; fields `b` added are listed, not refused
function sameData(a, b, label) {
  const byId = new Map(b.reports.map(r => [r.id, r])), added = new Set();
  assert.equal(b.reports.length, a.reports.length, `${label}: ${a.reports.length} reports before, ${b.reports.length} after`);
  for (const r of a.reports) {
    const n = byId.get(r.id); assert.ok(n, `${label}: report ${r.id} is gone`);
    for (const [k, v] of Object.entries(r)) assert.deepEqual(n[k], v, `${label}: report ${r.id} field ${k} changed`);
    for (const k of Object.keys(n)) if (!(k in r)) added.add(k);
  }
  assert.deepEqual(Object.keys(b.photos).sort(), Object.keys(a.photos).sort(), `${label}: the photo keys differ`);
  for (const [k, p] of Object.entries(a.photos)) assert.deepEqual(b.photos[k], p, `${label}: photo ${k} changed`);
  assert.deepEqual(b.misses, a.misses, `${label}: the bad reads differ`);
  for (const [k, v] of Object.entries(a.ls)) assert.equal(b.ls[k], v, `${label}: localStorage ${k} changed`);
  assert.deepEqual(b.share, a.share, `${label}: tt-share changed`);
  for (const m of a.models || []) assert.ok((b.models || []).includes(m), `${label}: ${m} left tt-models-1`);
  assert.deepEqual(queueOrder(b.reports), queueOrder(a.reports), `${label}: the queue order changed`);
  if (added.size) notes.push(`${label}: fields added to existing reports: ${[...added].join(', ')}`);
}

// ---------- the browser: a profile on disk, like the phone's ----------
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-update-profile-'));
const { defaultBrowserType, ...PIXEL } = devices['Pixel 7']; void defaultBrowserType;
const ctx = await chromium.launchPersistentContext(PROFILE, { ...PIXEL, args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], geolocation: { latitude: 40.7226, longitude: -73.9982, accuracy: 8 }, permissions: ['geolocation', 'camera'] });
const errors = [];
const watch = (p, label) => { p.on('pageerror', e => errors.push(`${label}: ${e.message} (in "${now}")`)); return p; };
try {
  await ctx.addInitScript(() => {
    window.__curbTest = {};
    // pictures of noise (they compress badly, so a photo is big), with a TST label
    window.__noise = (w, h, seed, label) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data; let s = seed >>> 0 || 1;
      for (let i = 0; i < d.length; i += 4) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = s & 255; d[i + 1] = (s >>> 8) & 255; d[i + 2] = (s >>> 16) & 255; d[i + 3] = 255; }
      g.putImageData(img, 0, 0); g.fillStyle = '#fff'; g.fillRect(30, 30, 700, 110); g.fillStyle = '#000'; g.font = '80px sans-serif'; g.fillText(label, 40, 115); return c;
    };
    window.__jpeg = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q));
  });
  const cdp = await ctx.newCDPSession(ctx.pages()[0] || await ctx.newPage());
  // the phone opens the app hours after the merge: nothing of the old release is left in the HTTP cache
  const hoursLater = () => cdp.send('Network.clearBrowserCache');
  const ready = p => p.waitForFunction(() => typeof store !== 'undefined' && store.backend && document.querySelector('#view-report'), null, { timeout: 30000 });
  const cachesNow = p => p.evaluate(() => caches.keys());
  // waitForFunction does not wait for a promise to settle (a promise is truthy): poll from here instead
  const until = async (p, fn, a, what, ms = 60000) => { const t = Date.now(); for (;;) { const v = await p.evaluate(fn, a).catch(() => null); if (v) return v; if (Date.now() - t > ms) throw new Error(`waited ${ms / 1000} s for ${what}`); await p.waitForTimeout(250); } };
  // the release `name` is in charge: its cache is filled and the cache of `gone` was dropped
  const waitCache = (p, name, gone) => until(p, async ([n, g]) => { const k = await caches.keys(); return k.includes(n) && !k.includes(g) && (await (await caches.open(n)).keys()).length > 0 && k; }, [name, gone], `${name} to take over from ${gone}`);
  // Which release's scripts a page runs, by the text of its functions: 'old', 'new', or a mix, with the first few that do
  // not belong. A page of one release with a script of another is a fault even when nothing throws.
  const release = dir => ['app.js', ...fs.readdirSync(path.join(dir, 'lib')).filter(f => f.endsWith('.js')).map(f => 'lib/' + f)].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n').split(`'${V_OLD}'`).join('V').split(`'${V_NEW}'`).join('V');
  const TEXTS = { old: release(OLD), new: release(NEW) };
  const runs = async p => {
    const fns = (await p.evaluate(() => Object.getOwnPropertyNames(window).filter(k => !k.startsWith('__') && typeof window[k] === 'function').map(k => [k, String(window[k])]))).filter(([, t]) => /^(async )?function/.test(t) && !/\[native code\]/.test(t)).map(([k, t]) => [k, t.split(`'${V_OLD}'`).join('V').split(`'${V_NEW}'`).join('V')]);
    if (fns.length < 100) return `only ${fns.length} functions: app.js did not run`;
    const alien = Object.fromEntries(Object.entries(TEXTS).map(([r, text]) => [r, fns.filter(([, t]) => !text.includes(t)).map(x => x[0])]));
    const page = await p.evaluate(m => !!document.querySelector(`script[src^="${m}"]`), MARK_FILE) ? 'new' : 'old';
    return !alien[page].length ? page : `the ${page} page with other scripts (${alien[page].slice(0, 5).join(', ')})`;
  };
  const page = watch(ctx.pages()[0], 'tab 1');

  // ---------- 1. the live release, as the rider has it ----------
  let before = null, ids = {};
  await step(`old release ${V_OLD} installs, takes the page and fills its caches (the reader's files in tt-models-1)`, async () => {
    await page.goto(BASE); await ready(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 });
    await page.waitForFunction(() => ocr.done, null, { timeout: 120000 });
    await waitCache(page, V_OLD, '-none-');
    const s = await snap(page);
    assert.ok(s.shell[V_OLD].length >= 20, `${V_OLD} holds ${s.shell[V_OLD].length} files`);
    for (const f of ['vendor/ort-wasm-simd-threaded.wasm', 'models/det.onnx', 'models/rec.onnx', 'models/plate-det.onnx', 'models/plate-rec.onnx']) assert.ok(s.models.includes(f), `${f} is not in tt-models-1: ${s.models}`);
    notes.push(`old release: reader files asked of the server ${bigHits(hits).length} times on the first visit`);
  });

  await step('old release: its own code makes 4 reports with photos (2 sent, 1 opened, 1 saved), a second look, 12 queued drafts of 1-3 MB, 2 bad reads, settings, a shared photo', async () => {
    ids = await page.evaluate(async version => {
      const noise = window.__noise, jpeg = window.__jpeg;
      // a JPEG between 1 and 3 MB
      const sized = async (seed, label) => { let w = 1400; for (;;) { const c = noise(w, Math.round(w * 0.75), seed, label); for (const q of [0.9, 0.8, 0.7, 0.6, 0.5, 0.4]) { const b = await jpeg(c, q); if (b.size <= 3e6 && b.size >= 1e6) return b; if (b.size < 1e6) break; } w = Math.round(w * 1.15); if (w > 3000) throw new Error('no size fits'); } };
      const out = { sent: [], queued: [], misses: [] };
      const mk = async (i, how) => {
        const c = noise(1600, 1200, 100 + i, 'TST10' + i);
        const r = newReport('bike_lane', { observedAt: `2026-12-0${i + 1}T08:1${i}:00`, lat: 40.7226 + i * 0.002, lon: -73.9982 });
        Object.assign(r, { plate: 'TST10' + i, houseNumber: '52' + i, street: 'BROADWAY', borough: 'MANHATTAN', thumb: canvasFrom(c, 240).toDataURL('image/jpeg', 0.6) });
        if (!(await keepPhoto(r, c))) throw new Error('the old release did not keep a photo');
        if (how === 'logged') { r.status = 'logged'; await store.save(r); return r.id; }
        r.message = smsBody(r); r.status = 'opened'; r.channel = 'sms'; r.sentAt = new Date().toISOString(); await store.save(r);
        if (how === 'texted') { const l = store.get(r.id); l.ref = '311-1234567' + i; await store.save(TTReport.confirmSent(l)); }
        return r.id;
      };
      out.sent = [await mk(0, 'texted'), await mk(1, 'texted'), await mk(2, 'opened'), await mk(3, 'logged')];
      // a second look, through the old release's own code (v14: recheck(); since v15 the "Still there: take a photo"
      // button of After 311): its photo is kept as "<id>#k1"
      const look = new File([await jpeg(noise(1200, 900, 777, 'TST100 LOOK'), 0.8)], 'look.jpg', { type: 'image/jpeg', lastModified: Date.now() });
      const give = input => { const dt = new DataTransfer(); dt.items.add(look); input.files = dt.files; };
      if (typeof inRecheck !== 'undefined') {
        inRecheck.click = () => { give(inRecheck); inRecheck.onchange(); };
        await recheck(store.get(out.sent[0]));
      } else {
        const input = document.querySelector('#fu-photo-in'), b = document.createElement('button');
        input.click = () => { give(input); input.dispatchEvent(new Event('change')); };
        b.dataset.fu = 'photo'; b.dataset.id = out.sent[0]; document.body.append(b); b.click(); b.remove();
      }
      for (let t = 0; t < 400 && !(store.get(out.sent[0]).rechecks || []).length; t++) await new Promise(r => setTimeout(r, 100));
      // twelve photos into the queue, through the old release's queueFiles()
      window.__curbTest.readPlate = f => 'TSTQ' + f.name.slice(1, 3);
      const files = [], sizes = [];
      for (let i = 0; i < 12; i++) { const b = await sized(500 + i, 'TSTQ' + i); sizes.push(b.size); files.push(new File([b], `q${String(i).padStart(2, '0')}.jpg`, { type: 'image/jpeg', lastModified: Date.parse('2026-12-10T17:00:00Z') + (12 - i) * 60000 })); }
      await queueFiles(files);
      out.queueOut = { added: window.__curbTest.queue.added.length, merged: window.__curbTest.queue.merged.length, failed: window.__curbTest.queue.failed.length }; out.inSizes = sizes;
      // two bad reads, one with the plate the rider typed
      for (const i of [1, 2]) {
        const c = noise(640, 200, 900 + i, 'TSTM0' + i), blob = await jpeg(c, 0.9);
        out.misses.push(await misses.add({ blob, w: 640, h: 200, read: { plate: 'TSTM0' + i, via: 'live' }, shown: 'TSTM0' + i, truth: '', truthState: '', camera: null, source: 'camera', app: version }));
      }
      await misses.setTruth(out.misses[0], 'TSTM1X', 'NJ');
      settings.still = false; settings.autoLight = true; settings.review = true; saveSettings();
      const sc = await caches.open('tt-share');
      await sc.put('shared-media-0', new Response(await jpeg(noise(800, 600, 55, 'TST SHARE'), 0.8), { headers: { 'content-type': 'image/jpeg', 'x-name': 'shared.jpg', 'x-modified': '1765000000000' } }));
      await new Promise(r => setTimeout(r, 500));
      return out;
    }, V_OLD);
    before = await snap(page);
    assert.deepEqual(ids.queueOut, { added: 12, merged: 0, failed: 0 });
    assert.ok(ids.inSizes.every(n => n >= 1e6 && n <= 3e6), `queued photo sizes ${ids.inSizes}`);
    assert.equal(before.reports.length, 16);
    assert.equal(queueOrder(before.reports).length, 12);
    assert.equal(Object.keys(before.photos).length, 4 + 1 + 12, Object.keys(before.photos).join(' '));
    assert.ok(before.photos[ids.sent[0] + '#k1'], 'the second look kept its photo');
    assert.equal(before.misses.length, 2); assert.equal(before.share.length, 1);
    assert.deepEqual(claims(before), []);
    notes.push(`made by ${V_OLD}: ${before.reports.length} reports, ${Object.keys(before.photos).length} photos, ${(Object.values(before.photos).reduce((n, p) => n + p.size, 0) / 1e6).toFixed(1)} MB of photos; queued inputs ${(ids.inSizes.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} MB`);
  });

  // ---------- 2. the merge: the same address now serves this branch; one shell file fails once ----------
  let mark = hits.length;
  await step('(a) the new worker cannot get one of its files (a 500, once): the app still opens with every report, and the old worker and cache stay', async () => {
    ROOT = NEW; fail.set('redact-worker.js', 1); await hoursLater(); mark = hits.length;
    await page.reload(); await ready(page);
    for (let t = 0; t < 100 && fail.get('redact-worker.js') > 0; t++) await page.waitForTimeout(200);
    assert.equal(fail.get('redact-worker.js'), 0, 'the new worker never asked for redact-worker.js');
    await until(page, () => navigator.serviceWorker.getRegistration().then(r => r && !r.installing && !r.waiting), null, 'the failed install to settle', 30000);
    const c = await cachesNow(page);
    assert.ok(c.includes(V_OLD), `the old cache is gone after a failed install: ${c}`);
    const app = await page.evaluate(m => ({ n: store.all().length, backend: store.backend, follow: typeof window[m] }), MARK);
    assert.equal(app.n, before.reports.length); assert.equal(app.backend, 'indexeddb');
    notes.push(`(a) first load after the merge ran ${app.follow === 'object' ? 'the NEW app code' : 'the OLD app code'} under the old worker (its fetch is network-first); caches then: ${c.join(', ')}`);
  });
  await step('(a) offline right after the failed install: the old worker still opens the app with every report', async () => {
    await ctx.setOffline(true);
    try { await page.reload(); await ready(page); assert.equal(await page.evaluate(() => store.all().length), before.reports.length); assert.match(await runs(page), /^(old|new)$/, 'a page and scripts of two releases'); }
    finally { await ctx.setOffline(false); }
  });
  await step(`(a) the next visit recovers: ${V_NEW} installs, takes over and drops ${V_OLD}; reload again`, async () => {
    await page.reload(); await ready(page);
    await waitCache(page, V_NEW, V_OLD);
    await page.reload(); await ready(page);
    const s = await snap(page);
    const sw = fs.readFileSync(path.join(NEW, 'sw.js'), 'utf8'), shell = JSON.parse(sw.match(/const SHELL = (\[[^\]]*\]);/)[1].replace(/'/g, '"'));
    for (const f of shell.filter(f => f !== './')) assert.ok(s.shell[V_NEW].includes(f), `${f} is not in ${V_NEW}`);
  });

  let after = null;
  await step('update: every report, field by field; every photo, byte by byte; the queue order; second looks; bad reads; settings; tt-share', async () => {
    after = await snap(page);
    sameData(before, after, 'after the update');
    assert.deepEqual(claims(after), []);
    assert.equal(after.dbVersion, before.dbVersion, 'the report database was upgraded: the old release could no longer open it');
  });
  await step('update: the reader\'s five big files stay in tt-models-1 and are not downloaded again; the face detector is added', async () => {
    const big = bigHits(since(mark));
    assert.deepEqual(big, [], `downloaded again: ${big}`);
    assert.ok(after.models.includes('models/face-det.onnx'), `tt-models-1: ${after.models}`);
    notes.push(`update: files asked of the server from the merge to here: ${since(mark).length} (${[...new Set(since(mark).map(h => h.rel))].length} distinct)`);
  });
  await step('update: the new app lists the queue in the same order and opens My reports; "After 311" draws for an old report without follow', async () => {
    const q = await page.evaluate(() => queued().map(r => r.id));
    assert.deepEqual(q, queueOrder(before.reports));
    await page.evaluate(() => go('log')); await page.waitForSelector('#view-log:not([hidden]) [data-open]');
    const n = await page.$$eval('#view-log [data-open]', b => b.length);
    assert.ok(n >= 4, `My reports lists ${n}`);
    await page.click(`[data-open="${ids.sent[0]}"]`);
    await page.waitForSelector(`[data-fu-panel="${ids.sent[0]}"]`, { timeout: 10000 });
    const look = await page.$$eval(`#view-log .rechecks img, #view-log [data-fu-panel] img`, x => x.length);
    notes.push(`My reports after the update: ${n} rows; the opened report shows ${look} second-look pictures`);
  });

  // ---------- 3. going back: the new code writes its new fields, then the old release is served again ----------
  let mid = null;
  await step('(c) the new code writes its fields: a second look (photo "#k2"), a city row picked, a record\'s hashes', async () => {
    await page.evaluate(async id => {
      const r = store.get(id), c = window.__noise(1200, 900, 4242, 'TST100 LOOK2');
      const key = `${r.id}#k${(r.rechecks || []).length + 1}`, at = new Date();
      const kept = await keepPhoto({ ...r, observedAt: TTReport.toLocalInput(at) }, c, key);
      r.rechecks = [...(r.rechecks || []), { at: at.toISOString(), phoneAt: at.toISOString(), exifAt: '', timeSource: 'phone', lat: r.lat, lon: r.lon, acc: 8, locSource: 'current', plate: r.plate, plateSure: true, seen: 'there', clock: null, thumb: canvasFrom(c, 240).toDataURL('image/jpeg', 0.6), photo: kept ? key : '' }];
      r.follow = { v: TTFollow.VERSION, cands: [{ key: '61239001', created: '2026-12-01T08:15:00', closed: '2026-12-01T08:21:00', result: 'Gone when police came', precinct: 'Precinct 5', complaintType: 'Illegal Parking', descriptor: 'Blocked Bike Lane', match: 'time-place' }] };
      if (!TTFollow.choose(r, '61239001')) throw new Error('choose refused');
      r.follow.record = { madeAt: at.toISOString(), closing: null, look: r.rechecks[r.rechecks.length - 1].at, withRef: true, covers: { first: [], second: [] }, hashes: { record: 'a'.repeat(64), first: 'b'.repeat(64), second: 'c'.repeat(64) } };
      await store.save(r);
    }, ids.sent[0]);
    mid = await snap(page);
    const r = mid.reports.find(x => x.id === ids.sent[0]);
    assert.ok(mid.photos[ids.sent[0] + '#k2'], 'the new second look has its photo');
    assert.equal(r.city.match, 'rider'); assert.ok(r.follow.record.hashes.record);
  });
  await step(`(c) going back: ${V_OLD} served again installs over ${V_NEW}, opens, lists and saves those reports, and keeps every photo and the new fields`, async () => {
    ROOT = OLD; await hoursLater(); mark = hits.length;
    await page.reload(); await ready(page);
    await waitCache(page, V_OLD, V_NEW);
    await page.reload(); await ready(page);
    const n = await page.evaluate(m => (typeof window[m] === 'undefined' ? store.all().length : -1), MARK);
    assert.equal(n, mid.reports.length, 'the old app is not the one running, or it lists a different number of reports');
    await page.evaluate(() => go('log')); await page.waitForSelector('#view-log:not([hidden]) [data-open]');
    await page.click(`[data-open="${ids.sent[0]}"]`); await page.waitForTimeout(300);
    await page.evaluate(async id => { const r = store.get(id); r.notes = 'saved again by the old release'; await store.save(r); }, ids.sent[0]);
    const back = await snap(page);
    const r0 = mid.reports.find(x => x.id === ids.sent[0]), r1 = back.reports.find(x => x.id === ids.sent[0]);
    for (const k of ['follow', 'city', 'rechecks', 'photoKept']) assert.deepEqual(r1[k], r0[k], `the old release lost or changed ${k}`);
    assert.equal(r1.notes, 'saved again by the old release');
    const others = { ...mid, reports: mid.reports.filter(x => x.id !== ids.sent[0]) }, othersB = { ...back, reports: back.reports.filter(x => x.id !== ids.sent[0]) };
    sameData(others, othersB, 'after going back');
    assert.deepEqual(claims(back), []);
    assert.deepEqual(bigHits(since(mark)), [], 'going back downloaded the reader again');
    assert.ok(back.models.includes('models/face-det.onnx'), 'going back dropped the face detector');
  });

  // ---------- 4. two tabs across the update (the old release in tab 1, which has a draft open) ----------
  await step('(b) two tabs: tab 1 (old code) has a draft with its photo kept; tab 2 opens the new release; the draft\'s photo survives tab 2\'s start-up and tab 1 saves it', async () => {
    const draftId = await page.evaluate(async () => {
      const c = window.__noise(1600, 1200, 31337, 'TST777');
      const d = newReport('bike_lane', { lat: 40.7226, lon: -73.9982 }); Object.assign(d, { plate: 'TST777', street: 'BROADWAY', houseNumber: '520', borough: 'MANHATTAN' });
      if (!(await keepPhoto(d, c))) throw new Error('no photo'); window.__draft = d; return d.id; // as the check screen does: the photo first, the report on Send
    });
    ROOT = NEW; await hoursLater();
    const tab2 = watch(await ctx.newPage(), 'tab 2');
    await tab2.goto(BASE); await ready(tab2);
    assert.equal(await tab2.evaluate(m => typeof window[m], MARK), 'object', 'tab 2 is not running the new code');
    await tab2.waitForTimeout(1500); // start-up: store.init, then dropOrphanPhotos
    const still = await tab2.evaluate(async id => !!(await store.getPhoto(id)), draftId);
    await waitCache(tab2, V_NEW, V_OLD);
    // tab 1 still runs the old code under the new worker; the rider taps Send there
    await page.evaluate(async () => { const d = window.__draft; d.message = smsBody(d); d.status = 'opened'; d.channel = 'sms'; d.sentAt = new Date().toISOString(); await store.save(d); });
    await tab2.reload(); await ready(tab2);
    const s = await snap(tab2), r = s.reports.find(x => x.id === draftId);
    assert.ok(r, 'tab 2 does not see the report tab 1 saved');
    assert.ok(still, 'tab 2\'s start-up deleted the photo of the draft open in tab 1');
    assert.deepEqual(claims(s), [], 'a report claims a photo that is not there');
    assert.ok(/photo/i.test(r.message || ''), 'the text sent from tab 1 does not mention the photo');
    await tab2.close();
    await page.reload(); await ready(page);
    assert.equal(await page.evaluate(m => typeof window[m], MARK), 'object');
  });

  // ---------- 5. a full phone: the quota forced just above what is stored ----------
  await step('full phone: a photo, a queued batch, a second look, a bad read and a saved copy that do not fit are refused honestly; the rider is told; nothing claims a photo it lacks', async () => {
    const pre = await snap(page);
    const origin = new URL(BASE).origin;
    const { usage } = await page.evaluate(() => navigator.storage.estimate());
    // Chromium enforces an overridden quota on writes but does not show it in estimate(), and its own count of what is
    // used is not estimate()'s: so the quota is searched for, until a 100 KB write is refused and a 30 KB one is not.
    // The probe's database is made before the quota is lowered (making one needs room too). Chromium enforces an
    // overridden quota on connections opened after it (an open connection keeps the room it was told of), and
    // estimate() does not show it: so each probe opens afresh, and the app is reloaded so its own connections are
    // opened under it. Every photo below is bigger than 100 KB, so none may fit; with 1.2 MB of room left some did (once,
    // on 2026-12-24). The probe's database stays until the end: deleting it earlier would make room again.
    await page.evaluate(() => new Promise(ok => { const r = indexedDB.open('tt-quota-probe', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => { r.result.close(); ok(); }; r.onerror = () => ok(); }));
    const fits = n => page.evaluate(n => new Promise(ok => { const o = indexedDB.open('tt-quota-probe', 1); o.onerror = () => ok(false); o.onsuccess = () => { const db = o.result, tx = db.transaction('s', 'readwrite'); tx.objectStore('s').put(new Blob([new Uint8Array(n).fill(7)]), 'k'); tx.oncomplete = () => { const t2 = db.transaction('s', 'readwrite'); t2.objectStore('s').clear(); t2.oncomplete = () => { db.close(); ok(true); }; }; tx.onabort = () => { db.close(); ok(false); }; }; }), n);
    let how = 'the browser\'s quota, forced low';
    try {
      let lo = 0, hi = usage + 400e3, quota = 0;
      for (let i = 0; i < 6; i++) { await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: hi }); if (await fits(100e3)) break; lo = hi; hi += 20e6; }
      for (let i = 0; i < 30 && !quota; i++) {
        const mid = Math.round((lo + hi) / 2); await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: mid });
        if (await fits(100e3)) hi = mid; else if (!(await fits(30e3))) lo = mid; else quota = mid;
      }
      if (quota) { await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: quota }); await page.reload(); await ready(page); if (await fits(100e3)) quota = 0; }
      if (!quota) {
        // stand-in: the same refusal the browser gives, for any write of a picture over 100 KB (fixture-proven only)
        await cdp.send('Storage.overrideQuotaForOrigin', { origin });
        how = 'a stand-in refusing every picture over 100 KB (the forced quota did not bite)';
        await page.evaluate(() => { const put = IDBObjectStore.prototype.put, add = IDBObjectStore.prototype.add; const big = v => (v instanceof Blob && v.size > 100e3) || (v && v.blob instanceof Blob && v.blob.size > 100e3); IDBObjectStore.prototype.put = function (v, ...a) { if (big(v)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return put.call(this, v, ...a); }; IDBObjectStore.prototype.add = function (v, ...a) { if (big(v)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return add.call(this, v, ...a); }; });
      }
      notes.push(`full phone, by ${how}${quota ? `: quota ${(quota / 1e6).toFixed(1)} MB, estimate() says ${(usage / 1e6).toFixed(1)} MB used` : ''}`);
      const out = await page.evaluate(async () => {
        const said = []; const t0 = window.toast; window.toast = m => { said.push(m); t0(m); };
        const o = {};
        // the check screen: the photo first; it does not fit
        const c = window.__noise(1920, 1440, 99, 'TST888'), r = newReport('bike_lane', { lat: 40.7226, lon: -73.9982 });
        Object.assign(r, { plate: 'TST888', street: 'BROADWAY', houseNumber: '520', borough: 'MANHATTAN' });
        o.photo = await keepPhoto(r, c); o.claim = r.photoKept; o.text = smsBody(r);
        r.status = 'opened'; r.channel = 'sms'; r.sentAt = new Date().toISOString(); r.message = o.text; o.saved = await store.save(r); o.id = r.id;
        // a second look on that report
        o.look = await keepPhoto({ ...r }, window.__noise(1600, 1200, 98, 'TST888 LOOK'), `${r.id}#k1`);
        // three photos into the queue
        const files = []; for (let i = 0; i < 3; i++) files.push(new File([await window.__jpeg(window.__noise(1600, 1200, 700 + i, 'TSTF' + i), 0.8)], `f${i}.jpg`, { type: 'image/jpeg', lastModified: Date.now() - (3 - i) * 60000 }));
        window.__curbTest.readPlate = f => 'TSTF' + f.name.slice(1, 2);
        await queueFiles(files); o.queued = window.__curbTest.queue;
        // a bad read
        try { o.miss = await misses.add({ blob: await window.__jpeg(window.__noise(2400, 1800, 97, 'TSTM9'), 0.9), w: 2400, h: 1800, read: { plate: 'TSTM9' }, shown: 'TSTM9', truth: '', truthState: '', camera: null, source: 'camera' }); } catch (e) { o.miss = 'refused: ' + (e && e.name); }
        // a saved copy holding a report this phone does not have, with a 2 MB photo
        const rep = { ...r, id: 'impfull1', plate: 'TST889', photoKept: true, updatedAt: new Date().toISOString() };
        const zip = await TTBackup.zipStore([{ name: TTBackup.MANIFEST, data: JSON.stringify({ format: TTBackup.FORMAT, version: 1, reports: [rep], photos: { impfull1: 'photos/x.jpg' } }) }, { name: 'photos/x.jpg', data: await window.__jpeg(window.__noise(1920, 1440, 96, 'TST889'), 0.92) }]);
        o.imp = await TTBackup.importZip(store, zip); o.impSays = TTBackup.summary(o.imp);
        o.said = said; window.toast = t0;
        return o;
      });
      notes.push(`full phone: told ${out.said.length} times: ${[...new Set(out.said)].map(s => JSON.stringify(s)).join(' / ')}; copy: ${out.impSays}; bad read: ${out.miss}; queue: ${JSON.stringify(out.queued)}`);
      assert.equal(out.photo, false, 'the photo was kept although it cannot fit');
      assert.equal(out.claim, false); assert.ok(!/I have a photo/.test(out.text) && /Photo not kept/.test(out.text), out.text);
      assert.equal(out.look, false);
      assert.ok(out.said.some(s => /storage is full/i.test(s)), 'the rider was not told the storage is full');
      assert.ok(/could not be brought in/.test(out.impSays), out.impSays);
      const s = await snap(page);
      assert.deepEqual(claims(s), [], 'a report claims a photo that is not there');
      const stray = Object.keys(s.photos).filter(k => !pre.photos[k]);
      assert.deepEqual(stray, [], 'photos were written although the storage was full');
      sameData(pre, { ...s, reports: s.reports.filter(r => pre.reports.some(p => p.id === r.id)) }, 'full phone (what was there before)');
    } finally {
      await cdp.send('Storage.overrideQuotaForOrigin', { origin });
      await page.evaluate(() => new Promise(ok => { const r = indexedDB.deleteDatabase('tt-quota-probe'); r.onsuccess = r.onerror = r.onblocked = () => ok(); })).catch(() => {});
    }
  });

  // ---------- 6. a tab killed mid-save ----------
  await step('a tab closed between the photo write and the report write, and the other way round: the next start keeps the photo, nothing claims what is not there', async () => {
    const t = watch(await ctx.newPage(), 'tab 3'); await t.goto(BASE); await ready(t);
    const ids2 = await t.evaluate(async () => {
      // the check screen keeps the photo, then the tab dies before Send writes the report
      const d = newReport('bike_lane', {}); d.plate = 'TST555';
      if (!(await keepPhoto(d, window.__noise(1600, 1200, 4321, 'TST555')))) throw new Error('no photo');
      // one tap whose photo was slower than the text: the report is written first, saying no photo; the photo lands after
      const e = newReport('bike_lane', {}); e.plate = 'TST556'; e.status = 'opened'; e.sentAt = new Date().toISOString(); e.message = smsBody(e); await store.save(e);
      if (!(await store.putPhoto(e.id, await window.__jpeg(window.__noise(800, 600, 4322, 'TST556'), 0.8)))) throw new Error('no photo');
      return [d.id, e.id];
    });
    await t.close(); // killed: neither the draft's report nor the second report's "photoKept" was written
    await page.reload(); await ready(page); await page.waitForTimeout(1500);
    const s = await snap(page), [d, e] = ids2;
    assert.ok(!s.reports.some(r => r.id === d) && s.photos[d], 'the draft\'s photo was deleted at the first start, or its report appeared');
    assert.ok(JSON.parse(s.ls['tt-orphan-photos'] || '{}')[d], 'the orphan is not noted for the clean-up a day later');
    const r = s.reports.find(x => x.id === e);
    assert.ok(r && r.photoKept === false && /Photo not kept/.test(r.message) && s.photos[e], 'the report written first');
    assert.deepEqual(claims(s), []);
    notes.push('killed mid-save: the photo written first stays (cleared a day later if still without a report); a report written first says "Photo not kept." and the photo that landed after is kept but not claimed');
  });

  // ---------- 7. the merge lands minutes after his last visit: the browser's HTTP cache still holds the old files ----------
  await step(`(e) within GitHub's 10 minutes (max-age=600): the offline copy ${V_NEW} keeps the new files, not the old ones still in the HTTP cache`, async () => {
    ROOT = OLD; await hoursLater(); await page.reload(); await ready(page); await waitCache(page, V_OLD, V_NEW);
    await page.reload(); await ready(page); // every old file is now fresh in the HTTP cache
    ROOT = NEW; // no hoursLater(): the merge, minutes later
    const n = (await snap(page)).reports.length, e0 = errors.length;
    await page.reload(); await ready(page);
    // the very first opening, still under the old worker: the new page with the new scripts, never with the remembered ones
    assert.deepEqual([await runs(page), await page.evaluate(() => store.all().length)], ['new', n], 'the first opening after the release');
    assert.deepEqual(errors.slice(e0), []); await waitCache(page, V_NEW, V_OLD);
    const kept = await page.evaluate(async files => {
      const c = await caches.open(files.v), out = {};
      for (const f of files.list) { const r = await c.match(new URL(f, location.href).href); out[f] = r ? await r.text() : null; }
      return out;
    }, { v: V_NEW, list: ['index.html', 'app.js', 'lib/store.js', 'sw.js'].filter(f => f !== 'sw.js') });
    const served = f => { const b = fs.readFileSync(path.join(NEW, f), 'utf8'); return !BUMPED && f === 'app.js' ? b.split(`'${V_OLD}'`).join(`'${V_NEW}'`) : b; };
    const stale = Object.keys(kept).filter(f => kept[f] !== served(f));
    assert.deepEqual(stale, [], `${V_NEW} keeps the old release's copy of ${stale.join(', ')}: offline, the phone would run those`);
  });

  await step(`(f) back to ${V_OLD} within the same 10 minutes: the first opening runs its own scripts, lists every report, and so it does with no signal`, async () => {
    const n = (await snap(page)).reports.length, e0 = errors.length; ROOT = OLD; // no hoursLater()
    const looks = async when => { await ready(page); assert.deepEqual([await runs(page), await page.evaluate(() => store.all().length)], ['old', n], when); assert.deepEqual(errors.slice(e0), [], when); };
    await page.reload(); await looks('first opening'); await waitCache(page, V_OLD, V_NEW);
    await page.reload(); await looks('second opening');
    await ctx.setOffline(true); try { await page.reload(); await looks('no signal'); } finally { await ctx.setOffline(false); }
  });

  await step(`(d) the release is bumped: sw.js says ${V_DISK}, the live release ${V_OLD}`, async () => {
    assert.ok(BUMPED, `sw.js still says ${V_OLD}: shipped like this, the new worker would put its files into the old release's cache "${V_OLD}" in place and delete nothing; this run served it as ${V_NEW}`);
  });
  await step('no uncaught error on any page', async () => { assert.deepEqual(errors, []); });
} finally {
  await ctx.close().catch(() => {});
  server.close();
  try { fs.rmSync(PROFILE, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch (e) { notes.push(`the browser profile was left in the temp folder: ${e.code}`); }
}
for (const [s, n, ms, e] of results) console.log(`${s.padEnd(4)} ${n} (${ms} ms)${e ? '\n     ' + e : ''}`);
for (const n of notes) console.log('note: ' + n);
const failed = results.filter(r => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
