// Does each report keep to its own car? node tools/tests/mixups.playwright.mjs [--app <folder>] [--only words]
// (from the repository's root). Headless Chromium as an Android phone. The app does slow things for a report: it reads the
// photo, looks for street signs, asks the GPS, asks the AI. Here each of them is held by the test and let go by hand, after
// the rider has gone on to the next car, so nothing depends on how fast this machine is. Then: nothing of the first car
// may reach the second, no text may open while the screen says "Reading the plate", and what the rider typed is still
// there after Skip, Back to the list and a reload.
// Made-up data only (TST plates, drawn photos). Every request that leaves the machine is aborted, and window.__curbTest
// takes the text in place of Messages: nothing reaches 311.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { exifJpeg } from './jpeg.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const APP = path.resolve(flag('app', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'))), ONLY = flag('only', '');
const LONG = 90000; // how long a step waits for something that must happen: far longer than a slow machine needs
const PRINCE = { lat: 40.72395, lon: -73.99745 }, SPRING = { lat: 40.72260, lon: -73.99820 }; // 76 Prince St; Crosby St & Spring St
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
// a stand-in reader: the page's own ocr.read is scripted below, so the worker only has to say that it is there
const READER = `onmessage = e => { if (e.data.type === 'init') postMessage({ type: 'ready', part: 2, textReader: true }); };`;

const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + name);
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

const HOOKS = () => {
  window.__curbTest = {}; window.open = () => null;
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href]'); if (a && !a.href.startsWith(location.origin)) e.preventDefault(); }, true);
  // hold(name): every call of that function of the app waits until the test lets it go with its answer
  window.__held = {};
  window.__hold = (name, on = window) => {
    const real = on[name], list = window.__held[name] = [];
    on[name] = (...a) => new Promise((ok, no) => list.push({ a, ok, no, real: () => real.apply(on, a).then(ok, no) }));
    window.__letGo = window.__letGo || {}; window.__letGo[name] = () => { on[name] = real; list.forEach(h => h.real()); };
  };
  window.__reads = [];
  window.__scriptReader = () => {
    const held = (o, ok, no) => window.__reads.push({ o, no, say: (a = {}) => ok({ plate: '', state: 'NY', score: a.plate ? 5 : 0, sure: true, lines: [], rows: [], cands: [], box: null, ...a }) });
    for (const p of ocr.pend.values()) { clearTimeout(p.timer); held({}, p.ok, p.no); } ocr.pend.clear(); // asked for before this ran (a report taken up at the start)
    ocr.read = (b, o = {}) => { b.close?.(); (o.frames || []).forEach(f => f.close?.()); return new Promise((ok, no) => held(o, ok, no)); };
  };
};
async function open(o = {}) {
  const ctx = o.ctx || await browser.newContext({ ...devices['Pixel 7'], permissions: o.camera ? ['camera'] : [], serviceWorkers: 'block' });
  if (!o.ctx) {
    await ctx.route(u => !/^http:\/\/localhost/.test(u.href), r => r.abort());
    await ctx.route(/\/ocr-worker\.js$/, r => r.fulfill({ contentType: 'text/javascript', body: READER }));
    await ctx.addInitScript(HOOKS);
  }
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(LONG);
  await page.goto(`http://localhost:${server.address().port}/index.html${o.hash || ''}`);
  await ready(page); return page;
}
const ready = async page => { await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && ocr.ready); await page.evaluate(() => window.__scriptReader()); };
const errors = [], results = [];
const step = async (name, fn) => {
  if (ONLY && !name.includes(ONLY)) return; const t = Date.now(); let err = ''; errors.length = 0;
  try { await fn(); assert.deepEqual(errors, [], 'errors on the page'); } catch (e) { err = e.message.split('\n').slice(0, 12).join('\n     '); }
  results.push(!err); console.log(`${err ? 'FAIL' : 'ok  '} ${name} (${Date.now() - t} ms)${err ? '\n     ' + err : ''}`);
  for (const c of browser.contexts()) await c.close();
};
// what is already on its way in the page has been done: a few turns of its loop, and one frame drawn
const settle = page => page.evaluate(async () => { for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 20)); await new Promise(r => requestAnimationFrame(() => r())); } });
// a drawn photo, one colour a car, with the time and the place a phone's camera writes into the file
let plain = null;
async function photo(page, { place = PRINCE, color = '#345', minsAgo = 30 } = {}) {
  plain = Buffer.from(await page.evaluate(async color => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 1200, 900); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)); return [...new Uint8Array(await b.arrayBuffer())]; }, color));
  const when = new Date(Date.now() - minsAgo * 60e3).toLocaleString('sv-SE', { timeZone: 'America/New_York' }).replace(' ', 'T');
  return exifJpeg({ when, ...(place ? { ...place, acc: 6 } : {}) }, plain).toString('base64');
}
// choose a photo, as the picker hands it over; the page is not waited for
const choose = async (page, o) => { const b = await photo(page, o); await page.evaluate(b => { const f = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'IMG.jpg', { type: 'image/jpeg', lastModified: Date.now() }); fromGallery(f); }, b); };
const reading = (page, n) => page.waitForFunction(n => window.__reads.length >= n && draft && draft._reading && currentView === 'result', n);
const say = (page, i, a) => page.evaluate(([i, a]) => window.__reads[i].say(a), [i, a]);
const look = page => page.evaluate(() => ({ hash: location.hash, id: draft?.id, plate: draft?.plate, unsure: !!draft?.plateUnsure, reading: !!draft?._reading, street: draft?.street, message: draft?.message, why: document.querySelector('#why')?.textContent || '', says: document.querySelector('#view-result').textContent, checks: [...document.querySelectorAll('#view-result .checks li')].map(x => x.textContent.trim()), box: !!document.querySelector('#view-result .pbox'), sms: window.__curbTest.smsLog || (window.__curbTest.sms ? [window.__curbTest.sms] : []) }));
const startOver = async page => { await page.click('[data-act="discard"]'); await page.waitForFunction(() => currentView === 'report'); };
const report = o => ({ kind: 'parking', violation: 'bike_lane', createdAt: new Date(Date.now() - 36e5).toISOString(), sentAt: new Date(Date.now() - 36e5).toISOString(), observedAt: '2026-12-01T07:00:00', plate: 'TST4444', plateState: 'NY', houseNumber: '76', street: 'PRINCE ST', borough: 'MANHATTAN', where: 'front', status: 'texted', channel: 'sms', ref: '', lat: PRINCE.lat, lon: PRINCE.lon, outcome: 'Waiting', message: 'TST text', ...o });
const put = (page, ...rs) => page.evaluate(async rs => { for (const r of rs) await store.save(r); }, rs);
const queuedCar = (id, plate, o = {}) => report({ id, plate, status: 'queued', channel: '', sentAt: '', message: '', fromPhoto: true, timeSource: 'photo', locSource: 'photo', acc: 6, locMatchM: 5, ...o });

try {
  // ---------- one car's answers on the next car's report ----------
  await step('photo A, Start over while it is read, photo B: A\'s plate does not land on B, before or after B is read', async () => {
    const page = await open(); await choose(page, { color: '#a33' }); await reading(page, 1); await startOver(page);
    await choose(page, { color: '#33a', place: SPRING }); await reading(page, 2);
    await say(page, 0, { plate: 'TST1111', box: { x1: 10, y1: 10, x2: 90, y2: 40 } }); await settle(page);
    let s = await look(page); assert.equal(s.plate, '', 'the plate of A is on the report of B'); assert.ok(!s.checks.some(c => /^✓Plate/.test(c)), s.checks[0]); assert.doesNotMatch(s.message, /TST1111/); assert.ok(!s.box, 'the box of A is drawn on the photo of B');
    assert.ok(s.reading, 'B is still being read'); assert.match(s.says, /Reading the plate/);
    await say(page, 1, { plate: 'TST2222' }); await page.waitForFunction(() => !draft._reading); s = await look(page);
    assert.equal(s.plate, 'TST2222'); assert.match(s.message, /plate TST2222 \(NY\)/); assert.match(s.message, /Crosby St & Spring St/); assert.ok(s.checks.some(c => /^✓Plate TST2222/.test(c)), s.checks[0]);
  });
  await step('the same when B is read first: A\'s late answer changes nothing', async () => {
    const page = await open(); await choose(page); await reading(page, 1); await startOver(page); await choose(page, { place: SPRING }); await reading(page, 2);
    await say(page, 1, { plate: 'TST2222' }); await page.waitForFunction(() => !draft._reading); await say(page, 0, { plate: 'TST1111' }); await settle(page);
    const s = await look(page); assert.equal(s.plate, 'TST2222'); assert.match(s.message, /TST2222/); assert.doesNotMatch(s.message, /TST1111/);
  });
  await step('what is wrong tapped for B while A is still being read: no text opens until B itself is read, and then only with B\'s plate', async () => {
    const page = await open(); await choose(page); await reading(page, 1); await startOver(page); await choose(page, { place: SPRING }); await reading(page, 2);
    await page.click('[data-pick="hydrant"]'); await say(page, 0, { plate: 'TST1111' }); await settle(page);
    let s = await look(page); assert.deepEqual(s.sms, [], 'a text opened while B was being read'); assert.ok(s.reading);
    await say(page, 1, { plate: 'TST2222' }); await settle(page); s = await look(page); if (!s.sms.length) { await page.click('#sms-link'); s = await look(page); }
    assert.equal(s.sms.length, 1); assert.match(s.sms[0], /Blocked Hydrant/); assert.match(s.sms[0], /TST2222/);
  });
  await step('while the screen says "Reading the plate" nothing opens the text or the website; a plate typed, or "Don\'t wait", does', async () => {
    const page = await open(); await choose(page); await reading(page, 1); await page.click('#sms-link'); await page.click('[data-act="web"]'); await settle(page);
    let s = await look(page); assert.deepEqual(s.sms, [], 'the text opened while the plate was being read'); assert.equal(await page.locator('#open-311').count(), 0); assert.equal(s.hash, '#result'); assert.match(s.says, /Reading the plate/);
    await page.fill('#r-plate', 'tst 9876'); s = await look(page); assert.doesNotMatch(s.says, /Reading the plate/, 'the plate is the rider\'s now');
    await page.click('#sms-link'); await page.waitForSelector('#sent-bar'); await say(page, 0, { plate: 'TST1111' }); await settle(page);
    s = await look(page); assert.equal(s.sms.length, 1); assert.match(s.sms[0], /TST9876/); assert.deepEqual(await page.evaluate(() => store.all().map(r => [r.plate, r.status])), [['TST9876', 'opened']]);
    await choose(page, { place: SPRING }); await reading(page, 2); await page.click('[data-act="noread"]'); s = await look(page); assert.match(s.says, /Plate not readable\. Type it, or send without it\./); assert.doesNotMatch(s.says, /Reading the plate/);
    await say(page, 1, { plate: 'TST3333' }); await settle(page); assert.equal((await look(page)).plate, '', 'told not to wait, the reader stays out of it');
    await page.click('#sms-link'); await page.waitForSelector('#sent-bar'); s = await look(page); assert.equal(s.sms.length, 2); assert.match(s.sms[1], /plate not readable/);
  });
  await step('street signs: the corner read in photo A does not become the address of B, whichever look-up is slow', async () => {
    for (const slow of ['placeFromSigns', 'reverseGeocode']) {
      const page = await open(); await page.evaluate(([slow, p]) => { if (slow === 'reverseGeocode') window.placeFromSigns = async () => ({ ...p, names: ['PRINCE ST', 'CROSBY ST'] }); window.__hold(slow); }, [slow, PRINCE]);
      await choose(page, { place: null }); await reading(page, 1); await say(page, 0, { plate: 'TST1111' }); await page.waitForFunction(s => window.__held[s].length === 1, slow);
      await startOver(page); await choose(page, { place: null }); await reading(page, 2);
      await page.evaluate(([slow, p]) => { const h = window.__held[slow][0]; if (slow === 'placeFromSigns') h.ok({ ...p, names: ['PRINCE ST', 'CROSBY ST'] }); else h.real(); }, [slow, PRINCE]); await settle(page); await settle(page);
      const s = await look(page); assert.equal(s.street, '', `${slow}: the corner of A is the address of B`); assert.ok(s.reading, `${slow}: B is still being read`); await page.context().close();
    }
  });
  await step('an address typed while the street signs or the GPS are being looked up stays as typed', async () => {
    let page = await open(); await page.evaluate(p => { window.placeFromSigns = async () => ({ ...p, names: ['PRINCE ST', 'CROSBY ST'] }); window.__hold('reverseGeocode'); }, PRINCE);
    await choose(page, { place: null }); await reading(page, 1); await say(page, 0, { plate: 'TST1111' }); await page.waitForFunction(() => window.__held.reverseGeocode.length === 1);
    await page.fill('#r-houseNumber', '520'); await page.fill('#r-street', 'BROADWAY'); await page.evaluate(() => window.__held.reverseGeocode[0].real()); await settle(page); await settle(page);
    assert.deepEqual(await page.evaluate(() => [draft.houseNumber, draft.street, draft.where, draft.crossFrom]), ['520', 'BROADWAY', 'front', '']); await page.context().close();
    page = await open(); await page.evaluate(() => { window.__hold('hereNow'); window.__hold('reverseGeocode'); });
    await choose(page, { place: null, minsAgo: 1 }); await reading(page, 1); await page.waitForFunction(() => window.__held.hereNow.length === 1); await page.evaluate(p => window.__held.hereNow[0].ok({ ...p, acc: 6, ts: Date.now() }), PRINCE);
    await page.waitForFunction(() => window.__held.reverseGeocode.length === 1); await page.fill('#r-houseNumber', '520'); await page.fill('#r-street', 'BROADWAY'); await page.evaluate(() => window.__held.reverseGeocode[0].real()); await settle(page); await settle(page);
    assert.deepEqual(await page.evaluate(() => [draft.houseNumber, draft.street]), ['520', 'BROADWAY']);
  });
  await step('the GPS answers for photo A when B is on the screen: B keeps its own place, or none', async () => {
    const page = await open(); await page.evaluate(() => { window.__hold('hereNow'); }); await choose(page, { place: null, minsAgo: 1 }); await reading(page, 1); await page.waitForFunction(() => window.__held.hereNow.length === 1);
    await startOver(page); await choose(page, { place: null, minsAgo: 40 }); await reading(page, 2); await page.evaluate(p => window.__held.hereNow[0].ok({ ...p, acc: 6, ts: Date.now() }), PRINCE); await settle(page);
    assert.equal((await look(page)).street, ''); assert.ok((await look(page)).reading);
  });
  await step('two photos chosen one after the other, the first slow to open: the last one chosen stays on the screen', async () => {
    const page = await open(); await page.evaluate(() => window.__hold('photoMeta')); await choose(page, { color: '#a33' }); await choose(page, { color: '#33a', place: SPRING }); await page.waitForFunction(() => window.__held.photoMeta.length === 2);
    await page.evaluate(() => window.__held.photoMeta[1].real()); await reading(page, 1); const b = (await look(page)).id;
    await page.evaluate(() => window.__held.photoMeta[0].real()); await settle(page); await page.waitForTimeout(500); await settle(page);
    const s = await look(page); assert.equal(s.id, b, 'the first photo took the place of the second'); assert.match(s.message, /Crosby St & Spring St/);
  });
  await step('a car tapped with the camera, then another report opened before the tap is done: neither takes the other\'s place or photo', async () => {
    const page = await open({ camera: true }); await put(page, report({ id: 'tsts', status: 'logged', plate: 'TST7777', channel: '' }));
    await page.click('#btn-start'); await page.waitForFunction(() => cam.on); await page.evaluate(p => { Object.assign(here, { ...p, acc: 6, ts: Date.now(), denied: true }); window.__hold('grabStill'); }, PRINCE);
    await page.click('#vgrid [data-v="hydrant"]'); await page.waitForFunction(() => window.__held.grabStill.length === 1);
    await page.evaluate(() => { openId = 'tsts'; location.hash = 'log'; }); await page.click('[data-log="resend"]'); await page.waitForSelector('#r-plate');
    await page.evaluate(() => window.__held.grabStill[0].ok(null)); await settle(page); await page.waitForTimeout(800); await settle(page);
    const s = await look(page); assert.equal(s.id, 'tsts', 'the tapped car took the place of the report being edited'); assert.equal(s.plate, 'TST7777');
    assert.ok(await page.evaluate(() => { const img = document.querySelector('#view-result .photo img'); return !img || !img.src.startsWith('data:image/jpeg') || img.naturalWidth < 400; }), 'the camera\'s picture is shown on the report being edited');
    assert.equal(await page.evaluate(() => store.all().filter(r => r.violation === 'hydrant' && r.status === 'queued').length), 1, 'the tapped car waits in the queue');
  });
  await step('the AI answers about photo A when B is on the screen: B is not touched; a violation chosen by hand is not changed', async () => {
    const page = await open(); await page.evaluate(() => { settings.aiKey = 'tst'; settings.aiModel = 'jev'; settings.aiOn = true; window.__hold('look', AI); AI.pickPlate = async () => ({ cost: 0 }); });
    const ans = { model: 'jev', cost: 0, ms: 5, plate: 'TST1111', plateState: 'NJ', violation: { choice: 'crosswalk', p: 0.95 } };
    await choose(page); await reading(page, 1); await say(page, 0, {}); await settle(page); await startOver(page); await choose(page, { place: SPRING }); await reading(page, 2);
    await page.evaluate(a => window.__held.look[0].ok(a), ans); await settle(page); let s = await look(page); assert.equal(s.plate, ''); assert.ok(s.reading);
    await page.selectOption('#r-violation', 'hydrant'); await page.selectOption('#r-plateState', 'CT'); await say(page, 1, { plate: 'TST2222', state: 'NY' }); await page.waitForFunction(() => !draft._reading); await page.evaluate(a => window.__held.look[1].ok(a), { ...ans, plate: 'TST2222' }); await page.waitForFunction(() => !draft._ai);
    assert.deepEqual(await page.evaluate(() => [draft.violation, draft.plate, draft.plateState]), ['hydrant', 'TST2222', 'CT']);
  });
  await step('queue: a later photo of the same car arrives while its text is being opened: the report stays "opened", with the photo', async () => {
    const page = await open(); await put(page, queuedCar('tstq', 'TST5555')); await page.evaluate(() => { window.__curbTest.readPlate = () => 'TST5555'; go('queue'); });
    await photo(page); const files = [1, 2].map(i => exifJpeg({ when: `2026-12-01T07:0${i}:00`, ...PRINCE, acc: 6 }, plain).toString('base64'));
    await page.evaluate(files => { window.__hold('putPhoto', store); queueFiles(files.map((b, i) => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], `IMG${i}.jpg`, { type: 'image/jpeg', lastModified: Date.now() }))); }, files);
    await page.waitForFunction(() => window.__held.putPhoto.length === 1); await page.click('[data-q="open"][data-id="tstq"]'); await page.waitForSelector('#sms-link'); await page.click('#sms-link'); await page.waitForFunction(() => store.get('tstq').status === 'opened');
    await page.evaluate(() => { window.__letGo.putPhoto(); }); await page.waitForFunction(() => window.__curbTest.queue);
    assert.deepEqual(await page.evaluate(() => { const r = store.get('tstq'); return [r.status, !!r.sentAt, (r.rechecks || []).length]; }), ['opened', true, 1]);
  });
  await step('After 311: a 311 number that arrives while a second photo is being kept stays on the report', async () => {
    const page = await open(); await put(page, report({ id: 'tstn', status: 'opened' })); await page.evaluate(p => { Object.assign(here, { ...p, acc: 6, ts: Date.now() }); window.__hold('putPhoto', store); document.body.insertAdjacentHTML('beforeend', '<button id="tst-look" type="button" data-fu="photo" data-id="tstn" style="position:fixed;top:0;left:0;z-index:99">photo</button>'); }, PRINCE);
    await photo(page); const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#tst-look')]);
    await chooser.setFiles({ name: 'IMG.jpg', mimeType: 'image/jpeg', buffer: exifJpeg({ when: '2026-12-01T07:05:00', ...PRINCE, acc: 6 }, plain) });
    await page.waitForFunction(() => window.__reads.length === 1); await page.evaluate(() => window.__reads[0].say({ plate: 'TST4444' })); await page.waitForFunction(() => window.__held.putPhoto.length === 1);
    await page.evaluate(() => { const r = store.get('tstn'); r.ref = '311-22222222'; r.status = 'texted'; return store.save(r); }); await page.evaluate(() => window.__letGo.putPhoto()); await page.waitForFunction(() => (store.get('tstn').rechecks || []).length === 1);
    assert.deepEqual(await page.evaluate(() => { const r = store.get('tstn'); return [r.status, r.ref]; }), ['texted', '311-22222222']);
  });

  // ---------- what the rider typed is kept ----------
  await step('queue: a plate, an address and a violation corrected by hand are still there after Skip, after Back to the list and after a reload', async () => {
    let page = await open(); await put(page, queuedCar('q1', 'TST1001', { plateUnsure: true, observedAt: '2026-12-01T07:00:00' }), queuedCar('q2', 'TST2002', { observedAt: '2026-12-01T08:00:00' })); await page.evaluate(() => go('queue'));
    await page.click('[data-q="start"]'); await page.waitForSelector('#r-plate'); await page.fill('#r-plate', 'TST1007'); await page.fill('#r-houseNumber', '80'); await page.click('[data-q="skip"]'); await page.waitForFunction(() => draft && draft.id === 'q2');
    const q = id => page.evaluate(id => { const r = store.get(id); return [r.status, r.plate, !!r.plateUnsure, r.houseNumber, r.violation]; }, id);
    assert.deepEqual(await q('q1'), ['queued', 'TST1007', false, '80', 'bike_lane'], 'Skip');
    await page.fill('#r-plate', 'TST2009'); await page.selectOption('#r-violation', 'crosswalk'); await page.click('[data-q="back"]'); await page.waitForFunction(() => currentView === 'queue');
    assert.deepEqual(await q('q2'), ['queued', 'TST2009', false, '76', 'crosswalk'], 'Back to the list'); assert.match(await page.textContent('#view-queue'), /TST1007/);
    await page.click('[data-q="open"][data-id="q1"]'); await page.waitForSelector('#r-plate'); assert.equal(await page.inputValue('#r-plate'), 'TST1007'); await page.fill('#r-houseNumber', '82'); await page.reload(); await ready(page);
    assert.deepEqual(await q('q1'), ['queued', 'TST1007', false, '82', 'bike_lane'], 'reload');
  });
  await step('queue: a violation picked and then Back to the list: the pick is kept, and nothing was sent', async () => {
    const page = await open(); await put(page, queuedCar('q1', 'TST1001', { plateUnsure: true })); await page.evaluate(() => go('queue')); await page.click('[data-q="start"]'); await page.waitForSelector('#r-plate');
    await page.click('[data-pick="hydrant"]'); await settle(page); await page.click('[data-q="back"]'); await page.waitForSelector('[data-q="open"]'); assert.equal(await page.evaluate(() => store.get('q1').violation), 'hydrant');
    await page.click('[data-q="open"]'); await page.waitForSelector('#r-plate'); assert.equal(await page.getAttribute('[data-pick="hydrant"]', 'aria-pressed'), 'true'); assert.deepEqual((await look(page)).sms, []);
  });
  await step('an unsent report on the check screen is there after a reload, as typed, with its photo; it says it was not sent', async () => {
    const page = await open(); await choose(page, { color: '#a33' }); await reading(page, 1); await say(page, 0, { plate: 'TST1111', sure: false }); await page.waitForFunction(() => !draft._reading && draft.photoKept);
    await page.click('[data-pick="hydrant"]'); await page.fill('#r-plate', 'TST1117'); await page.fill('#r-vehicleDesc', 'white van'); const id = (await look(page)).id;
    await page.reload(); await ready(page); await page.waitForSelector('#r-plate'); await page.waitForFunction(() => { const i = document.querySelector('#view-result .photo img'); return i && i.complete && i.naturalWidth > 1000; });
    let s = await look(page); assert.equal(s.id, id); assert.equal(s.plate, 'TST1117'); assert.match(s.message, /white van, plate TST1117/); assert.match(s.message, /Blocked Hydrant/); assert.match(s.message, /I have a photo\./); assert.match(s.why, /^Not sent yet\./); assert.deepEqual(s.sms, []);
    assert.equal(await page.evaluate(() => store.all().length), 0, 'not counted among the reports before it is sent or saved');
    // opened again from the home screen: the Report page says it is waiting
    await page.goto(`http://localhost:${server.address().port}/index.html`); await page.goto('about:blank'); await page.goto(`http://localhost:${server.address().port}/index.html`); await ready(page); await page.waitForSelector('#wait-bar'); assert.match(await page.textContent('#wait-bar'), /not sent.*TST1117/i);
    await page.click('#wait-open'); await page.waitForSelector('#sms-link'); const size = () => page.evaluate(async id => { const b = await createImageBitmap(await store.getPhoto(id)); return [b.width, b.height]; }, id), was = await size();
    await page.click('#sms-link'); await page.waitForSelector('#sent-bar'); s = await look(page); assert.equal(s.sms.length, 1); assert.match(s.sms[0], /TST1117/);
    await page.waitForFunction(id => /TST1117/.test(store.get(id).photoCaption || ''), id).catch(() => {}); assert.deepEqual(await size(), was, 'the photo kept has one caption strip, not two');
    await page.reload(); await ready(page); await page.waitForSelector('#vgrid button'); await settle(page); assert.equal(await page.locator('#wait-bar').count(), 0); assert.equal(await page.evaluate(() => draft), null);
  });
  await step('an unsent report gives up the screen for another car: it waits in the queue as it was typed, and nothing is sent', async () => {
    const page = await open(); await choose(page, { color: '#a33' }); await reading(page, 1); await say(page, 0, { plate: 'TST1111', sure: false }); await page.waitForFunction(() => !draft._reading && draft.photoKept); await page.fill('#r-plate', 'TST1117'); const id = (await look(page)).id;
    await page.click('#nav-report'); await page.waitForSelector('#wait-bar'); await choose(page, { place: SPRING }); await reading(page, 2);
    assert.deepEqual(await page.evaluate(id => { const r = store.get(id); return [r.status, r.plate, r.photoKept]; }, id), ['queued', 'TST1117', true]); assert.notEqual((await look(page)).id, id); assert.equal(await page.textContent('#nav-queue'), 'Queue (1)'); assert.deepEqual((await look(page)).sms, []);
    await page.click('#nav-report'); await page.waitForSelector('#wait-bar'); await page.click('#wait-drop'); assert.equal(await page.locator('#wait-bar').count(), 1, 'one stray tap discards nothing'); await page.click('#wait-drop'); await page.waitForFunction(() => !document.querySelector('#wait-bar') && !draft); assert.equal(await page.evaluate(() => store.all().length), 1);
  });
  await step('a reload while the photo is being read: it is read again; Start over is final', async () => {
    const page = await open(); await choose(page); await reading(page, 1); await page.waitForFunction(() => draft.photoKept); await page.reload(); await ready(page); await reading(page, 1); await say(page, 0, { plate: 'TST1111' }); await page.waitForFunction(() => !draft._reading); assert.equal((await look(page)).plate, 'TST1111');
    await startOver(page); await settle(page); assert.equal(await page.locator('#wait-bar').count(), 0); await page.reload(); await ready(page); await settle(page); assert.equal(await page.evaluate(() => draft), null);
  });

  // ---------- what the record says was sent ----------
  await step('"Just save it" on a report already texted, with a changed plate: the texted one keeps the plate that was sent, the change is a copy that was not', async () => {
    const page = await open();
    for (const [id, status, channel] of [['s1', 'texted', 'sms'], ['s2', 'web', 'web'], ['s3', 'opened', 'sms']]) {
      await put(page, report({ id, status, channel, ref: status === 'texted' ? '311-22222222' : '', message: '311 complaint: Illegal Parking - Blocked Bike Lane\nVehicle: plate TST4444 (NY)' })); await page.evaluate(id => { openId = id; if (currentView === 'log') renderLog(); else location.hash = 'log'; }, id);
      await page.click(`[data-log="resend"][data-id="${id}"]`); await page.waitForSelector('#r-plate'); await page.fill('#r-plate', 'TST4445'); await page.click('[data-act="save"]'); await page.waitForFunction(() => currentView === 'log' && !draft);
      const all = await page.evaluate(id => store.all().filter(r => r.id === id || r.changedFrom === id).map(r => [r.status, r.plate, r.ref, r.id === id, /TST4444/.test(r.message), !!r.sentAt]).sort((a, b) => b[3] - a[3]), id);
      assert.deepEqual(all, [[status, 'TST4444', status === 'texted' ? '311-22222222' : '', true, true, true], ['logged', 'TST4445', '', false, false, false]], `${status}: a plate that was never sent is on a report that says it was`);
    }
    assert.match(await page.textContent('#view-log'), /Saved only/);
    // nothing changed: nothing is written
    await page.evaluate(() => { openId = 's1'; renderLog(); }); await page.click('[data-log="resend"][data-id="s1"]'); await page.waitForSelector('#r-plate'); const n = await page.evaluate(() => store.all().length); await page.click('[data-act="save"]'); await page.waitForFunction(() => currentView === 'log' && !draft); assert.equal(await page.evaluate(() => store.all().length), n);
  });
} finally { await browser.close(); server.close(); }
console.log(`${results.filter(Boolean).length} of ${results.length} steps passed`); process.exitCode = results.every(Boolean) ? 0 : 1;
