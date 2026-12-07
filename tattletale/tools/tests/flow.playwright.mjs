// Flow test in headless Chromium: node tools/tests/flow.playwright.mjs (from tattletale/).
// Serves the app on localhost, fakes the camera and GPS, and drives it through window.__curbTest.
// Synthetic only: an invented TST plate injected as the live read, a fake camera frame, a made-up GPS point.
// No request leaves the machine: every non-localhost request is aborted, so nothing reaches 311 or NYC Open Data.
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 8000 + Math.floor(Math.random() * 900);
const POINT = { latitude: 40.72260, longitude: -73.99820 }; // SoHo, Manhattan (the app maps it to Crosby St & Spring St)
const results = [];
const step = async (name, fn) => { const t = Date.now(); try { await fn(); results.push(['ok', name, Date.now() - t]); } catch (e) { results.push(['FAIL', name, Date.now() - t, e.message]); } };

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: APP, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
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

  await step('a copy saved at one web address is brought in at another: same reports, same photo, nothing doubled', async () => {
    // localhost and 127.0.0.1 are different origins, so the second one starts with empty storage, like a new address
    await page.evaluate(() => { location.hash = 'about'; });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#bk-export')]);
    const file = await dl.path();
    assert.match(dl.suggestedFilename(), /^tattletale-copy-\d{4}-\d{2}-\d{2}\.zip$/);
    const zip = spawnSync('python3', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip(), len(z.namelist()))', file], { encoding: 'utf8' });
    assert.match(zip.stdout, /^None \d+/, `Python's zipfile reads it: ${zip.stdout}${zip.stderr}`);
    const before = await page.evaluate(async () => ({ rows: store.all().map(r => [r.id, r.status, r.plate, r.updatedAt]).sort(), photo: (await store.getPhoto(store.all().find(x => x.plate === 'TST1234').id)).size }));
    const p2 = await ctx.newPage();
    await p2.goto(`http://127.0.0.1:${PORT}/index.html#about`);
    await p2.waitForFunction(() => typeof store !== 'undefined' && store.backend === 'indexeddb');
    assert.equal(await p2.evaluate(() => store.all().length), 0, 'the new address starts empty');
    await p2.setInputFiles('#bk-file', file);
    await p2.waitForFunction(() => /added/.test(document.querySelector('#bk-status').textContent), null, { timeout: 15000 });
    const after = await p2.evaluate(async () => ({ rows: store.all().map(r => [r.id, r.status, r.plate, r.updatedAt]).sort(), photo: (await store.getPhoto(store.all().find(x => x.plate === 'TST1234').id)).size, note: document.querySelector('#bk-status').textContent }));
    assert.deepEqual(after.rows, before.rows); assert.equal(after.photo, before.photo);
    await p2.setInputFiles('#bk-file', file);
    await p2.waitForFunction(() => /already here/.test(document.querySelector('#bk-status').textContent), null, { timeout: 15000 });
    assert.equal(await p2.evaluate(() => store.all().length), before.rows.length);
    await p2.close();
    await page.evaluate(() => { location.hash = 'report'; });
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
  await step('no uncaught page errors', async () => { assert.deepEqual(pageErrors, []); });
} finally {
  await browser.close(); server.kill();
}
for (const [s, n, ms, err] of results) console.log(`${s.padEnd(4)} ${n} (${ms} ms)${err ? '\n     ' + err : ''}`);
const bad = results.filter(r => r[0] !== 'ok').length;
console.log(`${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
