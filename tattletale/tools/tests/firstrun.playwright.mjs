// First-run cost in headless Chromium: how long from opening the app on a slow connection to the first plate read,
// and whether the app still reads plates with the network off afterwards.
//
//   node tools/tests/firstrun.playwright.mjs [--app <folder>] [--mbps 5] [--no-offline]
//
// Serves the app from this process the way GitHub Pages does (gzip), through one shared link of --mbps megabits a
// second, and plays a drawn plate (an invented TST number) as the camera. --app points at another copy of
// tattletale/ (an older release, for a before and after). Nothing leaves the machine.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import os from 'node:os';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2);
const flag = (name, dflt) => { const i = args.indexOf('--' + name); if (i < 0) return dflt; const v = args[i + 1]; return v && !v.startsWith('--') ? v : true; };
const APP = path.resolve(flag('app', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')));
const MBPS = +flag('mbps', 5) || 5, OFFLINE = !flag('no-offline', false), PLATE = 'TST4567';
if (!fs.existsSync(path.join(APP, 'ocr-worker.js'))) { console.error(`No app in ${APP}`); process.exit(2); }

// ---------- one shared link: every response waits its turn, 16 KB at a time ----------
const RATE = MBPS * 1e6 / 8; let free = 0, sent = 0; const log = [];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.txt': 'text/plain' };
const gz = new Map();
const packed = file => { if (!gz.has(file)) gz.set(file, zlib.gzipSync(fs.readFileSync(file), { level: 6 })); return gz.get(file); };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  const png = file.endsWith('.png'), body = png ? fs.readFileSync(file) : packed(file);
  res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': body.length, ...(png ? {} : { 'content-encoding': 'gzip' }), 'cache-control': 'max-age=600' });
  log.push({ name, bytes: body.length, at: Date.now() });
  let off = 0;
  const pump = () => {
    if (res.destroyed) return; if (off >= body.length) { res.end(); return; }
    const chunk = body.subarray(off, off + 16384), now = Date.now(); free = Math.max(free, now) + chunk.length / RATE * 1000;
    setTimeout(() => { if (res.destroyed) return; res.write(chunk); sent += chunk.length; off += chunk.length; pump(); }, free - now);
  };
  setTimeout(pump, 40); // a little latency before the first byte
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

// ---------- the camera: a drawn plate on a grey car-like panel, played as a video file ----------
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-firstrun-')), mjpeg = path.join(work, 'cam.mjpeg');
{
  const b = await chromium.launch(), p = await b.newPage();
  const b64 = await p.evaluate(plate => {
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d');
    g.fillStyle = '#6d7379'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#2e3236'; g.fillRect(240, 120, 800, 480);
    g.fillStyle = '#f7f3e3'; g.fillRect(480, 330, 320, 150); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(480, 330, 320, 150);
    g.fillStyle = '#12306b'; g.textAlign = 'center'; g.font = 'bold 26px Arial'; g.fillText('NEW YORK', 640, 362); g.font = 'bold 82px Arial'; g.fillText(plate, 640, 452);
    return c.toDataURL('image/jpeg', 0.92).split(',')[1];
  }, PLATE);
  await b.close();
  fs.writeFileSync(mjpeg, Buffer.concat(Array.from({ length: 12 }, () => Buffer.from(b64, 'base64'))));
}

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${mjpeg}`] });
let failed = false;
try {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], geolocation: { latitude: 40.7226, longitude: -73.9982, accuracy: 8 }, permissions: ['geolocation', 'camera'] });
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
  await ctx.addInitScript(() => { window.__curbTest = {}; });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  // what the page can say about itself, on this release or an older one
  const state = () => page.evaluate(() => { try { const l = typeof livePlate === 'function' ? livePlate() : null; return { shell: typeof store !== 'undefined' && !!store.backend, cam: cam.on, ready: ocr.ready, done: 'done' in ocr ? ocr.done : ocr.ready, failed: ocr.failed, plate: l ? l.plate : '', unsure: l ? !!l.unsure : null, note: document.querySelector('#ocr-note')?.textContent || '', chip: document.querySelector('#chip-plate')?.textContent || '' }; } catch (e) { return { error: String(e.message) }; } }).catch(() => ({}));
  const marks = {}, t0 = Date.now(), mark = k => { if (!(k in marks)) marks[k] = { s: (Date.now() - t0) / 1000, mb: sent / 1e6 }; };
  await page.goto(`http://localhost:${PORT}/index.html`);
  await page.waitForFunction(() => typeof store !== 'undefined' && store.backend, null, { timeout: 120000 }); mark('the page works (you can type a report)');
  await page.click('#btn-start');
  const notes = new Set(), limit = Date.now() + 600000;
  for (;;) {
    const s = await state();
    if (s.cam) mark('camera on'); if (s.ready) mark('plates can be read'); if (s.plate === PLATE) mark('first plate read from the camera'); if (s.done) mark('everything downloaded');
    if (s.plate === PLATE && s.unsure === false) mark('a plate sure enough for one tap');
    if (s.note) notes.add(s.note.replace(/\d+%/, 'N%'));
    if (s.failed) { failed = true; console.log('The reader failed to start.'); break; }
    if (s.done && marks['first plate read from the camera'] && (Date.now() - t0) / 1000 > marks['everything downloaded'].s + 6) break;
    if (Date.now() > limit) { failed = true; console.log('Gave up after 10 minutes.'); break; }
    await page.waitForTimeout(100);
  }
  console.log(`App: ${APP}\nLink: ${MBPS} Mbit/s, one shared, gzip as GitHub Pages sends it. Camera: a drawn ${PLATE} plate.\n`);
  for (const [k, v] of Object.entries(marks)) console.log(`${v.s.toFixed(1).padStart(7)} s  ${v.mb.toFixed(1).padStart(5)} MB down  ${k}`);
  console.log(`\nWhat the progress line said: ${[...notes].map(n => `"${n}"`).join(' then ') || '(nothing)'}`);
  console.log(`Sent in all: ${(sent / 1e6).toFixed(1)} MB in ${log.length} requests. Largest: ${log.sort((a, b) => b.bytes - a.bytes).slice(0, 5).map(l => `${l.name.split('/').pop()} ${(l.bytes / 1e6).toFixed(1)}`).join(', ')}.`);
  if (!marks['first plate read from the camera']) failed = true;

  if (OFFLINE && !failed) {
    // the network goes away: reload, and the camera must read the same plate again from what was kept
    await page.waitForTimeout(1500); await ctx.setOffline(true);
    const before = log.length, t1 = Date.now();
    await page.reload().catch(() => {});
    let ok = false, last = {};
    for (let i = 0; i < 400 && !ok; i++) { last = await state(); if (last.plate === PLATE) ok = true; else if (last.failed) break; else await page.waitForTimeout(100); }
    console.log(`\nNetwork off, page reloaded: ${ok ? `plate read again after ${((Date.now() - t1) / 1000).toFixed(1)} s, with ${log.length - before} requests reaching the server` : `NO plate read (${JSON.stringify(last)})`}.`);
    if (!ok) failed = true;
  }
  if (errs.length) { console.log(`Page errors: ${errs.slice(0, 3).join(' | ')}`); }
} finally { await browser.close(); server.close(); fs.rmSync(work, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
