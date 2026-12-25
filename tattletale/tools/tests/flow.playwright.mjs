// Flow test in headless Chromium: node tools/tests/flow.playwright.mjs (from the repository's root).
// Serves the app on localhost from this process, fakes the camera and GPS, and drives it through window.__curbTest.
// Synthetic only: an invented TST plate injected as the live read, a fake camera frame, a made-up GPS point.
// No request leaves the machine: every non-localhost request is aborted, so nothing reaches 311 or NYC Open Data.
// The page's clock runs at an eighth of the wall's and its GPS sends a fix every second (clock.mjs), so that a busy
// machine does not change what a step finds. --clock <n> sets another rate; --clock 1 is real time, for a quiet machine.
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { exifJpeg } from './jpeg.mjs';
import { slowClock, phoneGps, pageTime, LONG } from './clock.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const POINT = { latitude: 40.72260, longitude: -73.99820 }; // SoHo, Manhattan (the app maps it to Crosby St & Spring St)
// --slow-start <seconds>: as if the camera and the reader took that much longer to come up
const SLOW_START = process.argv.includes('--slow-start') ? +process.argv[process.argv.indexOf('--slow-start') + 1] : 0;
const RATE = process.argv.includes('--clock') ? +process.argv[process.argv.indexOf('--clock') + 1] : 8;
const results = [], waits = []; // waits: how long each plain one tap waited after the tap, for the log
const tell = ([s, n, ms, err]) => console.log(`${s.padEnd(4)} ${n} (${ms} ms)${err ? '\n     ' + err : ''}`);
// --only <pattern>: only the steps whose name matches it (a step may need what an earlier one made)
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
let state = async () => ''; // what the main page was doing when a step failed
const step = async (name, fn) => {
  if (ONLY && !new RegExp(ONLY).test(name)) return; const t = Date.now(); let r;
  try { await fn(); r = ['ok', name, Date.now() - t]; } catch (e) { r = ['FAIL', name, Date.now() - t, `${e.message}\n     ${await Promise.race([state(), new Promise(ok => { setTimeout(ok, 20000, 'the page did not answer'); })]).catch(x => x.message)}`]; }
  results.push(r); tell(r);
};

// A small static server in this process. Python's http.server, used before, refused connections on Windows when the
// page, the service worker and the model loader all asked at once, and a whole run failed with "store is not defined".
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.txt': 'text/plain' };
const asked = [], asked2 = []; let hold = null, holdSw = null; // hold: a promise the general reader's two files wait for (a slow download, on demand); holdSw: the same for sw.js
const server = http.createServer(async (req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  asked.push(name); if (req.headers['x-tt-test'] === 'first-visit') asked2.push(name);
  if (hold && /\/models\/(det|rec)\.onnx$/.test(name)) await hold;
  if (holdSw && name === '/sw.js') await holdSw;
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
// Every live read a step writes straight into cam.live goes through window.__setLive, so none lacks the time its frame
// was captured: ts when the read landed (age ms ago), frameAt when its frame was captured (readMs before that).
const SET_LIVE = () => { window.__setLive = ({ age = 0, readMs = 250, ...o } = {}) => { const ts = performance.now() - age; return (cam.live = { state: 'NY', score: 5, agree: 2, unsure: false, rivals: 0, small: false, ...o, ts, frameAt: ts - readMs }); }; };
try {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], geolocation: { ...POINT, accuracy: 8 }, permissions: ['geolocation', 'camera'] }); ctx.setDefaultTimeout(LONG);
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
  await ctx.addInitScript(slowClock, RATE); await ctx.addInitScript(phoneGps, { ...POINT, accuracy: 8 });
  await ctx.addInitScript(() => { window.__curbTest = { smsLog: [] }; }); await ctx.addInitScript(SET_LIVE);
  const page = await ctx.newPage();
  const pageErrors = []; page.on('pageerror', e => pageErrors.push(e.message));
  const url = `http://localhost:${PORT}/index.html`;
  state = () => page.evaluate(() => JSON.stringify({ hash: location.hash, seen: document.visibilityState, tapBusy, cam: [cam.on, cam.scanning, cam.blurry], live: cam.live && [cam.live.plate, cam.live.agree, cam.live.unsure, Math.round(performance.now() - cam.live.ts)], reader: [ocr.ready, ocr.full, ocr.stopped, ocr.pend.size], scripted: [window.__flying, (window.__gates || []).length, window.__hold], draft: draft && [draft.plate, draft.status, draft._stop, !!draft._reading, !!draft._locating], fix: here.placeAt && [here.placeAt.acc, Date.now() - here.placeAt.ts] }));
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

  // The live reader's answer, scripted for one plate (the fake camera shows a test pattern, which would clear it).
  // over: more fields for each live read ({ sure: false }); window.__photoSays: what a read of the kept photo says
  // ('fail': the read of the photo fails, so the live read stays the report's _read).
  // window.__hold = true: each live read waits, from the moment it is asked for (its frame was just captured), until a
  // step lets it go with window.__gates[i].go(); { at } is when it was asked for.
  const liveSays = (plate, ms = 250, over = {}) => page.evaluate(([plate, ms, over]) => {
    window.__realRead ||= ocr.read; window.__hold = false; window.__gates = []; window.__flying ||= 0;
    ocr.read = (b, o = {}) => {
      if (!o.live) return window.__photoSays === 'fail' ? (b.close?.(), Promise.reject(new Error('the photo is not read in this step'))) : window.__photoSays ? (b.close?.(), Promise.resolve(window.__photoSays)) : window.__realRead.call(ocr, b, o);
      b.close?.(); (o.frames || []).forEach(f => f.close?.());
      const ans = { plate, state: 'NY', score: 5, sure: true, agree: true, via: 'plate', ms, ...over };
      window.__flying++; let up = true; const land = r => { if (up) window.__flying--; up = false; r(ans); }; // a gate can be opened twice
      return window.__hold ? new Promise(r => window.__gates.push({ at: Date.now(), go: () => land(r) })) : new Promise(r => setTimeout(() => land(r), ms));
    };
    cam.live = null; cam.votes = [];
  }, [plate, ms, over]);
  // back to the real reader; a scripted read still on its way (or held) is let through and forgotten
  const liveReal = async () => { await page.evaluate(() => { window.__photoSays = null; window.__hold = false; (window.__gates || []).forEach(g => g.go()); if (window.__realRead) ocr.read = window.__realRead; }); await page.waitForFunction(() => !window.__flying); await page.evaluate(() => { cam.live = null; cam.votes = []; }); };
  // A plate the live reader keeps reading, sure: a one tap needs it read again after the photo, so a read injected
  // once is not enough any more (it would be the car before, for all the app can tell)
  const sure = async plate => { await liveSays(plate); await page.waitForFunction(p => cam.live && cam.live.plate === p && !cam.live.unsure, plate, { timeout: LONG }); };
  const injectPlate = () => sure('TST1234');
  // how long the one tap for this plate waited after the tap (the burst, then a read of a frame from after the photo)
  const noteWait = async plate => { const w = await page.evaluate(p => store.all().find(x => x.plate === p && x._read)?._read.waitedMs ?? null, plate); if (w != null) waits.push(w); };
  const gps = p => page.evaluate(p => { window.__gps.set(p); }, p);
  let jig = 0; const freshFix = async (acc = 8) => { jig = (jig + 1) % 5; await gps({ latitude: POINT.latitude + jig * 0.000001, longitude: POINT.longitude, accuracy: acc }); await page.waitForFunction(a => here.placeAt && here.placeAt.acc === a && Date.now() - here.placeAt.ts < 3000, acc, { timeout: LONG }); };
  const fixWith =acc => page.waitForFunction(a => here.placeAt && here.placeAt.acc === a && here.place && Date.now() - here.placeAt.ts < 10000, acc, { timeout: LONG });

  await step('one tap: accurate GPS + agreed plate opens Messages, with the photo kept', async () => {
    await page.click('#btn-start');
    await page.waitForFunction(() => cam.on, null, { timeout: LONG });
    await page.waitForFunction(() => ocr.full, null, { timeout: LONG }); // until the second reader is in, no plate is sure and a tap does not wait
    if (SLOW_START) await pageTime(page, SLOW_START * 1000);
    await freshFix(8); await fixWith(8); // the page's first fix is as old as the camera and the reader took to start
    await page.evaluate(() => { window.__curbTest.sms = null; });
    await injectPlate();
    await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(() => window.__curbTest.sms, null, { timeout: LONG });
    const out = await page.evaluate(async () => {
      const r = store.all().find(x => x.plate === 'TST1234');
      const blob = await store.getPhoto(r.id);
      return { sms: window.__curbTest.sms, status: r.status, acc: r.acc, photoKept: r.photoKept, size: blob?.size, type: blob?.type, bar: !!document.querySelector('#sent-bar') };
    });
    assert.match(out.sms, /^311 complaint: Illegal Parking - Blocked Bike Lane\nWhere: Crosby St & Spring St, Manhattan\n/);
    assert.match(out.sms, /I have a photo\.$/);
    assert.equal(out.status, 'opened'); assert.equal(out.acc, 8); assert.equal(out.photoKept, true);
    assert.ok(out.size > 5000, `photo blob ${out.size} bytes`); assert.equal(out.type, 'image/jpeg'); assert.ok(out.bar);
    await noteWait('TST1234');
  });

  await step('sent bar: "I sent it" turns opened into texted', async () => {
    await page.click('#sent-yes');
    assert.equal(await page.evaluate(() => store.all().find(x => x.plate === 'TST1234').status), 'texted');
  });

  await step('gate: GPS at ±60 m stops on the check screen with a warn line, no text opened', async () => {
    await gps({ latitude: POINT.latitude + 0.00001, longitude: POINT.longitude, accuracy: 60 });
    await fixWith(60);
    await page.evaluate(() => { window.__curbTest.sms = null; });
    await injectPlate();
    await page.click('#vgrid [data-v="hydrant"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#view-result .checks'), null, { timeout: LONG });
    const t = await page.evaluate(() => ({ sms: window.__curbTest.sms, checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent) }));
    assert.equal(t.sms, null);
    assert.ok(t.checks.some(c => /GPS is ±60 m: check the block\./.test(c)), t.checks.join(' | '));
    await page.click('[data-act="discard"]');
  });

  await step('check screen: Text 311 sits above the edit fields; "I did not send it" keeps the report and its photo', async () => {
    await page.evaluate(() => { window.__curbTest.sms = null; });
    await injectPlate();
    await page.click('#vgrid [data-v="crosswalk"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#sms-link'), null, { timeout: LONG });
    const order = await page.evaluate(() => document.querySelector('#sms-link').compareDocumentPosition(document.querySelector('#r-plate')) & Node.DOCUMENT_POSITION_FOLLOWING);
    assert.ok(order, 'the send button comes before the plate field');
    await page.click('#sms-link');
    await page.waitForSelector('#sent-undo');
    const id = await page.evaluate(() => store.all().find(x => x.violation === 'crosswalk').id);
    await page.click('#sent-undo');
    const after = await page.evaluate(async id => { const r = store.get(id); return { status: r?.status, sentAt: r?.sentAt, photo: !!(await store.getPhoto(id)), bar: !!document.querySelector('#sent-bar') }; }, id);
    assert.deepEqual(after, { status: 'logged', sentAt: undefined, photo: true, bar: false });
  });

  // ---- what the rider's walk found (tools/tests/rider.playwright.mjs) ----
  const onReport = async () => { await page.evaluate(() => { draft = null; document.querySelector('#modal-root').innerHTML = ''; location.hash = 'report'; }); await page.waitForFunction(() => location.hash === '#report'); if (!(await page.evaluate(() => cam.on))) await page.click('#btn-start'); await page.waitForFunction(() => cam.on && ocr.full); };
  const texts = () => page.evaluate(() => (window.__curbTest.smsLog || []).length);
  // a fresh fix: Playwright's GPS answers only when it is moved, and a fix over 15 s old stops a one tap (rightly)
  await step('two quick taps on one car open one text and keep one report', async () => {
    await onReport(); await freshFix();
    const r0 = await page.evaluate(() => store.all().length), n0 = await texts();
    await sure('TST2011');
    await page.click('#vgrid [data-v="bike_lane"]'); await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(n => window.__curbTest.smsLog.length > n, n0, { timeout: LONG }); await page.waitForFunction(() => !tapBusy); await pageTime(page, 1500);
    assert.equal(await texts(), n0 + 1, 'one text'); assert.equal(await page.evaluate(() => store.all().length), r0 + 1, 'one report');
    await noteWait('TST2011');
  });
  await step('the same car tapped again within 30 minutes stops on the check screen and says when the first text was opened', async () => {
    await onReport(); const n0 = await texts();
    await sure('TST2011');
    await page.click('#vgrid [data-v="hydrant"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#why'), null, { timeout: LONG });
    const t = await page.evaluate(() => ({ why: document.querySelector('#why').textContent, checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent) }));
    assert.equal(await texts(), n0, 'no second text');
    assert.match(t.why, /A text about TST2011 was already opened: send again only for a new complaint\./);
    assert.ok(t.checks.some(c => /A text about TST2011 was opened \d+ min ago \(Crosby St & Spring St, Manhattan\)\. Send again only if this is a new complaint\./.test(c)), t.checks.join(' | '));
    await page.click('[data-act="discard"]');
  });
  // (the plates of this test are two or more characters apart, so only this step meets the one-character rule)
  await step('a plate one character off a text opened minutes ago from the same spot stops on the check screen, naming both plates; Text 311 still opens it', async () => {
    await onReport(); await freshFix(); const n0 = await texts();
    await sure('TST4400'); await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(n => window.__curbTest.smsLog.length > n, n0, { timeout: LONG });
    await page.waitForSelector('#sent-yes'); await page.click('#sent-yes');
    await onReport(); await freshFix();
    await sure('TST4408'); // the same car, its last 0 read as an 8 this time
    await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#why'), null, { timeout: LONG });
    const t = await page.evaluate(() => ({ why: document.querySelector('#why').textContent, checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent), plate: draft.plate }));
    assert.equal(await texts(), n0 + 1, 'no second text in one tap');
    assert.equal(t.plate, 'TST4408');
    assert.match(t.why, /^Not sent yet\. TST4408 is one character off TST4400, texted \d+ min ago within 40 m: the same car\? Send only if it is another car\./);
    assert.ok(t.checks.some(c => /A text about TST4400 was opened \d+ min ago within 40 m of here \(Crosby St & Spring St, Manhattan\)\. This plate, TST4408, is one character different/.test(c)), t.checks.join(' | '));
    await page.click('#sms-link'); await page.waitForFunction(n => window.__curbTest.smsLog.length > n + 1, n0, { timeout: LONG });
    assert.match(await page.evaluate(() => window.__curbTest.sms), /plate TST4408 \(NY\)/);
    await page.waitForSelector('#sent-yes'); await page.click('#sent-yes');
    await liveReal();
  });
  await step('a tap on a plate read once waits for the second frame that agrees, then opens the text in one tap', async () => {
    await page.waitForFunction(() => ocr.full, null, { timeout: LONG }); // until the second reader is in, no plate can be sure, and a tap does not wait
    await onReport(); await liveSays('TST2022', 600); const n0 = await texts();
    await page.evaluate(() => { window.__atTap = null; document.querySelector('#vgrid').addEventListener('click', () => { window.__atTap = livePlate() && { agree: livePlate().agree, unsure: livePlate().unsure }; }, { capture: true, once: true }); });
    await freshFix();
    await page.waitForFunction(() => cam.live && cam.live.plate === 'TST2022' && cam.live.agree === 1, null, { timeout: LONG });
    await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(n => window.__curbTest.smsLog.length > n, n0, { timeout: LONG });
    assert.deepEqual(await page.evaluate(() => window.__atTap), { agree: 1, unsure: true }, 'the tap landed before the plate was sure');
    assert.match(await page.evaluate(() => window.__curbTest.sms), /plate TST2022 \(NY\)/);
    await liveReal();
  });
  await step('an old GPS fix: the block chip says so, and the tap waits for the fresh fix instead of stopping', async () => {
    await onReport(); await liveSays('TST2033'); await page.waitForFunction(() => cam.live && cam.live.plate === 'TST2033' && !cam.live.unsure, null, { timeout: LONG });
    await page.evaluate(() => { window.__gps.hold(true); here.placeAt.ts = here.ts = Date.now() - 20000; updateChips(); }); // no fix comes until the tap
    const chip = await page.evaluate(() => ({ text: document.querySelector('#chip-loc').textContent, ok: document.querySelector('#chip-loc').classList.contains('ok'), hint: document.querySelector('#tap-hint').textContent }));
    assert.match(chip.text, /^GPS updating… · Crosby St & Spring St, Manhattan$/); assert.equal(chip.ok, false, 'not green while a tap would stop');
    assert.match(chip.hint, /^A tap now opens the check screen: GPS updating…\.$/);
    const n0 = await texts();
    await page.click('#vgrid [data-v="bike_lane"]'); await page.evaluate(() => { window.__gps.hold(false); });
    await page.waitForFunction(n => window.__curbTest.smsLog.length > n, n0, { timeout: LONG });
    assert.match(await page.evaluate(() => window.__curbTest.sms), /plate TST2033 \(NY\)/);
    await liveReal();
  });
  await step('a sure plate read only before the photo (the phone swung on to the next car) opens no text, whatever read is still on its way: the photo is read instead', async () => {
    await onReport(); await freshFix(); const n0 = await texts();
    await sure('TST2077');
    // from now every frame is smeared, as when the phone turns: skipped, so the last read stays on screen up to 3 s.
    // The tap follows at once: a read already on its way (of a frame from before the tap) may land after the photo.
    await page.evaluate(() => { window.__skip = TTCapture.skipFrame; TTCapture.skipFrame = () => true; });
    assert.ok(await page.evaluate(() => !!livePlate() && livePlate().plate === 'TST2077' && !livePlate().unsure), 'the chip still says TST2077 ✓');
    await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(n => window.__curbTest.smsLog.length > n || (location.hash === '#result' && draft && !draft._reading), n0, { timeout: LONG });
    const t = await page.evaluate(() => ({ stop: draft?._stop, why: document.querySelector('#why')?.textContent || '' }));
    await page.evaluate(() => { TTCapture.skipFrame = window.__skip; });
    assert.equal(await texts(), n0, 'no text: TST2077 was not read again after the photo');
    assert.equal(t.stop, 'stale', JSON.stringify(t));
    await page.click('[data-act="discard"]'); await liveReal();
  });
  // A read held on its way (liveSays, window.__hold): its frame was captured before the tap, and it is let go after the
  // photo. By the time it lands it is "after the photo"; by the time its frame was captured it is not.
  // smeared: every later frame is skipped (the phone swings on), or none is (a steady phone). The caller puts
  // TTCapture.skipFrame back from window.__skip.
  const tapWithHeldRead = async (plate, smeared) => {
    await onReport(); await freshFix(); const n0 = await texts();
    await sure(plate);
    await page.evaluate(() => { window.__hold = true; window.__gates = []; });
    await page.waitForFunction(() => window.__gates.length === 1, null, { timeout: LONG }); // a read is on its way: its frame was captured just now
    await page.evaluate(smeared => { TTCapture.skipFrame = () => smeared; cam.facts.burst = ''; window.__tapAt = Date.now(); window.__shot0 = lastShot; }, smeared);
    await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(() => cam.facts.burst, null, { timeout: LONG }); // the photo is taken
    return n0;
  };
  const readA = {}, readB = {};
  await step('a read of a frame from before the tap that lands just after the photo opens no text, and the check screen says the plate was not read again after the photo', async () => {
    await page.evaluate(() => { window.__photoSays = 'fail'; window.__skip = TTCapture.skipFrame; });
    try {
      const n0 = await tapWithHeldRead('TST3311', true); // the phone swings on: no frame after the held one is read
      const held = await page.evaluate(() => { const g = window.__gates[0]; g.go(); return { atBeforeTap: g.at <= window.__tapAt }; });
      assert.ok(held.atBeforeTap, 'the held read was asked for (its frame captured) before the tap');
      await page.waitForFunction(n => window.__curbTest.smsLog.length > n || (location.hash === '#result' && draft && !draft._reading), n0, { timeout: LONG });
      const t = await page.evaluate(() => { const r = draft || store.all().find(x => x.plate === 'TST3311'); return { landed: cam.live && cam.live.plate === 'TST3311', read: r && r._read, stop: r && r._stop, why: document.querySelector('#why')?.textContent || '', checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent) }; });
      Object.assign(readA, t.read || {});
      assert.equal(await texts(), n0, 'no text: the only read after the photo was of a frame from before the tap');
      assert.ok(t.landed, 'the held read did land');
      assert.equal(t.stop, 'stale', JSON.stringify(t));
      assert.match(t.why, /^Not sent yet\. The plate was not read again after the photo, so it may be the car before: check it against the photo\./);
      assert.ok(t.checks.some(c => /Plate TST3311 \(NY\)\? It was read before the photo and not again after it/.test(c)), t.checks.join(' | '));
      await page.click('[data-act="discard"]');
    } finally { await page.evaluate(() => { TTCapture.skipFrame = window.__skip; }); await liveReal(); }
  });
  await step('a read of a frame captured after the photo opens the text in one tap; the held read from before the tap, landing first, does not', async () => {
    await page.evaluate(() => { window.__skip = TTCapture.skipFrame; });
    try {
      const n0 = await tapWithHeldRead('TST3322', false); // a steady phone: every frame after the held one is read
      await page.evaluate(() => window.__gates[0].go()); // the read of the frame from before the tap lands after the photo
      await page.waitForFunction(() => window.__gates.length === 2, null, { timeout: LONG }); // the next frame, captured after the photo, is being read
      await pageTime(page, 250); // three turns of the tap's wait (80 ms each): long enough for it to end on what has landed
      // lastShot is set the moment the tap stops waiting: unchanged, the tap is still waiting for a read after the photo
      const between = await page.evaluate(() => ({ landed: !!livePlate() && livePlate().plate === 'TST3322', waiting: lastShot === window.__shot0 }));
      assert.ok(between.landed, 'the held read landed');
      assert.ok(between.waiting, 'the tap did not take the read of the frame from before the tap as read again after the photo');
      assert.equal(await texts(), n0, 'no text while the only read after the photo is of a frame from before the tap');
      await page.evaluate(() => window.__gates[1].go());
      await page.waitForFunction(n => window.__curbTest.smsLog.length > n, n0, { timeout: LONG });
      const t = await page.evaluate(() => ({ sms: window.__curbTest.sms, read: store.all().find(x => x.plate === 'TST3322')?._read }));
      Object.assign(readB, t.read || {});
      assert.match(t.sms, /Vehicle: plate TST3322 \(NY\), parked in the bike lane/);
      assert.ok(t.read && t.read.frameMs > 0, 'the read that opened it is of a frame captured after the photo: ' + JSON.stringify(t.read));
      await page.waitForSelector('#sent-yes'); await page.click('#sent-yes');
    } finally { await page.evaluate(() => { TTCapture.skipFrame = window.__skip; }); await liveReal(); }
  });
  await step('the report\'s _read.after is true only for the read of a frame captured after the photo', async () => {
    assert.deepEqual([readA.after, readB.after], [false, true], JSON.stringify({ readA, readB }));
  });
  await step('the check screen says why the tap stopped when the photo\'s own read then settled the plate', async () => {
    await onReport(); await freshFix(); const n0 = await texts();
    await liveSays('TST2088', 250, { sure: false }); await page.waitForFunction(() => cam.live && cam.live.plate === 'TST2088' && cam.live.unsure, null, { timeout: LONG });
    await page.evaluate(() => { window.__photoSays = { plate: 'TST2088', state: 'NY', score: 5, sure: true, agree: true, via: 'plate', ms: 40 }; });
    await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(() => location.hash === '#result' && draft && !draft._reading && draft._read && draft._read.via !== 'live', null, { timeout: LONG });
    const t = await page.evaluate(() => ({ why: document.querySelector('#why').textContent, unsure: draft.plateUnsure }));
    assert.equal(await texts(), n0); assert.equal(t.unsure, false, 'the photo read it sure');
    assert.match(t.why, /^Not sent yet\. The camera was not sure of the plate\. The photo reads TST2088: check it against the photo\./);
    assert.ok(!/found nothing to fix/.test(t.why), t.why);
    await page.click('[data-act="discard"]'); await liveReal();
  });
  await step('375 px: the line under the camera keeps two lines, so the buttons do not move under the thumb when it changes', async () => {
    await page.setViewportSize({ width: 375, height: 812 }); await onReport();
    const tops = await page.evaluate(() => {
      const h = document.querySelector('#tap-hint'), g = document.querySelector('#vgrid'), out = [];
      for (const t of ['✓ One tap opens the text to 311', 'A tap now opens the check screen: the plate is not sure, finding your block.']) { h.hidden = false; h.textContent = t; out.push([Math.round(g.getBoundingClientRect().top), Math.round(h.getBoundingClientRect().height)]); }
      h.wrote = null; tapHint(); return out;
    });
    assert.ok(tops[1][1] >= 36, `the long line wraps to two lines here (${tops[1][1]} px), or this step tests nothing`);
    assert.equal(tops[0][0], tops[1][0], `the buttons start at ${tops.map(x => x[0]).join(' and ')} px (line ${tops.map(x => x[1]).join(' and ')} px high)`);
    await page.setViewportSize({ width: 412, height: 839 });
  });
  await step('a tap the browser no longer counts as the rider\'s opens no text: the check screen says to tap Text 311', async () => {
    await onReport(); await freshFix(); const n0 = await texts();
    await sure('TST2044');
    await page.evaluate(() => { Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false, hasBeenActive: true } }); });
    await page.click('#vgrid [data-v="bike_lane"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#why'), null, { timeout: LONG });
    const t = await page.evaluate(() => ({ why: document.querySelector('#why').textContent, status: draft.status }));
    await page.evaluate(() => { delete navigator.userActivation; });
    assert.equal(await texts(), n0); assert.equal(t.status, 'draft'); assert.match(t.why, /Messages did not open from that tap: tap Text 311\./);
    await page.click('#sms-link'); await page.waitForFunction(n => window.__curbTest.smsLog.length > n, n0, { timeout: LONG });
    await page.waitForSelector('#sent-yes'); await page.click('#sent-yes');
  });
  await step('375 x 812: after a text the bar is short, the next car is one tap away, and "Use the 311 website instead" files the same report', async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    await onReport(); await freshFix(); const n0 = await texts();
    await page.evaluate(() => window.scrollTo(0, 0)); await sure('TST2055');
    await page.click('#vgrid [data-v="bike_lane"]'); await page.waitForFunction(n => window.__curbTest.smsLog.length > n, n0, { timeout: LONG });
    await page.waitForSelector('#sent-bar'); await noteWait('TST2055');
    const lay = await page.evaluate(() => ({ main: document.querySelector('#vgrid [data-v="bike_lane"]').getBoundingClientRect().bottom, vh: innerHeight, bar:document.querySelector('#sent-bar').getBoundingClientRect().height, text: document.querySelector('#sent-bar p').textContent }));
    assert.ok(lay.main <= lay.vh, `the next car's button ends at ${lay.main} px of ${lay.vh}`);
    assert.match(lay.text, /^Text to 311 opened for TST2055 at Crosby St & Spring St, Manhattan\. Nothing goes to 311 until you press Send in Messages\.$/);
    // the clipboard, as a phone that lets the page write to it
    await page.evaluate(() => { window.__copied = null; window.__wt = navigator.clipboard.writeText; navigator.clipboard.writeText = t => { window.__copied = t; return Promise.resolve(); }; });
    await page.click('#sent-web');
    await page.waitForSelector('#modal-root #open-311');
    const m = await page.evaluate(() => { const q = s => document.querySelector('#modal-root ' + s); return { intro: q('p').textContent, steps: q('ol').innerText, photoFirst: !!(q('#web-photo').compareDocumentPosition(q('#open-311')) & Node.DOCUMENT_POSITION_FOLLOWING), copied: window.__copied, box: !!q('#web-desc'), rows: store.all().filter(r => r.plate === 'TST2055').map(r => [r.status, r.channel]) }; });
    assert.deepEqual(m.rows, [['opened', 'web']], 'the same report, now on the website route, not confirmed');
    assert.match(m.intro, /^The description is copied\. Save the photo here first, so the form can attach it, then open the form\.$/);
    assert.ok(m.photoFirst, '"1. Save photo" comes before "2. Open 311 form"'); assert.equal(m.box, false);
    assert.match(m.copied, /^A vehicle with plate TST2055 \(NY\) was parked in the bike lane at Crosby St & Spring St, Manhattan on /);
    assert.match(m.steps, /Address: tap the search icon, type Crosby St & Spring St, Manhattan, pick the match/);
    assert.match(m.steps, /Report Illegally Parked Vehicles[^]*Problem Detail: Blocked Bike Lane[^]*Description: paste[^]*attach the photo you saved now[^]*Address:[^]*email or phone number[^]*Complete and Submit/, '311 takes the photo on the page of the description, before the address');
    assert.ok(!/Save photo here first/.test(m.steps), 'no step that sends the rider back');
    await page.click('#web-close'); await page.waitForFunction(() => location.hash === '#report' && !document.querySelector('#modal-root .modal'));
  });
  await step('375 x 667: after a text the camera gives back room, so the next car\'s button is still on screen', async () => {
    await page.setViewportSize({ width: 375, height: 667 });
    await onReport(); await freshFix(); const n0 = await texts();
    await sure('TST2099');
    await page.click('#vgrid [data-v="bike_lane"]'); await page.waitForFunction(n => window.__curbTest.smsLog.length > n, n0, { timeout: LONG });
    await page.waitForSelector('#sent-bar'); await page.evaluate(() => window.scrollTo(0, 0)); await noteWait('TST2099');
    const lay = await page.evaluate(() => ({ main: document.querySelector('#vgrid [data-v="bike_lane"]').getBoundingClientRect().bottom, vh: innerHeight, vf: document.querySelector('#vf').getBoundingClientRect().height }));
    assert.ok(lay.main <= lay.vh, `the next car's button ends at ${Math.round(lay.main)} px of ${lay.vh} (camera ${Math.round(lay.vf)} px high)`);
    await page.click('#sent-yes');
    const back = await page.evaluate(() => document.querySelector('#vf').getBoundingClientRect().height);
    assert.ok(back > lay.vf, `the camera grows back when the bar goes (${Math.round(lay.vf)} -> ${Math.round(back)} px)`);
    await page.setViewportSize({ width: 375, height: 812 });
  });
  await step('375 x 812: the check screen says first why it stopped, and Text 311 stays on screen; a failed copy shows the description', async () => {
    await gps({ latitude: POINT.latitude + 0.00001, longitude: POINT.longitude, accuracy: 60 }); await fixWith(60);
    await onReport(); await sure('TST2066');
    await page.click('#vgrid [data-v="crosswalk"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#why'), null, { timeout: LONG });
    const t = await page.evaluate(() => { const b = document.querySelector('#sms-link').getBoundingClientRect(); return { why: document.querySelector('#why').textContent, top: b.top, bottom: b.bottom, vh: innerHeight, tip: document.querySelector('#view-result .tip').textContent }; });
    assert.match(t.why, /^Not sent yet\. GPS is ±60 m: check the block\./);
    assert.ok(t.top >= 0 && t.bottom <= t.vh, `Text 311 at ${t.top}-${t.bottom} of ${t.vh}`);
    assert.match(t.tip, /A live 311 agent answers\. They may ask questions, file it and text a 311 number, or point you to the website\./);
    assert.ok(!/replies with a service request number/.test(t.tip));
    await page.fill('#r-vehicleDesc', 'white Ford van');
    assert.match(await page.inputValue('#r-message'), /^Vehicle: white Ford van, plate TST2066 \(NY\), parked in the crosswalk$/m, '311 asks for color, make and model');
    // a phone that refuses the clipboard: the steps must not say it is copied, and show the text to copy by hand
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('not allowed')); });
    await page.click('[data-act="web"]'); await page.waitForSelector('#modal-root #open-311');
    const w = await page.evaluate(() => ({ intro: document.querySelector('#modal-root p').textContent, box: document.querySelector('#web-desc')?.value || '' }));
    await page.evaluate(() => { navigator.clipboard.writeText = window.__wt; });
    assert.ok(!/is copied/.test(w.intro), w.intro); assert.match(w.intro, /^Copy the description first/);
    assert.match(w.box, /^A vehicle \(white Ford van\) with plate TST2066 \(NY\) was parked in the crosswalk at /);
    await page.click('#web-close');
    // placard misuse has its own part of 311's page, and no Problem Detail to pick
    const placard = await page.evaluate(() => { showWebSteps({ ...store.all().find(r => r.plate === 'TST2055'), violation: 'permit' }); const t = document.querySelector('#modal-root ol').innerText; document.querySelector('#web-close').click(); return t; });
    assert.match(placard, /Report Illegally Parked City Vehicles or City Permit Misuse/); assert.doesNotMatch(placard, /Problem Detail/);
    await liveReal();
    await page.setViewportSize({ width: 412, height: 839 }); await gps({ ...POINT, accuracy: 8 }); await fixWith(8);
  });
  await step('block names: map words spelled out, no empty house number, and no corner named after a CONNECTOR', async () => {
    const t = await page.evaluate(() => ({
      mid: placeLine({ street: 'GRAND CONC', houseNumber: '2260', borough: 'BRONX', atIntersection: false }),
      corner: placeLine({ street: 'GRAND CONC', borough: 'BRONX', atIntersection: true, nearestCross: 'CONNECTOR', crossFrom: 'CONNECTOR', crossTo: 'E 183 ST' }),
      fields: placeFields({ street: 'GRAND CONC', borough: 'BRONX', atIntersection: true, nearestCross: 'CONNECTOR', crossFrom: 'CONNECTOR', crossTo: 'E 183 ST' }).crossFrom,
      web: webAddress({ where: 'front', houseNumber: '', street: 'W 17 ST', borough: 'MANHATTAN' }),
    }));
    assert.deepEqual(t, { mid: '2260 Grand Concourse, Bronx', corner: 'Grand Concourse & E 183 St, Bronx', fields: 'E 183 ST', web: 'W 17 St, Manhattan' });
  });
  await step('first visit: a tap on a violation before "Turn on camera and location" asks for the location too and fills in the block', async () => {
    const c3 = await browser.newContext({ ...devices['Pixel 7'], geolocation: { ...POINT, accuracy: 8 }, permissions: ['geolocation', 'camera'] }); c3.setDefaultTimeout(LONG);
    try {
      await c3.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
      await c3.addInitScript(() => {
        window.__curbTest = {}; let asked = false; const q = navigator.permissions.query.bind(navigator.permissions), g = navigator.geolocation, w = g.watchPosition.bind(g);
        navigator.permissions.query = d => (d && d.name === 'geolocation' && !asked ? Promise.resolve({ state: 'prompt' }) : q(d)); // a phone that was never asked
        g.watchPosition = (...a) => { asked = true; window.__geoAsked = true; return w(...a); };
      });
      const p3 = await c3.newPage(); const errs = []; p3.on('pageerror', e => errs.push(e.message));
      await p3.goto(url); await p3.waitForFunction(() => typeof store !== 'undefined' && store.backend);
      await p3.click('#vgrid [data-v="hydrant"]');
      await p3.waitForFunction(() => location.hash === '#result' && draft && draft.street, null, { timeout: LONG });
      const d = await p3.evaluate(() => ({ asked: !!window.__geoAsked, street: draft.street, src: draft.locSource, checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent) }));
      assert.equal(d.asked, true); assert.equal(d.street, 'CROSBY ST'); assert.equal(d.src, 'current');
      assert.ok(d.checks.some(c => /Location: Crosby St & Spring St, Manhattan \(your current location\)/.test(c)), d.checks.join(' | '));
      assert.deepEqual(errs, []);
    } finally { await c3.close(); }
  });

  // ---- the camera path and the plate models ----
  await step('camera: zoom buttons, the region the reader is given, and what the camera gave', async () => {
    await page.evaluate(() => { location.hash = 'report'; });
    await page.waitForFunction(() => cam.on && document.querySelectorAll('#vf-tools [data-zoom]').length >= 2, null, { timeout: LONG });
    const before = await page.evaluate(() => ({ r: visibleRegion(), vw: video.videoWidth, vh: video.videoHeight, facts: cam.facts }));
    assert.ok(before.r.w <= before.vw && before.r.h <= before.vh && before.r.x >= 0 && before.r.y >= 0, JSON.stringify(before));
    assert.match(before.facts.video, /^\d+x\d+$/);
    await page.click('#vf-tools [data-zoom="2"]');
    const after = await page.evaluate(() => ({ zoom: cam.zoom, digital: cam.digital, r: visibleRegion(), on: document.querySelector('#vf-tools [data-zoom="2"]').classList.contains('on'), saved: JSON.parse(localStorage.getItem('curb.settings.v1')).zoom }));
    assert.equal(after.zoom, 2); assert.ok(after.on); assert.equal(after.saved, 2);
    // a camera with no zoom of its own is cropped instead: the reader then gets half the width, at full detail
    if (after.digital) assert.ok(Math.abs(after.r.w - before.r.w / 2) <= 2, `${after.r.w} vs ${before.r.w}`);
    await page.click('#vf-tools [data-zoom="1"]');
  });

  await step('camera: a plate read expires after 3 s, and an unsure one stops on the check screen', async () => {
    await page.evaluate(() => { __setLive({ plate: 'TST1234', age: 3500 }); });
    assert.equal(await page.evaluate(() => livePlate()), null, 'a read from 3.5 s ago is not this car any more');
    await gps({ ...POINT, accuracy: 8 }); await fixWith(8); // a good fix, so the plate is the only reason to stop
    await page.evaluate(() => { window.__curbTest.sms = null; __setLive({ plate: 'TST7777', agree: 1, unsure: true }); });
    await page.click('#vgrid [data-v="hydrant"]');
    await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#view-result .checks'), null, { timeout: LONG });
    const t = await page.evaluate(() => ({ sms: window.__curbTest.sms, checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent), cam: draft.camera }));
    assert.equal(t.sms, null, 'no text opened for an unsure plate');
    assert.ok(t.cam && /^\d+x\d+$/.test(t.cam.video), 'the report notes what the camera gave');
    await page.waitForFunction(() => draft && !draft._reading, null, { timeout: LONG });
  });

  await step('Bad read: keeps the picture and the reader\'s answer on the phone, takes the typed plate as the truth, exports a .zip', async () => {
    await page.click('[data-act="badread"]');
    await page.waitForFunction(() => draft && draft._missId, null, { timeout: LONG });
    await page.fill('#r-plate', 'TST7778');
    await page.click('[data-act="save"]');
    await page.waitForFunction(async () => { const l = await misses.list(); return l.length === 1 && l[0].truth === 'TST7778'; }, null, { timeout: LONG });
    const m = await page.evaluate(async () => { const [x] = await misses.list(); return { size: x.blob.size, type: x.blob.type, shown: x.shown, read: x.read, w: x.w, source: x.source, saved: store.all().find(r => r.plate === 'TST7778') }; });
    assert.ok(m.size > 5000 && m.type === 'image/jpeg', JSON.stringify(m)); assert.equal(m.source, 'camera'); assert.ok(m.read);
    assert.ok(m.saved && !('_missId' in m.saved) && !('_read' in m.saved), 'the report itself carries no bad-read fields');
    await page.evaluate(() => { location.hash = 'about'; });
    await page.waitForFunction(() => /1 bad read kept on this phone/.test(document.querySelector('#miss-note').textContent));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#miss-export')]);
    assert.match(dl.suggestedFilename(), /^tattletale-bad-reads-\d{4}-\d{2}-\d{2}\.zip$/);
    const zip = fs.readFileSync(await dl.path()).toString('latin1');
    assert.ok(zip.includes('labels.csv') && /miss-m[a-z0-9]+\.jpg,TST7778,NY,/.test(zip), 'labels.csv carries the typed plate');
    await page.click('#miss-clear'); await page.click('#miss-clear');
    await page.waitForFunction(() => /No bad reads kept/.test(document.querySelector('#miss-note').textContent));
    assert.match(await page.evaluate(() => document.querySelector('#cam-facts').textContent), /video \d+x\d+/);
  });

  await step('plate models: a drawn TST plate in a chosen photo is found and read by both readers, and one tap follows their verdict', async () => {
    await page.waitForFunction(() => ocr.ready, null, { timeout: LONG });
    const b64 = await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d');
      g.fillStyle = '#6d7379'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#2e3236'; g.fillRect(200, 250, 1200, 600);
      g.fillStyle = '#f7f3e3'; g.fillRect(560, 620, 480, 220); g.strokeStyle = '#111'; g.lineWidth = 8; g.strokeRect(560, 620, 480, 220);
      g.fillStyle = '#12306b'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.fillText('NEW YORK', 800, 668); g.font = 'bold 120px Arial'; g.fillText('TST4567', 800, 800);
      return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    });
    const when = await page.evaluate(() => TTReport.toLocalInput(new Date(Date.now() - 40 * 60000)));
    const jpg = exifJpeg({ when, lat: POINT.latitude, lon: POINT.longitude, acc: 6 }, Buffer.from(b64, 'base64')).toString('base64');
    await page.evaluate(() => { location.hash = 'report'; window.__curbTest.sms = null; });
    await page.evaluate(async b => { const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); await fromGallery(new File([u], 'IMG_4567.jpg', { type: 'image/jpeg', lastModified: Date.now() }), 'picker'); }, jpg);
    await page.waitForFunction(() => location.hash === '#result' && draft && !draft._reading && draft._read, null, { timeout: LONG });
    const d = await page.evaluate(() => ({ plate: draft.plate, unsure: !!draft.plateUnsure, state: draft.plateState, read: draft._read, box: !!lastShot.box, solid: solidDraft(draft) }));
    assert.equal(d.plate, 'TST4567'); assert.equal(d.read.via, 'plate'); assert.equal(d.read.agree, true, JSON.stringify(d.read));
    assert.equal(d.state, 'NY'); assert.ok(d.box, 'the plate box is drawn on the photo');
    assert.equal(d.unsure, !d.read.sure, 'unsure exactly when the readers did not call it sure'); assert.equal(d.solid, d.read.sure);
    console.log(`  plate models: read TST4567 in ${d.read.ms} ms (both readers agreed; weakest character ${d.read.pmin}; sure: ${d.read.sure})`);
    // a drawn plate is not a real one, so the readers may or may not call it sure: either way the app must follow them
    await page.click('#view-result [data-pick="bike_lane"]');
    if (d.read.sure) {
      await page.waitForFunction(() => window.__curbTest.sms, null, { timeout: LONG });
      assert.match(await page.evaluate(() => window.__curbTest.sms), /Vehicle: plate TST4567 \(NY\), parked in the bike lane/);
      await page.waitForSelector('#sent-yes'); await page.click('#sent-yes');
    } else {
      await pageTime(page, 600);
      const t = await page.evaluate(() => ({ sms: window.__curbTest.sms, hash: location.hash, checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent) }));
      assert.equal(t.sms, null, 'no text for a plate the readers are not sure of'); assert.equal(t.hash, '#result');
      assert.ok(t.checks.some(c => /The reader is not sure of it/.test(c)), t.checks.join(' | '));
      await page.click('[data-act="discard"]');
    }
  });

  // a drawn plate on a car-coloured panel, as a JPEG the app can be handed (an invented TST plate)
  const drawnPlate = (pg, plate) => pg.evaluate(plate => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d');
    g.fillStyle = '#6d7379'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#2e3236'; g.fillRect(200, 250, 1200, 600);
    g.fillStyle = '#f7f3e3'; g.fillRect(560, 620, 480, 220); g.strokeStyle = '#111'; g.lineWidth = 8; g.strokeRect(560, 620, 480, 220);
    g.fillStyle = '#12306b'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.fillText('NEW YORK', 800, 668); g.font = 'bold 120px Arial'; g.fillText(plate, 800, 800);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, plate);

  await step('dim light: four noisy frames that moved between shots are lined up and read as one plate', async () => {
    const out = await page.evaluate(async () => {
      // the drawn plate at night: darkened to 22%, new noise in every frame, and the phone moved a few pixels each time
      const base = document.createElement('canvas'); base.width = 1600; base.height = 1200; const g = base.getContext('2d');
      g.fillStyle = '#6d7379'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#2e3236'; g.fillRect(200, 250, 1200, 600);
      g.fillStyle = '#f7f3e3'; g.fillRect(660, 560, 280, 130); g.strokeStyle = '#111'; g.lineWidth = 5; g.strokeRect(660, 560, 280, 130);
      g.fillStyle = '#12306b'; g.font = 'bold 24px Arial'; g.textAlign = 'center'; g.fillText('NEW YORK', 800, 588); g.font = 'bold 70px Arial'; g.fillText('TST4567', 800, 666);
      const frame = (k, dx, dy) => {
        const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const h = c.getContext('2d', { willReadFrequently: true });
        h.filter = 'brightness(0.22) contrast(0.8)'; h.drawImage(base, dx, dy); h.filter = 'none';
        const im = h.getImageData(0, 0, 1600, 1200), d = im.data; let s = (k * 7919 + 11) >>> 0;
        for (let i = 0; i < d.length; i += 4) { s = (s * 1664525 + 1013904223) >>> 0; const n = ((s >>> 16) / 65535 - 0.5) * 60; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
        h.putImageData(im, 0, 0); return createImageBitmap(c);
      };
      const moves = [[0, 0], [7, -4], [-9, 6], [13, 9]];
      const one = await ocr.read(await frame(0, 0, 0), { zoom: true });
      const four = await ocr.read(await frame(0, 0, 0), { zoom: true, frames: await Promise.all(moves.slice(1).map(([dx, dy], i) => frame(i + 1, dx, dy))) });
      const pick = r => ({ plate: r.plate || '', stacked: r.stacked || 0, pmin: r.pmin ?? null, agree: r.agree ?? null, ms: r.ms });
      return { one: pick(one), four: pick(four) };
    });
    console.log(`  dim burst: one frame read "${out.one.plate}" (weakest character ${out.one.pmin}); four averaged read "${out.four.plate}" (${out.four.pmin}) in ${out.four.ms} ms`);
    assert.equal(out.four.stacked, 4, 'all four frames were lined up and used: ' + JSON.stringify(out.four));
    assert.equal(out.four.plate, 'TST4567');
    assert.equal(out.one.stacked, 0);
    if (out.one.plate === 'TST4567') assert.ok(out.four.pmin >= out.one.pmin - 0.05, 'averaging does not make a readable plate worse');
  });

  await step('dim light on the camera: the live view sends bursts, the tap keeps its spare frames, Light is asked for', async () => {
    const STACK = await page.evaluate(() => TTCapture.STACK);
    await page.evaluate(() => { location.hash = 'report'; });
    await page.waitForFunction(() => cam.on, null, { timeout: LONG });
    await gps({ ...POINT, accuracy: 8 }); await fixWith(8);
    await page.evaluate(() => {
      window.__realQuality = frameQuality; frameQuality = () => ({ sharp: 100, lum: 30 }); // the fake camera is bright: say it is not
      window.__reads = []; const read = ocr.read.bind(ocr); window.__realRead = ocr.read; ocr.read = (b, o = {}) => { window.__reads.push({ live: !!o.live, zoom: !!o.zoom, frames: (o.frames || []).length }); return read(b, o); };
      window.__realTorch = cam.canTorch; cam.canTorch = true; cam.torch = false; cam.lightOff = false; // as on a phone with a light, switched off
    });
    await page.waitForFunction(() => window.__reads.some(r => r.live && r.frames === TTCapture.STACK.live - 1), null, { timeout: LONG });
    await page.waitForFunction(() => document.querySelector('#vf-tools [data-torch]')?.classList.contains('ask'), null, { timeout: LONG });
    assert.match(await page.evaluate(() => { cam.live = null; updateChips(); return document.querySelector('#chip-plate').textContent; }), /^Dark: tap Light, or use Phone camera$/);
    // a tap with a plate the reader is unsure of: the check screen read gets the burst
    await page.evaluate(() => { window.__curbTest.sms = null; window.__reads.length = 0; __setLive({ plate: 'TST7777', agree: 1, unsure: true }); });
    await page.click('#vgrid [data-v="hydrant"]');
    await page.waitForFunction(() => location.hash === '#result' && draft && !draft._reading && draft._read, null, { timeout: LONG });
    const t = await page.evaluate(() => ({ reads: window.__reads.filter(r => r.zoom), cam: draft.camera, sms: window.__curbTest.sms }));
    assert.equal(t.sms, null);
    await page.evaluate(() => { frameQuality = window.__realQuality; ocr.read = window.__realRead; cam.canTorch = window.__realTorch; });
    assert.ok(t.reads.some(r => r.frames === STACK.tap - 1), 'the read on the check screen was given the spare frames: ' + JSON.stringify(t.reads));
    assert.match(t.cam.burst, new RegExp('^[0-9]+ frames, the sharpest kept, ' + STACK.tap + ' averaged for the read$')); assert.equal(t.cam.brightness, 30);
    await page.click('[data-act="discard"]');
  });

  await step('Anti-blur: offered only where the camera lets a page set the exposure, lengthens when the frame goes black, then gives up', async () => {
    await page.evaluate(() => { location.hash = 'report'; });
    await page.waitForFunction(() => cam.on && document.querySelector('#vf-tools [data-zoom]'), null, { timeout: LONG });
    // Chromium's fake camera says whether it takes a manual exposure. The button must be there exactly when it does.
    const real = await page.evaluate(() => { const c = cam.track.getCapabilities(); return { plan: TTCapture.shutterPlan(c), button: !!document.querySelector('#vf-tools [data-fast]'), mode: c.exposureMode || null, time: c.exposureTime || null }; });
    assert.equal(real.button, !!real.plan, JSON.stringify(real));
    if (real.plan) { // the real thing, on the fake camera: the track must end up in manual mode at the plan's shortest time, and back
      await page.click('#vf-tools [data-fast]');
      await page.waitForFunction(() => cam.fast && cam.track.getSettings().exposureMode === 'manual' && cam.track.getSettings().exposureTime === cam.shutter.steps[0], null, { timeout: LONG });
      const st = await page.evaluate(() => ({ t: cam.track.getSettings().exposureTime, steps: cam.shutter.steps, fact: cam.facts.exposure, on: document.querySelector('#vf-tools [data-fast]').classList.contains('on') }));
      assert.ok(st.on); assert.equal(st.t, st.steps[0]);
      await page.click('#vf-tools [data-fast]'); // off again (this test camera has no automatic mode to go back to, so only the app's side is checked)
      assert.equal(await page.evaluate(() => cam.fast), false);
      console.log(`  Anti-blur on Chromium's test camera: it took a manual exposure of ${st.t / 10} ms (steps offered: ${st.steps.map(x => x / 10 + ' ms').join(', ')})`);
    }
    await page.evaluate(() => {
      window.__asked = []; cam.track.applyConstraints = c => { window.__asked.push(c.advanced[0]); return Promise.resolve(); };
      cam.shutter = TTCapture.shutterPlan({ exposureMode: ['continuous', 'manual'], exposureTime: { min: 1, max: 5000 }, iso: { min: 50, max: 3200 } }); renderCamTools();
    });
    await page.click('#vf-tools [data-fast]');
    assert.deepEqual(await page.evaluate(() => window.__asked.pop()), { exposureMode: 'manual', exposureTime: 20, iso: 3200 });
    const steps = await page.evaluate(() => { const seen = []; for (let i = 0; i < 12 && cam.fast; i++) { tendShutter(4); seen.push(cam.fast ? cam.shutter.steps[cam.fastStep] : 'off'); } return { seen, last: window.__asked.pop(), on: document.querySelector('#vf-tools [data-fast]').classList.contains('on') }; });
    assert.deepEqual([...new Set(steps.seen)], [20, 40, 83, 167, 'off'], 'three dark looks at each exposure, then the next longer one: ' + steps.seen.join(','));
    assert.deepEqual(steps.last, { exposureMode: 'continuous' }); assert.equal(steps.on, false);
    assert.equal(await page.evaluate(() => { tendShutter(200); return cam.fast; }), false);
  });

  await step('Phone camera: a photo from the phone\'s own camera is taken as now and here, and read at full size', async () => {
    const b64 = await drawnPlate(page, 'TST4567');
    await page.evaluate(() => { location.hash = 'report'; window.__curbTest.sms = null; });
    await gps({ ...POINT, accuracy: 8 }); await fixWith(8);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btn-native')]);
    assert.equal(await chooser.element().getAttribute('capture'), 'environment');
    await chooser.setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') }); // no time or place inside it
    await page.waitForFunction(() => location.hash === '#result' && draft && !draft._reading && !draft._locating && draft._read, null, { timeout: LONG });
    const d = await page.evaluate(() => ({ plate: draft.plate, time: draft.timeSource, loc: draft.locSource, street: draft.street, cam: draft.camera, age: Date.now() - TTReport.fromLocalInput(draft.observedAt), checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent) }));
    assert.equal(d.plate, 'TST4567'); assert.equal(d.time, 'camera'); assert.equal(d.loc, 'current'); assert.ok(d.street, 'the block comes from where the phone is');
    assert.ok(d.age >= 0 && d.age < 120000, `taken now, not at the file's date: ${d.age} ms`);
    assert.deepEqual(d.cam, { source: 'phone camera', photo: '1600x1200' });
    assert.ok(d.checks.some(c => /just now, with the phone's camera/.test(c)), d.checks.join(' | '));
    await page.click('[data-act="discard"]');
  });

  await step('first visit: plates are read once the first part is down, the rest follows, and it all works with the network off', async () => {
    let release; hold = new Promise(ok => { release = ok; });
    const ctx2 = await browser.newContext({ ...devices['Pixel 7'], geolocation: { ...POINT, accuracy: 8 }, permissions: ['geolocation', 'camera'], extraHTTPHeaders: { 'x-tt-test': 'first-visit' } }); ctx2.setDefaultTimeout(LONG);
    try {
      await ctx2.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
      await ctx2.addInitScript(() => { window.__curbTest = {}; }); await ctx2.addInitScript(SET_LIVE);
      const p2 = await ctx2.newPage(); const errs = []; p2.on('pageerror', e => errs.push(e.message));
      await p2.goto(url);
      await p2.waitForFunction(() => typeof ocr !== 'undefined' && ocr.ready, null, { timeout: LONG });
      const early = await p2.evaluate(() => ({ full: ocr.full, done: ocr.done, note: document.querySelector('#ocr-note').textContent, bar: !document.querySelector('#ocr-progress').hidden }));
      assert.equal(early.full, false); assert.equal(early.done, false); assert.ok(early.bar, 'the bar stays up for the second part');
      assert.match(early.note, /^Plates can be read now\. Getting the second reader that double-checks them: \d+% of about 14 MB\. Until it is in, every plate stops for a check\.$/);
      const b64 = await drawnPlate(p2, 'TST4567');
      const readIt = () => p2.evaluate(async b => { const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const r = await ocr.read(await createImageBitmap(new Blob([u], { type: 'image/jpeg' })), { zoom: true, textWaitMs: 300 }); return { plate: r.plate, sure: !!r.sure, agree: !!r.agree, partial: !!r.partial, unsure: !TTReport.plateSureAlone(r) }; }, b64);
      const first = await readIt();
      assert.deepEqual(first, { plate: 'TST4567', sure: false, agree: false, partial: true, unsure: true }, 'read by the plate models alone, and never sure');
      assert.match(await p2.evaluate(() => { cam.on = true; __setLive({ plate: 'TST4567', score: 4, unsure: true }); updateChips(); const t = document.querySelector('#chip-plate').textContent; cam.on = false; cam.live = null; return t; }), /TST4567 NY · will need a check/);
      release(); hold = null;
      await p2.waitForFunction(() => ocr.done && ocr.full, null, { timeout: LONG });
      assert.equal(await p2.evaluate(() => document.querySelector('#ocr-note').textContent), '');
      const second = await readIt();
      assert.equal(second.plate, 'TST4567'); assert.equal(second.agree, true); assert.equal(second.partial, false);
      // the five big files are kept under their own name, whoever was in charge of the page when they were asked for,
      // and beside them the face detector a record needs (232 KB, fetched once by the service worker when it installs)
      await p2.waitForFunction(async () => (await (await caches.open('tt-models-1')).keys()).length === 6, null, { timeout: LONG });
      await p2.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: LONG });
      await ctx2.setOffline(true); const before = asked2.length;
      await p2.reload();
      await p2.waitForFunction(() => typeof ocr !== 'undefined' && ocr.done && ocr.full, null, { timeout: LONG });
      const off = await readIt();
      assert.equal(off.plate, 'TST4567'); assert.equal(off.agree, true);
      assert.equal(asked2.length, before, 'nothing was asked of the server with the network off');
      const big = asked2.filter(n => /\.onnx$|\.wasm$/.test(n));
      assert.deepEqual([...big].sort(), ['/models/det.onnx', '/models/face-det.onnx', '/models/plate-det.onnx', '/models/plate-rec.onnx', '/models/rec.onnx', '/vendor/ort-wasm-simd-threaded.wasm'], 'each big file was downloaded once: ' + big.join(', '));
      assert.deepEqual(errs, []);
    } finally { hold = null; release && release(); await ctx2.close(); }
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
    // About says what one tap does: it opens a text, and nothing is sent until the rider presses Send
    const about = await page.evaluate(() => document.querySelector('#view-about').textContent);
    assert.match(about, /One tap opens the text only when the plate is sure and the place is sure; nothing goes to 311 until you press Send\./);
    assert.ok(!/One tap sends|files it with NYPD/.test(about), 'no claim that the app sends, or of what 311 does with a text');
  });
  await step('My reports: a text opened earlier (not the one in the bar) can be marked "I didn\'t send it" there', async () => {
    await page.evaluate(() => store.save({ id: 'u1', kind: 'parking', violation: 'bike_lane', createdAt: new Date().toISOString(), observedAt: TTReport.toLocalInput(new Date()), plate: 'TST3311', plateState: 'NY', street: 'CROSBY ST', borough: 'MANHATTAN', where: 'front', status: 'opened', channel: 'sms', sentAt: new Date().toISOString(), outcome: 'Waiting', photoKept: false, ref: '', notes: '' }));
    await page.evaluate(() => { location.hash = 'log'; }); await page.waitForSelector('[data-open="u1"]');
    await page.click('[data-open="u1"]'); await page.click('[data-log="unsent"][data-id="u1"]');
    const r = await page.evaluate(() => { const x = store.get('u1'); return { status: x.status, sentAt: x.sentAt, chip: [...document.querySelectorAll('[data-open="u1"] .chip')].map(c => c.textContent) }; });
    assert.deepEqual([r.status, r.sentAt], ['logged', undefined]); assert.ok(r.chip.includes('Saved only'), r.chip.join(' | '));
    await page.evaluate(() => store.remove('u1'));
  });


  // ---- photo queue: pick several photos, step through them ----
  let baseJpeg; // a real, decodable JPEG made in Chromium; each fixture gets its own EXIF time and GPS
  const fixture = (name, when, pos) => ({ name, mimeType: 'image/jpeg', buffer: exifJpeg({ when, lat: pos?.latitude, lon: pos?.longitude, acc: pos ? 5 : undefined }, baseJpeg) });
  const pickFiles = async files => {
    await page.evaluate(() => { delete window.showOpenFilePicker; window.__curbTest.queue = null; window.__curbTest.readPlate = f => f.name.split(/[_.]/)[0].toUpperCase(); });
    await page.evaluate(() => { location.hash = 'report'; });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btn-pick')]);
    const clock = () => page.evaluate(() => performance.now()), t0 = await clock(); await chooser.setFiles(files); // in the page's time
    await page.waitForFunction(() => window.__curbTest.queue, null, { timeout: LONG });
    return Math.round(await clock() - t0);
  };
  const clearQueue = () => page.evaluate(async () => { for (const r of queued()) await store.remove(r.id); window.__curbTest.smsLog = []; });

  await step('queue: 5 photos from the picker reach 5 drafts, one at a time, in under 60 s', async () => {
    const b64 = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#789'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff'; g.fillRect(200, 200, 240, 80); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; });
    baseJpeg = Buffer.from(b64, 'base64');
    const files = [0, 1, 2, 3, 4].map(i => fixture(`tst500${i}_${i}.jpg`, `2026-11-29T08:${10 + i * 5}:00`, POINT));
    const ms = await pickFiles(files);
    const q = await page.evaluate(() => ({ out: window.__curbTest.queue, rows: queued().map(r => [r.plate, r.status, r.photoKept, !!r.street]), nav: document.querySelector('#nav-queue').textContent, view: location.hash, list: document.querySelectorAll('#view-queue .item').length }));
    assert.equal(q.out.added.length, 5); assert.equal(q.out.merged.length, 0);
    assert.deepEqual(q.rows.map(r => r[0]), ['TST5000', 'TST5001', 'TST5002', 'TST5003', 'TST5004']);
    assert.ok(q.rows.every(r => r[1] === 'queued' && r[2] === true && r[3] === true), JSON.stringify(q.rows));
    // on a 375 px phone each car's text has room beside its thumbnail and its buttons sit underneath, not on top of it
    await page.setViewportSize({ width: 375, height: 812 });
    const boxes = await page.$$eval('#view-queue .item', els => els.map(el => { const t = el.querySelector('.qhead > div').getBoundingClientRect(), b = el.querySelector('.row').getBoundingClientRect(); return [Math.round(t.width), b.top >= t.bottom - 1]; }));
    assert.ok(boxes.every(([w, below]) => w >= 180 && below), JSON.stringify(boxes));
    await page.setViewportSize({ width: 412, height: 915 });
    assert.equal(q.list, 5); assert.equal(q.nav, 'Queue (5)'); assert.equal(q.view, '#queue');
    assert.ok(ms < 60000, `${ms} ms`);
    console.log(`  queue: 5 fixture photos -> 5 drafts in ${ms} ms (OCR stubbed by the test hook; the plate reader itself is not run here)`);
  });
  await step('queue: stepping through sends one text per tap, then the next car on return, and never two', async () => {
    await page.evaluate(() => { window.__curbTest.smsLog = []; });
    await page.click('[data-q="start"]');
    await page.waitForSelector('#view-result [data-q="skip"]');
    assert.match(await page.textContent('#view-result .notice'), /Car 1 of 5/);
    await page.click('#view-result [data-pick="bike_lane"]');
    await page.waitForFunction(() => window.__curbTest.smsLog.length === 1 && /#queue/.test(location.hash));
    await pageTime(page, 600);
    let t = await page.evaluate(() => ({ log: window.__curbTest.smsLog, st: store.all().filter(r => r.status === 'opened' && /^TST5/.test(r.plate)).map(r => r.plate), awaiting: /come back/.test(document.querySelector('#view-queue').textContent) }));
    assert.equal(t.log.length, 1); assert.match(t.log[0], /Where: Crosby St & Spring St/); assert.match(t.log[0], /TST5000/); assert.deepEqual(t.st, ['TST5000']); assert.ok(t.awaiting);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // the page is visible again after Messages
    await page.waitForSelector('#view-result [data-q="skip"]');
    assert.match(await page.textContent('#view-result .notice'), /Car 2 of 5/);
    assert.equal(await page.evaluate(() => window.__curbTest.smsLog.length), 1, 'returning to the page opens no text by itself');
    await page.click('#view-result [data-q="skip"]');
    await page.waitForFunction(() => /Car 3 of 5/.test(document.querySelector('#view-result .notice')?.textContent || ''));
    await page.click('#view-result [data-q="discard"]'); assert.equal(await page.evaluate(() => queued().length), 4, 'one tap on Discard deletes nothing');
    await page.click('#view-result [data-q="discard"]');
    await page.waitForFunction(() => /Car 4 of 5/.test(document.querySelector('#view-result .notice')?.textContent || ''));
    t = await page.evaluate(() => ({ n: window.__curbTest.smsLog.length, left: queued().map(r => r.plate) }));
    assert.equal(t.n, 1); assert.deepEqual(t.left, ['TST5001', 'TST5003', 'TST5004'], 'TST5002 discarded, TST5001 skipped but kept');
    await page.click('#view-result [data-q="back"]');
  });
  await step('queue: two photos of one plate 3 min apart merge; a photo with no GPS stops for an address', async () => {
    await clearQueue();
    const ms = await pickFiles([fixture('tst7777_a.jpg', '2026-11-29T09:00:00', POINT), fixture('tst7777_b.jpg', '2026-11-29T09:03:00', POINT), fixture('tst8888.jpg', '2026-11-29T09:10:00', null)]);
    const q = await page.evaluate(async () => { const rs = queued(); return { out: window.__curbTest.queue, rows: rs.map(r => ({ plate: r.plate, re: (r.rechecks || []).length, photo: (r.rechecks || [])[0]?.photo, street: r.street })), k1: rs[0] && !!(await store.getPhoto(rs[0].id + '#k1')) }; });
    assert.equal(q.out.added.length, 2); assert.equal(q.out.merged.length, 1);
    assert.deepEqual(q.rows.map(r => [r.plate, r.re, !!r.street]), [['TST7777', 1, true], ['TST8888', 0, false]]);
    assert.ok(q.k1, 'the later photo is kept as a re-check');
    // one tap on the clear car opens one text; the no-GPS car then waits on the address and opens nothing
    await page.click('[data-q="start"]'); await page.waitForSelector('#view-result [data-q="skip"]');
    await page.click('#view-result [data-pick="hydrant"]');
    await page.waitForFunction(() => window.__curbTest.smsLog.length === 1);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => /TST8888|Car 2 of 2/.test(document.querySelector('#view-result')?.textContent || ''));
    await page.click('#view-result [data-pick="hydrant"]'); await pageTime(page, 500);
    const t = await page.evaluate(() => ({ n: window.__curbTest.smsLog.length, checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent), hash: location.hash }));
    assert.equal(t.n, 1, 'no text for the car without an address'); assert.equal(t.hash, '#result');
    assert.ok(t.checks.some(c => /address|block/i.test(c)), t.checks.join(' | '));
    await page.click('#view-result [data-q="back"]'); await clearQueue();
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
    await p2.waitForFunction(() => /added/.test(document.querySelector('#bk-status').textContent), null, { timeout: LONG });
    const after = await p2.evaluate(async () => ({ rows: store.all().map(r => [r.id, r.status, r.plate, r.updatedAt]).sort(), photo: (await store.getPhoto(store.all().find(x => x.plate === 'TST1234').id)).size, note: document.querySelector('#bk-status').textContent }));
    assert.deepEqual(after.rows, before.rows); assert.equal(after.photo, before.photo);
    await p2.setInputFiles('#bk-file', file);
    await p2.waitForFunction(() => /already here/.test(document.querySelector('#bk-status').textContent), null, { timeout: LONG });
    assert.equal(await p2.evaluate(() => store.all().length), before.rows.length);
    await p2.close();
    await page.evaluate(() => { location.hash = 'report'; });
  });

  await step('Stats: street complaints apart from station houses, drawn from canned city rows (no live request)', async () => {
    const CITY = /data\.cityofnewyork\.us/, urls = [];
    const D = { s: 'The Police Department issued a summons in response to the complaint.', n: 'The Police Department responded to the complaint and determined that police action was not necessary.' };
    await ctx.route(CITY, r => {
      const u = decodeURIComponent(r.request().url()); urls.push(u);
      const zoned = /'station',true,'street'\)/.test(u), z = (zone, row) => (zoned ? { zone, ...row } : row);
      const timing = [z('street', { n: '80000', f5: '640', f10: '2400', s1: '40000', s3: '24000' }), ...(zoned ? [z('station', { n: '2000', f5: '700', f10: '900', s1: '300', s3: '100' })] : [])];
      const outcomes = [z('street', { resolution_description: D.s, status: 'Closed', n: '2300' }), z('street', { resolution_description: D.n, status: 'Closed', n: '7700' }), ...(zoned ? [z('station', { resolution_description: D.n, status: 'Closed', n: '699' }), z('station', { resolution_description: D.s, status: 'Closed', n: '1' })] : [])];
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify(/sum\(case/.test(u) ? timing : outcomes) });
    });
    await page.evaluate(() => { location.hash = 'stats'; });
    await page.waitForFunction(() => /Left out: 2,000 complaints/.test(document.querySelector('#s-time')?.textContent || ''), null, { timeout: LONG });
    await page.waitForFunction(() => /Left out: 700 complaints/.test(document.querySelector('#s-city')?.textContent || ''), null, { timeout: LONG });
    const t = await page.evaluate(() => ({ text: document.querySelector('#view-stats').innerText, tiles: [...document.querySelectorAll('#s-time .tile b')].map(b => b.textContent), note: document.querySelector('#s-note').textContent }));
    assert.match(t.text, /640 of 80,000 street complaints were closed within 5 minutes of 311 logging them \(0\.8%\)/);
    assert.match(t.text, /700 of those \(35%\) were closed within 5 minutes\. Counting them, the figure would be 1\.6%\./);
    assert.match(t.text, /1 of those \(0\.1%\) were ticketed, against 23% of street complaints/);
    assert.deepEqual(t.tiles, ['0.8%', '3.0%', '30%'], 'the tiles are the street figures');
    assert.match(t.note, /7 police station houses \(the 94th, 108th, 114th, 76th, 88th, 84th and 28th Precincts\)/);
    assert.ok(!/too fast for anyone/.test(t.text), 'no claim about what officers did');
    // the third tile is named as the city's words allow: never "gone when police came"
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#s-city .tile span')].map(s => s.textContent)), ['street complaints, citywide', 'ticketed', 'police saw no criminal violation']);
    assert.doesNotMatch(t.text, /gone when police came|moved along/i);
    const citywide = urls.filter(u => !/within_circle\(location,[\d.-]+,[\d.-]+,400\)/.test(u));
    assert.equal(citywide.length, 2, 'one outcomes request and one timing request citywide');
    assert.ok(citywide.every(u => /,100\) OR .+,'station',true,'street'\) as zone/.test(u)), 'both carry the station-house zone');
    assert.ok(urls.length <= 4, `${urls.length} requests`);
    await ctx.unroute(CITY);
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
  await step('375 px wide: all five tabs fit without scrolling the tab bar', async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    const nav = await page.evaluate(() => { const n = document.querySelector('nav'); return [n.scrollWidth, n.clientWidth]; });
    assert.ok(nav[0] <= nav[1], `tab bar is ${nav[0]} px wide in a ${nav[1]} px space`);
  });
  // a release half-way through its upload can answer one script with an error: the app must still open
  for (const lost of ['lib/followup-ui.js', 'lib/followup.js', 'lib/redact.js', 'lib/record.js']) {
    await step(`the After 311 scripts fail to load (${lost}): reporting and My reports still open, and say so`, async () => {
      const ctx2 = await browser.newContext({ ...devices['Pixel 7'], geolocation: { ...POINT, accuracy: 8 }, permissions: ['geolocation', 'camera'], serviceWorkers: 'block' }); ctx2.setDefaultTimeout(LONG);
      try {
        await ctx2.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
        await ctx2.route(u => u.pathname.endsWith('/' + lost), r => r.fulfill({ status: 500, body: 'error' }));
        await ctx2.addInitScript(() => { window.__curbTest = {}; });
        const p2 = await ctx2.newPage(), errs = []; p2.on('pageerror', e => errs.push(e.message));
        await p2.goto(url);
        await p2.waitForFunction(() => typeof store !== 'undefined' && store.backend, null, { timeout: LONG });
        await p2.evaluate(async () => { await store.save({ id: 'lost1', kind: 'parking', violation: 'bike_lane', createdAt: new Date().toISOString(), observedAt: '2026-11-01T07:00:00', plate: 'TST9001', plateState: 'NY', street: 'BROADWAY', borough: 'MANHATTAN', status: 'texted', sentAt: new Date().toISOString(), lat: 40.7226, lon: -73.9982, outcome: 'Waiting' }); location.hash = 'log'; });
        await p2.waitForSelector('[data-open="lost1"]', { timeout: LONG });
        assert.ok(await p2.$('#fu-missing'), 'My reports says the After 311 part did not load');
        await p2.click('[data-open="lost1"]');
        assert.ok(await p2.$('[data-log="save"][data-id="lost1"]'), 'the editor opens');
        await p2.evaluate(() => { location.hash = 'report'; });
        await p2.waitForSelector('#vgrid button', { timeout: LONG });
        await p2.evaluate(() => { location.hash = 'about'; });
        await p2.waitForSelector('#bk-export', { timeout: LONG });
        // the lost script's own error is expected (a module that needs it may say so); nothing else may throw
        const other = errs.filter(m => !/TTFollow|followup/i.test(m));
        assert.deepEqual(other, []);
      } finally { await ctx2.close(); }
    });
  }
  // what a last read before the release found (tt-v20): one page of its own, a small phone
  const ctx3 = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 320, height: 568 }, geolocation: { ...POINT, accuracy: 8 }, permissions: ['geolocation'], serviceWorkers: 'block' }); ctx3.setDefaultTimeout(LONG);
  await ctx3.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
  await ctx3.addInitScript(() => { window.__curbTest = {}; });
  const p3 = await ctx3.newPage(); p3.on('pageerror', e => pageErrors.push(e.message));
  await p3.goto(url); await p3.waitForFunction(() => typeof store !== 'undefined' && store.backend, null, { timeout: LONG });
  const saved = o => p3.evaluate(async o => { await store.save({ kind: 'parking', violation: 'bike_lane', createdAt: new Date(Date.now() - 36e5).toISOString(), sentAt: new Date(Date.now() - 36e5).toISOString(), observedAt: '2026-11-01T07:00:00', plate: 'TST4444', plateState: 'NY', houseNumber: '520', street: 'BROADWAY', borough: 'MANHATTAN', where: 'front', status: 'texted', channel: 'sms', ref: '', lat: 40.7226, lon: -73.9982, outcome: 'Waiting', ...o }); openId = o.id; if (location.hash === '#log') renderLog(); else location.hash = 'log'; }, o);
  const resend = async id => { await p3.click(`[data-log="resend"][data-id="${id}"]`); await p3.waitForSelector('#r-message'); };
  await step('a report already sent to 311 stays as it was sent when it is opened again and only saved; the changed plate is a copy that says it was not sent', async () => {
    for (const [id, status, channel] of [['ed1', 'texted', 'sms'], ['ed2', 'web', 'web'], ['ed3', 'opened', 'sms'], ['ed4', 'logged', 'sms']]) {
      await saved({ id, status, channel, ref: status === 'texted' ? '311-22222222' : '' }); await resend(id);
      await p3.fill('#r-plate', 'TST4445'); await p3.click('[data-act="save"]'); await p3.waitForFunction(() => location.hash === '#log' && !draft);
      const t = await p3.evaluate(id => { const r = store.get(id); return { sent: [r.status, r.plate], copies: store.all().filter(x => x.changedFrom === id).map(x => [x.status, x.plate, x.sentAt || '', x.ref || '']) }; }, id);
      assert.deepEqual(t, status === 'logged' ? { sent: ['logged', 'TST4445'], copies: [] } : { sent: [status, 'TST4444'], copies: [['logged', 'TST4445', '', '']] }, id);
    }
  });
  await step('a 311 number put on a saved-only report counts as sent to 311, as the question says', async () => {
    await saved({ id: 'nr1', status: 'logged', plate: 'TST4446', sentAt: undefined });
    await p3.evaluate(() => { takeTexts([{ at: Date.now(), from: '', text: 'NYC311: your Service Request number is 311-98765432. https://portal.311.nyc.gov/article/?kanumber=KA-01986&example=not-a-real-page' }], 'share'); });
    await p3.waitForSelector('[data-smsput="nr1"]');
    assert.match(await p3.textContent('#modal-root'), /The one you tap counts as sent to 311/);
    const [card, wide] = await p3.evaluate(() => { const c = document.querySelector('#modal-root .card'); return [c.scrollWidth - c.clientWidth, c.querySelector('blockquote').scrollWidth - c.querySelector('blockquote').clientWidth]; });
    assert.ok(card <= 0 && wide <= 0, `a long link in 311's text runs ${Math.max(card, wide)} px out of the box`);
    await p3.click('[data-smsput="nr1"]'); await p3.waitForFunction(() => store.get('nr1').ref);
    assert.equal(await p3.evaluate(() => store.get('nr1').status), 'texted'); assert.doesNotMatch(await p3.textContent('#view-log'), /Not sent to 311/);
  });
  await step('a box over the page takes the focus, keeps the page behind it out of reach, and gives the focus back', async () => {
    await saved({ id: 'bx1', status: 'opened', plate: 'TST4447' });
    await p3.focus('#csv'); await p3.evaluate(() => { takeTexts([{ at: Date.now(), from: '', text: 'SR 311-98765433' }], 'share'); }); await p3.waitForSelector('#sms-skip');
    assert.equal(await p3.evaluate(() => document.activeElement.closest('[role="dialog"]')?.getAttribute('aria-label')), 'Which report');
    for (let i = 0; i < 8; i++) { await p3.keyboard.press('Tab'); assert.ok(await p3.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('[role="dialog"]')), `Tab ${i + 1} went behind the box`); }
    await p3.click('#sms-skip'); await p3.waitForFunction(() => !document.querySelector('#modal-root .modal'));
    assert.equal(await p3.evaluate(() => document.querySelectorAll('[inert]').length), 0, 'the page is in reach again');
    await p3.focus('#nav-log'); await p3.evaluate(() => showCopyModal('words')); assert.equal(await p3.evaluate(() => document.activeElement.id), 'copy-area', 'a box that chose its own focus keeps it');
    await p3.click('#copy-close'); await p3.waitForFunction(() => document.activeElement.id === 'nav-log');
  });
  await step('the check screen follows what the rider types: the first line, the list, and a text changed by hand', async () => {
    await saved({ id: 'ty1', status: 'queued', plate: 'TST4448', street: '', houseNumber: '', borough: '', sentAt: undefined }); await saved({ id: 'ty2', plate: 'TST4449', createdAt: new Date().toISOString(), sentAt: new Date().toISOString() });
    await p3.evaluate(() => { openQueued('ty1'); draft.fromPhoto = false; renderResult(); }); await p3.waitForSelector('#why');
    assert.match(await p3.textContent('#why'), /No block: type the address/);
    await p3.fill('#r-message', `${await p3.inputValue('#r-message')}\nThe driver is in it.`);
    await p3.fill('#r-street', 'MERCER ST'); assert.doesNotMatch(await p3.textContent('#why'), /No block/); assert.match(await p3.textContent('#view-result .checks'), /Location: .*Mercer St/);
    assert.match(await p3.textContent('#why'), /No borough: pick it/, 'a street name alone is in up to five boroughs'); assert.match(await p3.textContent('#view-result .checks'), /Location: Mercer St \(no borough: pick it below\)/);
    await p3.fill('#r-street', ''); assert.match(await p3.textContent('#view-result .checks'), /No street\. Type the address\./, 'the rider took the street out: nothing is said of the map or the GPS'); await p3.fill('#r-street', 'MERCER ST');
    await p3.selectOption('#r-borough', 'MANHATTAN'); assert.doesNotMatch(await p3.textContent('#view-result'), /no borough/i);
    await p3.fill('#r-plate', 'TST4449'); assert.match(await p3.textContent('#why'), /TST4449 was already opened/, 'a plate typed by hand is checked against the texts opened before');
    await p3.fill('#r-plate', 'TST4440'); assert.equal(await p3.evaluate(() => document.activeElement.id), 'r-plate', 'typing goes on');
    const t = await p3.inputValue('#r-message'); assert.match(t, /Where: .*Mercer St/); assert.match(t, /plate TST4440 \(NY\)/); assert.match(t, /The driver is in it\.$/);
    assert.equal(decodeURIComponent((await p3.getAttribute('#sms-link', 'href')).split('body=')[1]), t, 'the text that opens is the text shown');
    // the line about the car is the rider's own now: it is left alone, and the list says the plate is not in the text
    await p3.fill('#r-message', 'A white van blocks the lane at Mercer St'); await p3.fill('#r-plate', 'TST4441');
    assert.equal(await p3.inputValue('#r-message'), 'A white van blocks the lane at Mercer St'); assert.match(await p3.textContent('#view-result .checks'), /You changed the text by hand and it does not name the plate TST4441/);
  });
  await step('320 px: "Seen at" stays inside its card and no screen scrolls sideways', async () => {
    const at = await p3.evaluate(() => { const i = document.querySelector('#r-observedAt'), c = i.closest('.card'); return [i.getBoundingClientRect().right, c.getBoundingClientRect().right, document.documentElement.scrollWidth]; });
    assert.ok(at[0] <= at[1], `the field ends at ${at[0]}, its card at ${at[1]}`); assert.equal(at[2], 320);
  });
  await step('the bar after a text about a car with no plate read names the car, not a gap', async () => {
    await saved({ id: 'np1', plate: '', street: 'MERCER ST', houseNumber: '' }); await resend('np1'); await p3.click('#sms-link'); await p3.waitForSelector('#sent-bar');
    assert.match(await p3.textContent('#sent-bar p'), /^Text to 311 opened for the car at Mercer St, Manhattan\./);
  });
  await step('text at twice the size (a 412 px phone is then 206 px wide), and a phone on its side: the start words are whole, nothing scrolls sideways, the header scrolls away', async () => {
    await p3.goto('about:blank'); await p3.goto(url); await p3.waitForFunction(() => typeof store !== 'undefined' && store.backend, null, { timeout: LONG });
    for (const [width, height] of [[206, 390], [640, 320]]) {
      await p3.setViewportSize({ width, height });
      const at = async v => { await p3.evaluate(v => { location.hash = v; }, v); await p3.waitForFunction(v => currentView === v, v); await p3.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)))); };
      for (const v of ['report', 'idling', 'log', 'stats', 'about']) { await at(v); assert.ok(await p3.evaluate(() => document.documentElement.scrollWidth) <= width, `${v} at ${width} px is ${await p3.evaluate(() => document.documentElement.scrollWidth)} px wide`); }
      await at('report');
      const b = await p3.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return { vf: [r('#vf').top, r('#vf').bottom], h: r('#vf-start h2').top, go: r('#btn-start').bottom }; });
      assert.ok(b.h >= b.vf[0] && b.go <= b.vf[1], `${width} px: the start words are cut: ${JSON.stringify(b)}`);
      await p3.evaluate(() => new Promise(ok => { scrollTo(0, 300); requestAnimationFrame(() => requestAnimationFrame(ok)); }));
      const left = await p3.evaluate(() => Math.max(0, document.querySelector('.top').getBoundingClientRect().bottom)); assert.ok(left <= height / 3, `the header keeps ${left} of ${height} px`);
    }
  });
  await ctx3.close();
  await step('a first visit in a hurry, then no signal: the block is still found; where the map piece is missing, the app says that and not "not on a street"', async () => {
    let release; holdSw = new Promise(ok => { release = ok; });
    const ctx4 = await browser.newContext({ ...devices['Pixel 7'], geolocation: { ...POINT, accuracy: 8 }, permissions: ['geolocation', 'camera'] }); ctx4.setDefaultTimeout(LONG);
    try {
      await ctx4.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort()); await ctx4.addInitScript(() => { window.__curbTest = {}; });
      const p4 = await ctx4.newPage(); p4.on('pageerror', e => pageErrors.push(e.message)); await p4.goto(url);
      await p4.click('#btn-start'); await p4.waitForFunction(() => here.place, null, { timeout: LONG }); // the block is known before the service worker is in charge
      release(); holdSw = null; await p4.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: LONG }); await p4.waitForFunction(async () => { for (const f of geoAsked) if (!(await caches.match('geo/' + f))) return false; return geoAsked.size > 0; }); // the map piece is asked for again, and kept
      await ctx4.setOffline(true); await p4.reload(); await p4.waitForFunction(() => typeof store !== 'undefined' && store.backend, null, { timeout: LONG });
      const at = async (point, want) => { await ctx4.setGeolocation({ ...point, accuracy: 8 }); await p4.waitForFunction(want, null, { timeout: LONG }).catch(() => {}); return p4.evaluate(() => { cam.on = true; updateChips(); return [document.querySelector('#chip-loc').textContent, document.querySelector('#tap-hint').textContent]; }); };
      await p4.evaluate(() => startLocation());
      assert.match((await at(POINT, () => here.place))[0], /Crosby St & Spring St, Manhattan/);
      const far = await at({ latitude: 40.6782, longitude: -73.9442 }, () => here.lat < 40.7 && !here.place); // Brooklyn, never visited
      assert.match(far[0], /No street map for this spot without a connection/); assert.match(far[1], /no street map here without a connection/); assert.doesNotMatch(far.join(' '), /not on a/i);
    } finally { holdSw = null; release(); await ctx4.close(); }
  });
  await step('no uncaught page errors', async () => { assert.deepEqual(pageErrors, []); });
} finally {
  await browser.close(); server.close(); server.closeAllConnections?.();
}
if (waits.length) console.log(`  one tap on this machine: ${waits.join(', ')} ms from the tap until it chose to open the text (the burst, then a read of a frame captured after the photo; live reads scripted at 250 ms; TAP_WAIT_MS 1800)${RATE > 1 ? `. These are ms of the page's clock, which ran ${RATE} times slower than the wall's: not how fast this machine is` : ''}`);
for (const r of results) if (r[0] !== 'ok') tell(r); // the faults once more, together
const bad = results.filter(r => r[0] !== 'ok').length;
console.log(`${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
