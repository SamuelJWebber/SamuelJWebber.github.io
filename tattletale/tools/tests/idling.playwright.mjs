// The idling report on a phone screen, in headless Chromium: node tools/tests/idling.playwright.mjs [--out <folder for pictures>]
// (from the repository's root). A drawn truck with an invented plate stands in for the video: a canvas that is drawn for
// the second it is asked for, so the app's own steps and its own plate reader run on it. Nothing leaves this machine, DEP's
// system is never opened, and nothing is sent.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = process.argv.includes('--out') ? path.resolve(process.argv[process.argv.indexOf('--out') + 1]) : '';
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const results = [];
const step = async (name, fn) => { const t = Date.now(); try { await fn(); results.push(['ok', name, Date.now() - t]); } catch (e) { results.push(['FAIL', name, Date.now() - t, e.message]); } };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
  const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html#idling`);
  await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && document.querySelector('#btn-pick-video'));
  const shot = async (name, full = false) => { if (OUT) await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full }); };
  await shot('1-start', true);

  // the drawn video: loadVideo is the app's function that opens the file
  await page.evaluate(async () => {
    const plate = await createImageBitmap(await (await fetch('check/test-plate.png')).blob());
    window.__video = ({ secs = 190, stamp = true, name = 'TEST HAULING CO' } = {}) => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); let t = 0;
      const draw = () => {
        g.fillStyle = '#9aa5ad'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#f2f2ee'; g.fillRect(180, 120, 900, 400); g.fillStyle = '#222'; g.fillRect(260, 520, 130, 90); g.fillRect(860, 520, 130, 90);
        g.fillStyle = '#123a7a'; g.font = '700 74px sans-serif'; if (name) g.fillText(name, 250, 260);
        g.drawImage(plate, 450, 380, 400, 400 * plate.height / plate.width);
        if (stamp) { const s = new Date(Date.UTC(2026, 11, 20, 10, 15, 0) + Math.round(t) * 1000).toISOString(); g.fillStyle = '#000'; g.fillRect(0, 640, 620, 80); g.fillStyle = '#ffe000'; g.font = '700 44px monospace'; g.fillText(`${s.slice(0, 10)} ${s.slice(11, 19)}`, 24, 695); }
      };
      draw(); c.duration = secs; c.videoWidth = 1280; c.videoHeight = 720;
      Object.defineProperty(c, 'currentTime', { get: () => t, set: x => { t = x; draw(); setTimeout(() => c.dispatchEvent(new Event('seeked')), 5); } });
      return c;
    };
    window.loadVideo = async f => { if (f.refuse) throw new Error('This phone cannot open that video here.'); return window.__video(f.video); };
    window.__start = (o = {}) => { const f = new File([new Uint8Array(64)], 'v.mp4', { type: 'video/mp4', lastModified: o.lastModified ?? Date.UTC(2026, 11, 20, 15, 18, 10) }); f.video = o.video; f.refuse = o.refuse; return startIdling(f); };
    // the reader's answer, scripted, for the steps that are not about reading; realRead is the app's own
    window.__realRead = ocr.read;
    window.__scripted = (over = {}, ms = 20) => { ocr.read = (b) => { b.close?.(); const ans = { plate: 'TST4567', state: 'NY', score: 5, lines: [], rows: [], ...over }; return new Promise(r => setTimeout(() => r(ans), ms)); }; };
  });
  const line = () => page.textContent('#idle-line'), rows = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#view-idling .fields .fr')].map(x => [x.querySelector('.k').textContent, [x.querySelector('.v').textContent, !!x.querySelector('[data-copy]')]])));
  const ready = () => page.waitForFunction(() => idle && !idle.busy && document.querySelector('#idle-line'), null, { timeout: 240000 });
  const tap = (k, v) => page.tap(`#ans-${k}-${v}`);

  await step('the app reads the drawn video with its own reader and answers none of DEP\'s questions', async () => {
    await page.waitForFunction(() => ocr.full, null, { timeout: 180000 });
    await page.evaluate(() => { window.__start(); }); await ready();
    const f = await page.evaluate(() => ({ plate: idle.plate, state: idle.plateState, company: idle.company, from: idle.dateFrom, to: idle.dateTo, stamp: idle.stamp, frames: idle.frames.length }));
    assert.equal(f.plate, 'TST4567'); assert.match(f.company, /TEST ?HAULING/); assert.equal(f.frames, 8); assert.match(f.from, /^2026-12-20T10:15:00/); assert.match(f.to, /^2026-12-20T10:18:(09|10)/); assert.ok(f.stamp);
    const r = await rows();
    for (const k of ['Bus or van for 15 passengers or less, driver included?', 'Bus or van loading or unloading passengers?', 'Truck or van in a "process" activity?', 'Private vehicle?', 'Vehicle type', 'In front of school']) assert.deepEqual(r[k], ['You answer this, above', false], k);
    assert.equal(await page.locator('#view-idling [data-answer][aria-pressed="true"], #view-idling input[type=checkbox]:checked').count(), 0, 'nothing is pressed or ticked');
    assert.match(await line(), /^Start with your answers\. You swear to them on DEP's form, so the app answers none for you\.$/);
    await shot('2-read-nothing-answered', true);
  });
  await step('390 px, one thumb: a truck takes four taps and two ticks, every answer is at least 44 px high and in reach on both sides', async () => {
    const t0 = Date.now(); await tap('vehicleType', 'TRUCK');
    assert.match(await line(), /^3 questions left to answer/); await shot('3-truck');
    await tap('process', 'no'); await tap('private', 'no'); await tap('beside', 'no');
    assert.match(await line(), /^\d things DEP would likely reject this for\.$/);
    const box = await page.evaluate(() => [...document.querySelectorAll('#view-idling .seg')].map(s => { const b = [...s.children].map(x => x.getBoundingClientRect()); return [Math.min(...b.map(x => x.height)), b[0].left, b.at(-1).right]; }));
    for (const [h, l, r] of box) { assert.ok(h >= 44, `${h} px high`); assert.ok(l <= 40 && r >= 350, `from ${l} to ${r} px of 390`); }
    const ticks = await page.evaluate(() => [...document.querySelectorAll('#view-idling .ask label.cb')].map(x => x.getBoundingClientRect().height)); assert.ok(ticks.every(h => h >= 40), `ticks ${ticks} px high`);
    await page.tap('label[for="i-unbroken"]'); await page.tap('label[for="i-exhaust"]'); console.log(`  (six taps by the test in ${Date.now() - t0} ms)`);
    await page.waitForFunction(() => document.querySelector('#i-exhaust').checked && /No location|address/.test(document.querySelector('#view-idling .checks').textContent));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'nothing scrolls sideways');
    const r = await rows(); assert.equal(r['Truck or van in a "process" activity?'][0], 'No'); assert.match(r['Private vehicle?'][0], /^No$/); assert.match(r['Bus or van loading or unloading passengers?'][0], /Not asked here: you said it is a truck/);
    await shot('4-answered', true);
  });
  await step('a tap on an answer counts when a field was being typed in, and the address typed makes it complete', async () => {
    await page.fill('#i-houseNumber', '10'); await page.fill('#i-street', 'CROSBY ST'); await page.selectOption('#i-borough', 'MANHATTAN'); await page.selectOption('#i-where', 'front');
    await page.fill('#i-coCity', 'TESTVILLE'); await page.tap('#ans-beside-park');
    await page.waitForFunction(() => idle.beside === 'park' && document.querySelector('#ans-beside-park')?.getAttribute('aria-pressed') === 'true');
    assert.equal(await page.inputValue('#i-coCity'), 'TESTVILLE');
    let r = await rows(); assert.equal(r['In front of school'][0], 'No'); assert.match(await page.inputValue('#i-description'), /It stood next to a park\.$/);
    await page.tap('label[for="i-signShown"]'); await page.waitForFunction(() => /shown in the video with its sign/.test(document.querySelector('#i-description').value));
    assert.match(await line(), /^Meets DEP's requirements as far as the app can tell/); await shot('5-complete', true);
    await tap('beside', 'no'); assert.equal(await page.locator('#i-signShown').count(), 0); assert.doesNotMatch(await page.inputValue('#i-description'), /sign/);
  });
  await step('a Yes that ends DEP\'s form is said at the top; another tap takes it back', async () => {
    await tap('process', 'yes'); assert.match(await line(), /^DEP does not take this complaint\. Its form ends at your Yes/); await page.evaluate(() => scrollTo(0, 0)); await shot('6-stopped');
    await tap('process', 'no'); assert.match(await line(), /^Meets DEP's requirements/);
    await tap('vehicleType', 'BUS'); assert.match(await line(), /^2 questions left to answer/); await shot('7-bus');
    assert.equal(await page.evaluate(() => idle.process), 'no'); assert.match((await rows())['Truck or van in a "process" activity?'][0], /Not asked here: you said it is a bus/);
  });
  await step('while the video is read: answers can be given, and a slow read leaves what the rider types alone', async () => {
    await page.evaluate(() => { window.__scripted({}, 250); window.__start(); });
    await page.waitForSelector('#idle-busy'); assert.equal(await page.locator('#view-idling .checks').count(), 0, 'no list of faults before the video is read');
    await tap('vehicleType', 'TRUCK'); await shot('8-reading');
    await page.fill('#i-plate', 'tst 8899'); await page.type('#i-company', 'TEST', { delay: 120 });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'i-company', 'the field keeps the keyboard'); assert.ok(await page.evaluate(() => !!idle.busy), 'still reading, or this step tests nothing');
    await ready(); const f = await page.evaluate(() => [idle.plate, idle.company, idle.vehicleType]); assert.deepEqual(f, ['TST8899', 'TEST', 'TRUCK']);
  });
  await step('Start over while a video is read: nothing of it reaches the next report', async () => {
    await page.evaluate(() => { window.__scripted({ plate: 'TST1111' }, 120); window.__start(); }); await page.waitForFunction(() => idle.frames.length >= 2);
    await page.tap('[data-act="idle-discard"]'); await page.evaluate(() => { window.__scripted({ plate: 'TST2222' }, 60); window.__start({ video: { secs: 100 } }); }); await ready(); await page.waitForTimeout(900);
    const f = await page.evaluate(() => [idle.plate, idle.frames.length, idle.duration]); assert.deepEqual(f, ['TST2222', 8, 100]); assert.deepEqual(errors, []);
  });
  await step('no plate state read, no stamp: neither is made up; a video the phone cannot open is said', async () => {
    await page.evaluate(() => { window.__scripted({ state: '' }); window.__start({ video: { stamp: false } }); }); await ready();
    assert.equal(await page.inputValue('#i-plateState'), ''); const t = await page.textContent('#view-idling .checks'); assert.match(t, /the state was not read/); assert.match(t, /come from the file: check them/);
    await page.evaluate(() => window.__start({ refuse: true })); await page.waitForSelector('#view-idling .notice.bad'); assert.match(await page.textContent('#view-idling .notice.bad'), /This phone cannot open that video here/); assert.equal(await page.locator('#idle-busy').count(), 0);
  });
  await step('the video holds its place: it is offered under "Where did it stand?", nothing of it is filled in, and one tap makes it the answer', async () => {
    await page.evaluate(() => { window.__realMeta = readMp4Meta; readMp4Meta = async () => ({ lat: 40.72395, lon: -73.99745, created: new Date(Date.UTC(2026, 11, 20, 15, 15, 0)) }); window.__scripted(); window.__start(); }); await ready();
    for (const k of ['where', 'houseNumber', 'street', 'borough']) assert.equal(await page.inputValue(`#i-${k}`), '', `${k} is filled in for the rider`);
    let r = await rows(); for (const k of ['Location type', 'House number', 'Street name', 'Borough']) assert.equal(r[k][1], false, `${k}: something to copy before the rider said it`);
    await tap('vehicleType', 'TRUCK'); await tap('process', 'no'); await tap('private', 'no'); await tap('beside', 'no'); await page.fill('#i-company', 'TEST HAULING CO'); await page.tap('label[for="i-unbroken"]'); await page.tap('label[for="i-exhaust"]');
    await page.waitForFunction(() => document.querySelector('#i-exhaust').checked); await page.waitForTimeout(100); await page.evaluate(() => { idle.stamp = '2026-12-20 10:15:00'; renderIdling(); }); assert.match(await line(), /^1 thing DEP would likely reject this for\.$/); assert.match(await page.textContent('#view-idling .checks'), /No location yet\. Tap below where it stood, or type the address\./);
    const o = await page.$$eval('[data-offer]', l => l.map(b => [b.textContent, b.getBoundingClientRect().height])); assert.match(o[0][0], /^In front of \d+ Prince St, Manhattan, between /); assert.match(o[1][0], /^On Prince St, Manhattan, between /); assert.ok(o.every(x => x[1] >= 44)); await shot('9-offered', true);
    await page.tap('#offer-0'); assert.equal(await page.inputValue('#i-where'), 'front'); assert.match(await page.inputValue('#i-houseNumber'), /^\d+$/); assert.equal(await page.inputValue('#i-borough'), 'MANHATTAN'); assert.equal(await page.locator('[data-offer]').count(), 0); assert.match(await line(), /^Meets DEP's requirements/);
    // each part taken away again: no longer "Meets DEP's requirements"
    await page.selectOption('#i-borough', ''); await page.waitForFunction(() => /1 thing/.test(document.querySelector('#idle-line').textContent)); await page.selectOption('#i-borough', 'MANHATTAN');
    await page.fill('#i-houseNumber', ''); await page.focus('#i-street'); await page.waitForFunction(() => /1 thing/.test(document.querySelector('#idle-line').textContent)); await page.fill('#i-houseNumber', '76');
    await page.selectOption('#i-where', ''); await page.waitForFunction(() => /1 thing/.test(document.querySelector('#idle-line').textContent)); await page.selectOption('#i-where', 'between'); await page.waitForFunction(() => /^Meets/.test(document.querySelector('#idle-line').textContent)); assert.ok(await page.inputValue('#i-crossFrom'));
    await page.fill('#i-dateTo', '2027-12-20T10:18:10'); await page.focus('#i-street'); await page.waitForFunction(() => /1 thing/.test(document.querySelector('#idle-line').textContent)); assert.match(await page.textContent('#view-idling .checks'), /"Idling to" is in the future/);
    await page.evaluate(() => { readMp4Meta = window.__realMeta; });
  });
  await step('where the phone is now, for a video without a place, is offered as such and not filled in', async () => {
    await page.evaluate(async () => { here.place = await reverseGeocode(40.72395, -73.99745); here.lat = 40.72395; here.lon = -73.99745; window.__scripted(); window.__start({ lastModified: Date.now() }); }); await ready();
    assert.equal(await page.inputValue('#i-where'), ''); assert.equal(await page.inputValue('#i-houseNumber'), ''); assert.match(await page.textContent('#view-idling [aria-labelledby="ask-place"]'), /Your phone is near here now; the video holds no location\./); await page.evaluate(() => { here.place = here.lat = here.lon = null; });
  });
  await step('180 and 195 px (a phone at 200%): every answer, tick, offer and field is on the screen, whole', async () => {
    await page.evaluate(() => { readMp4Meta = async () => ({ lat: 40.72395, lon: -73.99745 }); window.__scripted(); window.__start(); }); await ready();
    for (const type of ['TRUCK', 'BUS']) for (const width of [180, 195]) {
      await page.setViewportSize({ width, height: 370 }); await tap('vehicleType', type); await tap('beside', 'park');
      const off = await page.evaluate(() => [...document.querySelectorAll('#view-idling button, #view-idling input, #view-idling select, #view-idling textarea, #view-idling label')].filter(e => e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(); return [e.id || e.textContent.trim().slice(0, 20), Math.round(b.left), Math.round(b.right), e.scrollWidth - e.clientWidth]; }).filter(x => x[1] < 0 || x[2] > innerWidth || (x[3] > 1 && !/^i-/.test(x[0]))));
      assert.deepEqual(off, [], `${width} px, ${type}`);
      // and inside the box it stands in: DEP's field list cuts what is wider than itself, Copy buttons too
      const cut = await page.evaluate(() => [...document.querySelectorAll('#view-idling .fields .k, #view-idling .fields .v, #view-idling .fields button, #view-idling .checks li, #view-idling .offers button')].filter(e => e.getClientRects().length).map(e => [e.textContent.trim().slice(0, 24), Math.round(e.getBoundingClientRect().right), Math.round(e.closest('.fields, .checks, .offers').getBoundingClientRect().right)]).filter(x => x[1] > x[2]));
      assert.deepEqual(cut, [], `cut off at ${width} px, ${type}`); assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= width);
      await shot(`10-narrow-${width}-${type}`, true);
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => { readMp4Meta = window.__realMeta; });
  });
  await step('Save to My reports keeps the answers as given, also after a reload', async () => {
    await page.evaluate(() => { window.__scripted(); window.__start(); }); await ready(); await tap('vehicleType', 'TRUCK'); await tap('private', 'no');
    await page.tap('[data-act="idle-save"]'); await page.waitForFunction(() => location.hash === '#log'); await page.reload(); await page.waitForFunction(() => typeof store !== 'undefined' && store.backend);
    const r = await page.evaluate(() => store.all().filter(x => x.kind === 'idling').map(x => [x.plate, x.vehicleType, x.private, x.process, x.beside])); assert.deepEqual(r, [['TST4567', 'TRUCK', 'no', '', '']]);
  });
  await step('no errors on the page', async () => assert.deepEqual(errors, []));
} finally { await browser.close(); server.close(); }
for (const [s, n, ms, m] of results) console.log(`${s === 'ok' ? 'ok  ' : 'FAIL'} ${n} (${ms} ms)${m ? '\n     ' + m : ''}`);
const bad = results.filter(r => r[0] !== 'ok').length; console.log(`${results.length - bad} of ${results.length} steps passed`); process.exit(bad ? 1 : 0);
