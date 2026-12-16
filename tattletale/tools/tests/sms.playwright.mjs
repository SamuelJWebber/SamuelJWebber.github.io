// Browser test for the 311 number arriving by text: node tools/tests/sms.playwright.mjs (from tattletale/).
// Headless Chromium, the app served from this process, every non-localhost request aborted (nothing reaches 311 or
// NYC Open Data). Synthetic only: invented TST plates and invented 311 replies.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const S = require('../../lib/sms311.js');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const results = [];
const step = async (name, fn) => { const t = Date.now(); try { await fn(); results.push(['ok', name, Date.now() - t]); } catch (e) { results.push(['FAIL', name, Date.now() - t, e.message]); } };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.txt': 'text/plain', '.onnx': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port, BASE = `http://localhost:${PORT}/`;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
  const page = await ctx.newPage();
  const pageErrors = []; page.on('pageerror', e => pageErrors.push(e.message));
  await page.goto(BASE + 'index.html#log');
  await page.waitForFunction(() => typeof store !== 'undefined' && store.backend);
  const now = Date.now();
  // two texts to 311 a minute apart, both waiting for a number, plus one filed on the website
  const seed = () => page.evaluate(async t => {
    for (const r of store.all()) await store.remove(r.id);
    const base = { kind: 'parking', violation: 'bike_lane', observedAt: '2026-12-16T10:00:00', plateState: 'NY', borough: 'MANHATTAN', where: 'front', channel: 'sms', status: 'opened', ref: '', outcome: 'Waiting', thumb: '', notes: '', photoKept: false };
    await store.save({ ...base, id: 'sA', plate: 'TST1111', houseNumber: '520', street: 'BROADWAY', createdAt: new Date(t - 20 * 60e3).toISOString(), sentAt: new Date(t - 20 * 60e3).toISOString() });
    await store.save({ ...base, id: 'sB', plate: 'TST2222', houseNumber: '88', street: 'GRAND ST', createdAt: new Date(t - 19 * 60e3).toISOString(), sentAt: new Date(t - 19 * 60e3).toISOString() });
    await store.save({ ...base, id: 'sW', plate: 'TST3333', houseNumber: '1', street: 'BOND ST', channel: 'web', createdAt: new Date(t - 60e3).toISOString(), sentAt: new Date(t - 60e3).toISOString() });
  }, now);
  const rows = () => page.evaluate(() => Object.fromEntries(store.all().map(r => [r.id, { ref: r.ref, status: r.status, refFrom: r.refFrom || '' }])));
  const settle = () => page.waitForTimeout(250);
  const link = msgs => BASE + 'index.html' + S.encode({ v: 1, m: msgs });

  await step('helper link: "Check the link" says connected and files nothing', async () => {
    await seed();
    await page.goto(BASE + 'index.html' + S.encode({ v: 1, test: true }));
    await page.waitForFunction(() => /311 Reader is connected/.test(document.querySelector('#toast').textContent));
    const r = await rows();
    assert.equal(r.sA.ref, ''); assert.equal(r.sB.ref, '');
    assert.equal(await page.evaluate(() => location.hash), '#log', 'the #sms= fragment is replaced, so a reload does not file it again');
  });

  await step('helper link, app already open: the reply naming a plate files on that report, the other stays waiting', async () => {
    await page.evaluate(h => { location.hash = h; }, S.encode({ v: 1, m: [{ at: now - 5 * 60e3, from: '311692', text: 'Complaint for plate TST2222: your Service Request number is 311-22222222.' }] }));
    await page.waitForSelector('#sms-notice');
    const r = await rows();
    assert.deepEqual(r.sB, { ref: '311-22222222', status: 'texted', refFrom: 'text' });
    assert.equal(r.sA.ref, '');
    assert.match(await page.textContent('#sms-notice'), /311-22222222 filed on TST2222/);
    assert.equal(await page.evaluate(() => location.hash), '#log');
    assert.ok(await page.$('#e-ref'), 'the filed report is open, with its number in the field');
    assert.equal(await page.inputValue('#e-ref'), '311-22222222');
  });

  await step('the same link opened twice files nothing new', async () => {
    const before = await rows();
    await settle(); await page.goto(link([{ at: now - 5 * 60e3, from: '311692', text: 'Complaint for plate TST2222: your Service Request number is 311-22222222.' }]));
    await page.waitForFunction(() => store.backend && location.hash === '#log');
    await page.waitForFunction(() => /No new 311 number/.test(document.querySelector('#toast').textContent));
    assert.deepEqual(await rows(), before);
  });

  await step('two waiting, nothing in the reply to tell them apart: the oldest gets it, "Move it" moves it back', async () => {
    await seed();
    await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-11111111.' }]));
    await page.waitForSelector('#sms-notice [data-smsmove]');
    let r = await rows();
    assert.equal(r.sA.ref, '311-11111111'); assert.equal(r.sB.ref, '');
    await page.click('#sms-notice [data-smsmove]');
    r = await rows();
    assert.deepEqual(r.sA, { ref: '', status: 'opened', refFrom: '' }, 'the first report goes back to waiting, as it was');
    assert.deepEqual(r.sB, { ref: '311-11111111', status: 'texted', refFrom: 'text' });
  });

  await step('a number with nothing waiting asks which report it is', async () => {
    await page.evaluate(() => { for (const id of ['sA', 'sB']) { const r = store.get(id); r.ref = '311-0000000' + id.slice(-1).charCodeAt(0) % 10; r.status = 'texted'; store.save(r); } });
    await settle(); await page.goto(link([{ at: now, from: '311692', text: 'Your Service Request number is 311-33333333.' }]));
    await page.waitForSelector('[data-smsput]');
    const opts = await page.$$eval('[data-smsput]', bs => bs.map(b => b.dataset.smsput));
    assert.deepEqual(opts, ['sW'], 'only reports without a number are offered');
    await page.click('[data-smsput="sW"]');
    const r = await rows();
    assert.equal(r.sW.ref, '311-33333333'); assert.equal(r.sW.status, 'web');
  });

  await step('a "closed" text for a filed number is kept with its time and shown', async () => {
    await settle(); await page.goto(link([{ at: now + 30 * 60e3, from: '311692', text: 'NYC311: Service Request 311-33333333 has been closed.' }]));
    await page.waitForSelector('#sms-notice');
    assert.match(await page.textContent('#sms-notice'), /311-33333333 is closed/);
    const u = await page.evaluate(() => store.get('sW').smsUpdates);
    assert.equal(u.length, 1); assert.equal(u[0].closed, true);
    if (!(await page.$('#e-ref'))) await page.click('[data-open="sW"]');
    assert.match(await page.textContent('#view-log'), /311 texted that it was closed/);
  });

  await step('pasting the whole reply into a 311-number field keeps only the number', async () => {
    if (!(await page.$('#e-ref'))) await page.click('[data-open="sW"]');
    await page.fill('#e-ref', 'Thank you. Your Service Request number is 311-44444444. Reply STOP to end.');
    await page.dispatchEvent('#e-ref', 'input');
    assert.equal(await page.inputValue('#e-ref'), '311-44444444');
    await page.fill('#e-ref', '12345678'); await page.dispatchEvent('#e-ref', 'input');
    assert.equal(await page.inputValue('#e-ref'), '12345678', 'a bare number typed by hand is left alone');
  });

  await step('share sheet: 311\'s reply shared as text reaches the service worker and is filed', async () => {
    await seed();
    await settle(); await page.goto(BASE + 'index.html#log');
    await page.evaluate(() => navigator.serviceWorker.ready);
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller); }
    // what Android's share sheet does: a form POST to the manifest's share_target action
    await page.evaluate(() => {
      const f = document.createElement('form'); f.method = 'POST'; f.action = 'share-target'; f.enctype = 'multipart/form-data';
      const t = document.createElement('input'); t.name = 'text'; t.value = 'NYC311: Illegal parking at 520 Broadway. Your Service Request number is 311-55555555.'; f.append(t);
      document.body.append(f); f.submit();
    });
    await page.waitForSelector('#sms-notice');
    const r = await rows();
    assert.equal(r.sA.ref, '311-55555555', 'the address in the reply picks 520 Broadway'); assert.equal(r.sB.ref, '');
  });

  await step('a shared text with no number says so and changes nothing', async () => {
    const before = await rows();
    await page.evaluate(() => {
      const f = document.createElement('form'); f.method = 'POST'; f.action = 'share-target'; f.enctype = 'multipart/form-data';
      const t = document.createElement('input'); t.name = 'text'; t.value = 'Thank you for texting NYC311. A representative will reply shortly.'; f.append(t);
      document.body.append(f); f.submit();
    });
    await page.waitForFunction(() => /No 311 number in that text/.test(document.querySelector('#toast').textContent));
    assert.deepEqual(await rows(), before);
  });

  await step('the sent bar says how the number can arrive', async () => {
    const txt = await page.evaluate(() => { showSentBar(store.get('sB')); return document.querySelector('#sent-bar').textContent; });
    assert.match(txt, /TattleTale 311 Reader files it for you/);
  });

  await step('no uncaught page errors', async () => { assert.deepEqual(pageErrors, []); });
} finally {
  await browser.close(); server.close();
}
for (const [s, n, ms, err] of results) console.log(`${s === 'ok' ? 'ok  ' : 'FAIL'} ${n} (${ms} ms)${err ? '\n     ' + err : ''}`);
const failed = results.filter(r => r[0] !== 'ok').length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
