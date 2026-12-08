// Flow test in headless Chromium: node tools/tests/flow.playwright.mjs (from tattletale/).
// Serves the app on localhost from this process, fakes the camera and GPS, and drives it through window.__curbTest.
// Synthetic only: an invented TST plate injected as the live read, a fake camera frame, a made-up GPS point.
// No request leaves the machine: every non-localhost request is aborted, so nothing reaches 311 or NYC Open Data.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const POINT = { latitude: 40.72260, longitude: -73.99820 }; // SoHo, Manhattan (the app maps it to Crosby St & Spring St)
const results = [];
const step = async (name, fn) => { const t = Date.now(); try { await fn(); results.push(['ok', name, Date.now() - t]); } catch (e) { results.push(['FAIL', name, Date.now() - t, e.message]); } };

// A small static server in this process. Python's http.server, used before, refused connections on Windows when the
// page, the service worker and the model loader all asked at once, and a whole run failed with "store is not defined".
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
try {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], geolocation: { ...POINT, accuracy: 8 }, permissions: ['geolocation', 'camera'] });
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
  await ctx.addInitScript(() => { window.__curbTest = {}; });
  const page = await ctx.newPage();
  const pageErrors = []; page.on('pageerror', e => pageErrors.push(e.message));
  const url = `http://localhost:${PORT}/index.html`;
  await page.goto(url);
  await page.waitForFunction(() => typeof store !== 'undefined' && store.backend);

  await step('migration: an old localStorage log moves to IndexedDB and the key is deleted', async () => {
    await page.evaluate(() => {
      const r = (id, status, ref = '') => ({ id, kind: 'parking', violation: 'bike_lane', createdAt: `2026-11-0${id.slice(-1)}T12:00:00.000Z`, observedAt: '2026-11-01T07:00:00', plate: 'TST000' + id.slice(-1), plateState: 'NY', street: 'BROADWAY', borough: 'MANHATTAN', status, ref, outcome: 'Waiting' });
      localStorage.setItem('curb.reports.v1', JSON.stringify([r('m1', 'texted'), r('m2', 'texted', '311-61234567'), r('m3', 'web')]));
    });
    await page.reload(); await page.waitForFunction(() => store.backend === 'indexeddb');
    const s = await page.evaluate(() => ({ key: localStorage.getItem('curb.reports.v1'), rows: store.all().map(r => [r.id, r.status]) }));
    assert.equal(s.key, null);
    assert.deepEqual(Object.fromEntries(s.rows), { m1: 'opened', m2: 'texted', m3: 'web' });
  });

  // the live plate read, injected: the fake camera shows a test pattern, not a car
  const injectPlate = () => page.evaluate(() => { cam.live = { plate: 'TST1234', state: 'NY', score: 5, agree: 2, unsure: false, ts: Date.now() }; });
  const fixWith = acc => page.waitForFunction(a => here.placeAt && here.placeAt.acc === a && here.place && Date.now() - here.placeAt.ts < 10000, acc, { timeout: 15000 });

  await step('one tap: accurate GPS + agreed plate opens Messages, with the photo kept', async () => {
    await page.click('#btn-start');
    await page.waitForFunction(() => cam.on, null, { timeout: 15000 });
    await fixWith(8);
    await page.evaluate(() => { window.__curbTest.sms = null; });
    await injectPlate();
    await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(() => window.__curbTest.sms, null, { timeout: 10000 });
    const out = await page.evaluate(async () => {
      const r = store.all().find(x => x.plate === 'TST1234');
      const blob = await store.getPhoto(r.id);
      return { sms: window.__curbTest.sms, status: r.status, acc: r.acc, photoKept: r.photoKept, size: blob?.size, type: blob?.type, bar: !!document.querySelector('#sent-bar') };
    });
    assert.match(out.sms, /^311 complaint: Illegal Parking - Blocked Bike Lane\nWhere: Crosby St & Spring St, Manhattan\n/);
    assert.match(out.sms, /I have a photo\.$/);
    assert.equal(out.status, 'opened'); assert.equal(out.acc, 8); assert.equal(out.photoKept, true);
    assert.ok(out.size > 5000, `photo blob ${out.size} bytes`); assert.equal(out.type, 'image/jpeg'); assert.ok(out.bar);
  });

  await step('sent bar: "I sent it" turns opened into texted', async () => {
    await page.click('#sent-yes');
    assert.equal(await page.evaluate(() => store.all().find(x => x.plate === 'TST1234').status), 'texted');
  });

  await step('gate: GPS at ±60 m stops on the check screen with a warn line, no text opened', async () => {
    await ctx.setGeolocation({ latitude: POINT.latitude + 0.00001, longitude: POINT.longitude, accuracy: 60 });
    await fixWith(60);
    await page.evaluate(() => { window.__curbTest.sms = null; });
    await injectPlate();
    await page.click('#vgrid [data-v="hydrant"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#view-result .checks'), null, { timeout: 10000 });
    const t = await page.evaluate(() => ({ sms: window.__curbTest.sms, checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent) }));
    assert.equal(t.sms, null);
    assert.ok(t.checks.some(c => /GPS is ±60 m: check the block\./.test(c)), t.checks.join(' | '));
    await page.click('[data-act="discard"]');
  });

  await step('check screen: Text 311 sits above the edit fields; "I did not send it" keeps the report and its photo', async () => {
    await page.evaluate(() => { window.__curbTest.sms = null; });
    await injectPlate();
    await page.click('#vgrid [data-v="crosswalk"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#sms-link'), null, { timeout: 10000 });
    const order = await page.evaluate(() => document.querySelector('#sms-link').compareDocumentPosition(document.querySelector('#r-plate')) & Node.DOCUMENT_POSITION_FOLLOWING);
    assert.ok(order, 'the send button comes before the plate field');
    await page.click('#sms-link');
    await page.waitForSelector('#sent-undo');
    const id = await page.evaluate(() => store.all().find(x => x.violation === 'crosswalk').id);
    await page.click('#sent-undo');
    const after = await page.evaluate(async id => { const r = store.get(id); return { status: r?.status, sentAt: r?.sentAt, photo: !!(await store.getPhoto(id)), bar: !!document.querySelector('#sent-bar') }; }, id);
    assert.deepEqual(after, { status: 'logged', sentAt: undefined, photo: true, bar: false });
  });

  await step('My reports and About: opened/sent labels, Save photo, storage line', async () => {
    await page.evaluate(() => { location.hash = 'log'; });
    await page.waitForSelector('#view-log .item');
    const labels = await page.$$eval('#view-log .chip', els => els.map(e => e.textContent));
    assert.ok(labels.includes('Text opened, not confirmed sent'), labels.join(' | '));
    assert.ok(labels.includes('Texted 311'));
    const id = await page.evaluate(() => store.all().find(x => x.plate === 'TST1234').id);
    await page.click(`[data-open="${id}"]`);
    assert.ok(await page.$(`[data-log="photo"][data-id="${id}"]`), 'Save photo button in the editor');
    await page.evaluate(() => { location.hash = 'about'; });
    await page.waitForFunction(() => /stored on this phone, in this browser only/.test(document.querySelector('#storage-note').textContent));
  });

  await step('Chromium: 500 reports with a 200 KB photo each save without a quota error', async () => {
    const r = await page.evaluate(async () => {
      let full = 0; const t0 = performance.now();
      const toastEl = document.querySelector('#toast'), seen = () => /storage is full/.test(toastEl.textContent) && full++;
      const bytes = new Uint8Array(200 * 1024); for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31) & 255;
      const blob = new Blob([bytes], { type: 'image/jpeg' });
      for (let i = 0; i < 500; i++) {
        const id = 'q' + i, ok1 = await store.putPhoto(id, blob), ok2 = await store.save({ id, kind: 'parking', violation: 'bike_lane', createdAt: new Date().toISOString(), plate: 'TST' + String(i).padStart(4, '0'), plateState: 'NY', status: 'logged', photoKept: true });
        if (!ok1 || !ok2) return { failedAt: i };
        seen();
      }
      const e = await store.estimate();
      return { full, n: store.all().filter(x => x.id[0] === 'q').length, usageMB: Math.round(e.usage / 1e6), quotaMB: Math.round(e.quota / 1e6), ms: Math.round(performance.now() - t0) };
    });
    assert.equal(r.failedAt, undefined, `failed at ${r.failedAt}`); assert.equal(r.n, 500); assert.equal(r.full, 0);
    console.log(`  Chromium IndexedDB: ${r.usageMB} MB used of ${r.quotaMB} MB quota, ${r.ms} ms`);
  });
  await step('375 px wide: all five tabs fit without scrolling the tab bar', async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    const nav = await page.evaluate(() => { const n = document.querySelector('nav'); return [n.scrollWidth, n.clientWidth]; });
    assert.ok(nav[0] <= nav[1], `tab bar is ${nav[0]} px wide in a ${nav[1]} px space`);
  });
  await step('no uncaught page errors', async () => { assert.deepEqual(pageErrors, []); });
} finally {
  await browser.close(); server.close(); server.closeAllConnections?.();
}
for (const [s, n, ms, err] of results) console.log(`${s.padEnd(4)} ${n} (${ms} ms)${err ? '\n     ' + err : ''}`);
const bad = results.filter(r => r[0] !== 'ok').length;
console.log(`${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
