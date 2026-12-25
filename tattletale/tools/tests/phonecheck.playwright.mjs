// "Check this phone" in headless Chromium: node tools/tests/phonecheck.playwright.mjs (from the repository's root).
// Opens #check from About, runs every check on the laptop (the real reader on the shipped test plate TST4567, the
// fake camera Chromium offers, the real cover worker on a picture drawn in the page), sees the results card and the
// copied summary, and checks that no request left the machine. The figures are a laptop's, not a phone's.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const results = [], notes = [];
const step = async (name, fn) => { const t = Date.now(); try { await fn(); results.push(['ok', name, Date.now() - t]); } catch (e) { results.push(['FAIL', name, Date.now() - t, String(e.message).slice(0, 900)]); } };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.txt': 'text/plain', '.onnx': 'application/octet-stream' };
const asked = [];
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  asked.push(name);
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const NO_CAMERA = process.argv.includes('--no-camera'); // Chromium with no camera at all: the check must say so cleanly
const browser = await chromium.launch({ args: NO_CAMERA ? [] : ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const outside = [];
try {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], permissions: NO_CAMERA ? [] : ['camera', 'clipboard-read', 'clipboard-write'] });
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => { outside.push(r.request().url()); r.abort(); });
  await ctx.addInitScript(() => { window.__curbTest = {}; });
  // every camera track any page code opens, so a step can see that each was stopped (readyState 'ended')
  await ctx.addInitScript(() => { const md = navigator.mediaDevices; if (!md || !md.getUserMedia) return; const g = md.getUserMedia.bind(md); window.__tracks = []; md.getUserMedia = async c => { const s = await g(c); window.__tracks.push(...s.getTracks()); return s; }; });
  const page = await ctx.newPage();
  const pageErrors = []; page.on('pageerror', e => pageErrors.push(e.message));
  await page.goto(`http://localhost:${PORT}/index.html#about`);
  await page.waitForFunction(() => typeof store !== 'undefined' && store.backend);
  await page.evaluate(() => navigator.serviceWorker.ready); // its install has fetched what it keeps, so what follows is the check's own
  const res = () => page.evaluate(() => (window.__curbTest.phoneCheck || {}).results || {});
  const item = id => page.locator(`#pc-list li[data-check="${id}"]`);

  await step('About links to "Check this phone", which opens #check with six checks and an empty results card', async () => {
    await page.click('#about-check');
    await page.waitForFunction(() => location.hash === '#check' && !document.querySelector('#view-check').hidden);
    assert.equal(await page.locator('#view-about').isHidden(), true);
    assert.equal(await page.locator('#view-check [id^="pc-run-"]').count(), 6);
    assert.equal(await page.locator('#pc-list li').count(), 6);
    assert.match(await page.locator('#view-check').innerText(), /Nothing is sent anywhere/);
    assert.equal(await page.locator('#nav-about').getAttribute('aria-current'), 'page');
  });

  const outsideBefore = () => outside.filter(u => !/fonts\.(googleapis|gstatic)\.com/.test(u)); // the page's fonts, asked for by index.html
  await step('the reader: waits for the reader, reads the shipped test plate 10 times, a verdict on the card', async () => {
    const before = asked.length;
    await page.click('#pc-run-reader');
    await page.waitForFunction(() => { const r = (window.__curbTest.phoneCheck || {}).results; return r && r.reader && (r.reader.reads.length === 10 || r.reader.failed || (!r.reader.loaded && r.reader.waitedMs)); }, null, { timeout: 300000 });
    await page.waitForFunction(() => !document.querySelector('#pc-run-reader').disabled);
    const r = (await res()).reader;
    assert.equal(r.loaded, true); assert.equal(r.full, true);
    assert.equal(r.reads.length, 10);
    const good = r.reads.filter(x => x.sure && x.correct).length;
    notes.push(`reader on this laptop: first ${r.firstMs} ms, reads ${r.reads.map(x => x.ms).join(' ')} ms, sure and right ${good} of 10 (${r.reads.map(x => `${x.correct ? 'right' : 'wrong'} ${x.sure ? 'sure' : 'unsure'} ${x.score}`).join(', ')}), frame ${r.frameW}x${r.frameH}, files kept ${r.keptFiles} (${(r.keptBytes / 1e6).toFixed(1)} MB)`);
    assert.ok(r.reads.every(x => x.correct), `the test plate TST4567 was misread: ${JSON.stringify(r.reads)}`);
    assert.equal(good, 10, `sure and right in ${good} of 10`); // the same picture gives the same answer: on this laptop, sure every time
    assert.ok(r.reads.every(x => x.ms > 0 && x.ms < 60000));
    assert.equal(r.keptFiles, 5, 'the reader\'s five files are counted in its cache');
    assert.match(await item('reader').getAttribute('class'), /^(ok|warn|bad)$/);
    assert.match(await item('reader').innerText(), /One tap will (usually work|often stop|usually stop)/);
    const mine = asked.slice(before).filter(n => !/\/(vendor|models)\/|ocr-worker\.js/.test(n));
    assert.deepEqual(mine, ['/check/test-plate.png'], 'the check asked for nothing but its test picture');
  });

  await step(NO_CAMERA ? 'the camera: none in this Chromium, said cleanly' : 'the camera: Chromium\'s fake camera opens, its size and frame rate are noted, the camera is closed again', async () => {
    await page.click('#pc-run-camera');
    await page.waitForFunction(() => { const r = (window.__curbTest.phoneCheck || {}).results; return r && r.camera && (r.camera.error || r.camera.width) && !document.querySelector('#pc-run-camera').disabled; }, null, { timeout: 30000 });
    const c = (await res()).camera;
    notes.push(`camera: ${JSON.stringify(c)}`);
    if (NO_CAMERA) {
      assert.ok(c.error, 'an error is noted');
      assert.equal(await item('camera').getAttribute('class'), 'bad');
      assert.match(await item('camera').innerText(), /not allowed|No camera/);
    } else {
      assert.ok(!c.error, c.error);
      assert.ok(c.width > 0 && c.height > 0 && c.firstFrameMs >= 0 && c.openMs >= 0);
      assert.ok(await page.evaluate(() => [...document.querySelectorAll('video')].every(v => !v.srcObject)), 'no camera left open');
      const states = await page.evaluate(() => window.__tracks.map(t => t.readyState));
      assert.ok(states.length >= 1 && states.every(x => x === 'ended'), `every camera track stopped: ${states}`);
      assert.match(await item('camera').getAttribute('class'), /^(ok|warn|bad)$/);
    }
  });

  if (!NO_CAMERA) await step('the camera: leaving the screen half-way stops every track and marks the result not finished, not bad', async () => {
    await page.click('#pc-run-camera');
    await page.evaluate(() => { location.hash = 'about'; });
    await page.waitForFunction(() => { const r = (window.__curbTest.phoneCheck || {}).results; return r && r.camera && !document.querySelector('#pc-run-camera').disabled; }, null, { timeout: 30000 });
    await page.waitForTimeout(300);
    const c = (await res()).camera, states = await page.evaluate(() => window.__tracks.map(t => t.readyState));
    assert.equal(c.unfinished, true, JSON.stringify(c));
    assert.ok(states.every(x => x === 'ended'), `a camera track left running: ${states}`);
    assert.equal(await item('camera').getAttribute('class'), 'warn');
    assert.match(await item('camera').innerText(), /Not finished/);
    await page.evaluate(() => { location.hash = 'check'; }); await page.waitForFunction(() => !document.querySelector('#view-check').hidden);
  });

  await step('covering: the real cover worker on a drawn picture, timed, the worker ended', async () => {
    await page.click('#pc-run-cover');
    await page.waitForFunction(() => { const r = (window.__curbTest.phoneCheck || {}).results; return r && r.cover && (r.cover.error || r.cover.coverMs != null) && !document.querySelector('#pc-run-cover').disabled; }, null, { timeout: 240000 });
    const v = (await res()).cover;
    notes.push(`cover on this laptop: ${JSON.stringify(v)}`);
    assert.ok(!v.error, await page.locator('#pc-cover-out').innerText());
    assert.ok(v.loadMs > 0 && v.readMs > 0 && v.detectMs > 0 && v.coverMs >= 0);
    assert.ok(v.plates >= 1, 'the drawn plate was found, so the timing includes covering one');
    assert.match(await item('cover').innerText(), /two photos/);
  });

  await step('storage and the browser: figures and counts', async () => {
    await page.click('#pc-run-storage'); await page.click('#pc-run-browser');
    await page.waitForFunction(() => { const r = (window.__curbTest.phoneCheck || {}).results; return r && r.storage && r.browser; });
    const r = await res();
    assert.ok(r.storage.quota > 0 && r.storage.reports === 0 && r.storage.photos === 0, JSON.stringify(r.storage));
    assert.match(r.browser.ua, /Chrome/); assert.equal(r.browser.online, true);
    assert.match(await item('browser').innerText(), /Runs in a browser tab/);
  });

  await step('Messages: only on the press, a link with no number and the test text; the rider\'s answer is the verdict', async () => {
    assert.equal(await page.evaluate(() => window.__curbTest.checkSms || null), null, 'nothing opened before the press');
    await page.click('#pc-run-messages');
    const href = await page.evaluate(() => window.__curbTest.checkSms);
    assert.equal(href, 'sms:?body=' + encodeURIComponent('TattleTale test, do not send'));
    assert.equal(await page.evaluate(() => window.__curbTest.sms || null), null, 'the app\'s own 311 text was not opened');
    assert.match(await page.locator('#pc-messages-out').innerText(), /Do not send it/);
    await page.click('#pc-sms-yes');
    assert.equal(await item('messages').getAttribute('class'), 'ok');
  });

  await step('Copy results: a plain summary, figures only, the test plate the only plate, nothing sent', async () => {
    await page.click('#pc-copy');
    let s = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    if (!s) { s = await page.locator('#copy-area').inputValue().catch(() => ''); await page.click('#copy-close').catch(() => {}); } // no clipboard: the app's copy box, closed again
    s = s.replace(/\r\n/g, '\n'); // the Windows clipboard gives lines back with CR LF
    assert.equal(s, await page.evaluate(() => window.__curbTest.phoneCheck.summary));
    assert.equal(s.split('\n').length, 7);
    assert.match(s, /^TattleTale phone check, tt-v\d+, \d{4}-\d\d-\d\d\. Figures only; nothing was sent\./);
    assert.deepEqual([...new Set(s.match(/\b[A-Z]{2,4}\d{3,5}\b/g) || [])], ['TST4567']);
    assert.ok(!/-?\d{1,3}\.\d{4,}/.test(s.split('User agent:')[0]) && !/\b40\.\d{3}|-7[34]\.\d{3}/.test(s), 'no coordinate'); // the user agent's own version numbers look like one
    notes.push('summary:\n' + s);
    assert.deepEqual(outsideBefore(), [], 'a request left the machine');
  });

  await step('leaving #check closes nothing that is still open, and the report screen still works', async () => {
    await page.click('#nav-report');
    await page.waitForFunction(() => location.hash === '#report' && document.querySelector('#view-check').hidden);
    assert.deepEqual(pageErrors, []);
  });
} finally {
  await browser.close().catch(() => {});
  server.close();
}
for (const [s, n, ms, e] of results) console.log(`${s.padEnd(4)} ${n} (${ms} ms)${e ? '\n     ' + e : ''}`);
for (const n of notes) console.log('note: ' + n);
const failed = results.filter(r => r[0] !== 'ok').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
