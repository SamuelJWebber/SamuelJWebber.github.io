// Browser test for the 311 number arriving by text: node tools/tests/sms.playwright.mjs (from the repository's root).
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
// --only <words>: just the steps whose name holds them, for a quick look; the suite's count needs them all
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const step = async (name, fn) => { if (!name.includes(ONLY)) return; const t = Date.now(); try { await fn(); results.push(['ok', name, Date.now() - t]); } catch (e) { results.push(['FAIL', name, Date.now() - t, e.message]); } };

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
    localStorage.removeItem('tt.numbers.v1'); document.querySelector('#modal-root').innerHTML = '';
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

  await step('two waiting, nothing in the reply to tell them apart: it is put on neither, the app asks, and only the one tapped gets it', async () => {
    await seed();
    await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-11111111.' }]));
    await page.waitForSelector('#modal-root [data-smsput], #sms-notice');
    const none = { ref: '', status: 'opened', refFrom: '' };
    let r = await rows();
    assert.deepEqual([r.sA, r.sB], [none, none], 'neither report has the number');
    assert.ok(!(await page.$('#sms-notice')), 'no card says it was filed');
    assert.match(await page.textContent('#modal-root'), /311-11111111.*More than one report is waiting.*put on no report/s);
    assert.deepEqual((await page.$$eval('[data-smsput]', bs => bs.map(b => b.dataset.smsput))).filter(x => x !== 'sW'), ['sA', 'sB']);
    await page.click('[data-smsput="sB"]');
    r = await rows();
    assert.deepEqual(r.sA, none); assert.deepEqual(r.sB, { ref: '311-11111111', status: 'texted', refFrom: 'text' });
  });

  await step('one waiting, never confirmed as sent, and a reply that names no plate or address: put on no report, the app asks', async () => {
    await seed(); await page.evaluate(() => { const b = store.get('sB'); b.status = 'logged'; store.save(b); });
    await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-16161616.' }]));
    await page.waitForSelector('#modal-root [data-smsput], #sms-notice');
    assert.deepEqual((await rows()).sA, { ref: '', status: 'opened', refFrom: '' }); assert.ok(!(await page.$('#sms-notice')), 'no card says it was filed');
    assert.match(await page.textContent('#modal-root'), /311-16161616.*names neither the plate nor the address/s);
    await page.click('[data-smsput="sA"]'); assert.equal((await rows()).sA.ref, '311-16161616');
  });

  await step('kept: the question survives a reload, "None of these" keeps the number in My reports, and it can still be put on its report', async () => {
    await seed(); await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-17171717.' }]));
    await page.waitForSelector('#sms-skip'); await settle(); await page.reload(); await page.waitForFunction(() => store.backend);
    await page.waitForSelector('#sms-skip', { timeout: 5000 });
    assert.match(await page.textContent('#modal-root'), /311-17171717.*More than one report is waiting/s);
    await page.click('#sms-skip'); assert.equal(await page.textContent('#modal-root'), '');
    for (const again of [false, true]) {
      if (again) { await page.reload(); await page.waitForFunction(() => store.backend); await settle(); assert.equal(await page.textContent('#modal-root'), '', 'not asked about again by itself'); }
      await page.waitForSelector('#sms-kept'); assert.match(await page.textContent('#sms-kept'), /311-17171717.*Your Service Request number is/s);
    }
    await page.click('[data-smsask="17171717"]'); await page.click('[data-smsput="sB"]');
    const r = await rows(); assert.equal(r.sB.ref, '311-17171717'); assert.equal(r.sA.ref, '');
    await settle(); await page.reload(); await page.waitForFunction(() => store.backend && store.get('sB')?.ref === '311-17171717'); assert.ok(!(await page.$('#sms-kept')), 'a number on a report is not listed');
  });

  await step('kept: a number is deleted only on a second tap', async () => {
    await seed(); await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-18181818.' }]));
    await page.click('#sms-skip'); await page.click('[data-smsdrop="18181818"]'); assert.ok(await page.$('#sms-kept')); await page.click('[data-smsdrop="18181818"]');
    assert.ok(!(await page.$('#sms-kept'))); assert.equal((await rows()).sA.ref, '');
  });

  // a phone that refuses to save the numbers: every write of that one key fails, as it does when the storage is full
  const full = () => page.evaluate(() => { const set = Storage.prototype.setItem; window.__room = () => { Storage.prototype.setItem = set; }; Storage.prototype.setItem = function (k, v) { if (k === 'tt.numbers.v1') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; });
  await step('kept, on a full phone: the numbers saved before stay saved, and the app says that the new one is not saved', async () => {
    await seed(); await settle(); await page.goto(link([{ at: now - 3 * 60e3, from: '311692', text: 'Your Service Request number is 311-23232323.' }]));
    await page.click('#sms-skip'); await full();
    await page.evaluate(h => { location.hash = h; }, S.encode({ v: 1, m: [{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-24242424.' }] }));
    await page.waitForFunction(() => /311-24242424/.test(document.querySelector('#modal-root h2')?.textContent || ''));
    assert.match(await page.textContent('#modal-root'), /storage is full.*311-24242424 is not saved/s);
    await page.click('#sms-skip'); assert.match(await page.textContent('#toast'), /311-24242424 is not saved/);
    assert.match(await page.textContent('#sms-kept'), /storage is full.*311-23232323.*311-24242424/s);
    assert.match(await page.evaluate(() => localStorage.getItem('tt.numbers.v1')), /23232323/, 'the list saved before is still there');
    await page.reload(); await page.waitForFunction(() => store.backend); await page.waitForSelector('#sms-kept');
    const kept = await page.textContent('#sms-kept'); assert.match(kept, /311-23232323/); assert.ok(!/storage is full/.test(kept));
  });

  await step('kept, on a full phone: once there is room again the new number is saved too, and the warning goes', async () => {
    await seed(); await settle(); await page.goto(link([{ at: now - 3 * 60e3, from: '311692', text: 'Your Service Request number is 311-25252525.' }]));
    await page.click('#sms-skip'); await full();
    await page.evaluate(h => { location.hash = h; }, S.encode({ v: 1, m: [{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-26262626.' }] }));
    await page.waitForFunction(() => /311-26262626/.test(document.querySelector('#modal-root h2')?.textContent || '')); await page.click('#sms-skip');
    await page.evaluate(() => { window.__room(); renderLog(); });
    assert.ok(!/storage is full/.test(await page.textContent('#sms-kept')));
    await page.reload(); await page.waitForFunction(() => store.backend); await page.waitForSelector('#sms-kept');
    assert.match(await page.textContent('#sms-kept'), /311-25252525.*311-26262626/s);
  });

  await step('kept, on a full phone with a second tab: what the other tab saved or deleted since stays so', async () => {
    const send = (p, d, min) => p.evaluate(h => { location.hash = h; }, S.encode({ v: 1, m: [{ at: now - min * 60e3, from: '311692', text: `Your Service Request number is 311-${d}.` }] }));
    const asks = (p, d) => p.waitForFunction(d => (document.querySelector('#modal-root h2')?.textContent || '').includes(d), d);
    await seed(); await settle(); await page.goto(link([{ at: now - 5 * 60e3, from: '311692', text: 'Your Service Request number is 311-27272727.' }]));
    await page.click('#sms-skip'); await full(); await send(page, '28282828', 4); await asks(page, '28282828'); await page.click('#sms-skip');
    const b = await ctx.newPage(); await b.goto(BASE + 'index.html#log'); await b.waitForFunction(() => store.backend);
    await send(b, '29292929', 3); await asks(b, '29292929'); await b.click('#sms-skip');
    await b.click('[data-smsdrop="27272727"]'); await b.click('[data-smsdrop="27272727"]'); await b.close();
    await page.evaluate(() => { window.__room(); renderLog(); });
    const kept = await page.textContent('#sms-kept'); assert.ok(!/27272727/.test(kept), 'deleted in the other tab'); assert.match(kept, /28282828/); assert.match(kept, /29292929/);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('tt.numbers.v1')).map(a => a.digits).sort()), ['28282828', '29292929']);
  });

  await step('a report the phone refuses to save with its number: the app says so, never that it is saved', async () => {
    await seed(); await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-31313131.' }]));
    await page.waitForSelector('[data-smsput="sB"]'); await page.evaluate(() => { const r = store.get('sA'); r.ref = '311-34343434'; return store.save(r); });
    await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await page.click('[data-smsput="sB"]'); await page.waitForFunction(() => /storage is full.*311-31313131 is not saved/.test(document.querySelector('#toast').textContent));
    assert.match(await page.evaluate(() => localStorage.getItem('tt.numbers.v1')), /31313131/, 'the number is still kept');
    await page.evaluate(h => { location.hash = h; }, S.encode({ v: 1, m: [{ at: now - 60e3, from: '311692', text: 'Your Service Request number is 311-33333333.' }] }));
    await page.waitForFunction(() => /33333333/.test(localStorage.getItem('tt.numbers.v1') || ''));
    assert.match(await page.evaluate(() => localStorage.getItem('tt.numbers.v1')), /31313131/, 'and stays kept when the next text comes');
    await page.reload(); await page.waitForFunction(() => store.backend); assert.match(await page.textContent('#sms-kept'), /31313131/, 'after a restart it is still listed');
  });

  await step('a kept text is deleted once its number is on a report by another way', async () => {
    await seed(); await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: 'Your Service Request number is 311-32323232.' }])); await page.click('#sms-skip');
    await page.evaluate(async () => { const r = store.get('sB'); r.ref = '311-32323232'; await store.save(r); }); await settle();
    await page.reload(); await page.waitForFunction(() => store.backend); await settle();
    assert.ok(!/32323232/.test(await page.evaluate(() => localStorage.getItem('tt.numbers.v1') || '')), 'the text is gone from the phone');
  });

  await step('About > Privacy says what is kept of a text from 311', async () => {
    const txt = await page.evaluate(() => [...document.querySelectorAll('#view-about h3')].find(h => h.textContent === 'Privacy').parentElement.textContent);
    assert.match(txt, /reply from 311.*stays on this phone.*its time and who sent it.*until you choose the report or delete it.*goes nowhere else.*not in the saved copy/s);
  });

  await step('saving a note on a report opened again after its number came does not mark it sent', async () => {
    await seed(); await page.evaluate(() => { const r = store.get('sA'); r.ref = '311-15151515'; store.save(r); openId = 'sA'; go('log'); renderLog(); });
    await page.fill('#e-notes', 'a note'); await page.click('[data-log="save"][data-id="sA"]');
    await page.waitForFunction(() => store.get('sA').notes === 'a note'); assert.equal((await rows()).sA.status, 'opened');
  });

  await step('a number from a text keeps the city row the rider picked and the time of the reply; "Move it" takes that time back', async () => {
    await seed();
    await page.evaluate(() => { const r = store.get('sA'); r.city = { key: '61230001', match: 'rider' }; r.follow = { v: 1, pick: '61230001' }; store.save(r); });
    await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: '520 Broadway: your Service Request number is 311-12121212.' }]));
    await page.waitForSelector('#sms-notice [data-smsmove]');
    const look = () => page.evaluate(() => ['sA', 'sB'].map(id => { const r = store.get(id); return { ref: r.ref, city: r.city?.key || '', pick: r.follow?.pick || '', said: r.follow?.saidSentAt || '', confirmed: !!r.confirmedAt }; }));
    const at = new Date(now - 2 * 60e3).toISOString();
    assert.deepEqual((await look())[0], { ref: '311-12121212', city: '61230001', pick: '61230001', said: at, confirmed: true });
    await page.click('#sms-notice [data-smsmove]');
    const [a, b] = await look();
    assert.deepEqual(a, { ref: '', city: '61230001', pick: '61230001', said: '', confirmed: false });
    assert.equal(b.ref, '311-12121212'); assert.equal(b.said, at); assert.equal(b.confirmed, true);
  });

  // everything on the two reports that a number may touch, for "as it was"
  const whole = id => page.evaluate(id => { const { thumb, ...r } = store.get(id); return r; }, id);
  const plainText = [{ at: now - 2 * 60e3, from: '311692', text: '520 Broadway: your Service Request number is 311-13131313.' }];
  const closedText = [{ at: now - 60e3, from: '311692', text: 'NYC311: Service Request 311-13131313 has been closed.' }];
  await step('undo: "Clear it here" after a reload gives back the same report as "Move it" does', async () => {
    for (const status of ['opened', 'texted']) {
      const back = {};
      for (const how of ['clear', 'move']) {
        await seed(); await page.evaluate(s => { const r = store.get('sA'); r.status = s; store.save(r); }, status);
        const was = await whole('sA'); await settle(); await page.goto(link(plainText)); await page.waitForSelector('#sms-notice [data-smsmove]');
        if (how === 'move') await page.click('#sms-notice [data-smsmove]');
        else {
          await settle(); await page.goto(link(closedText)); await page.waitForFunction(() => (store.get('sA')?.smsUpdates || []).length === 1); // a second batch takes the card away
          await settle(); await page.reload(); await page.waitForFunction(() => store.backend && store.get('sA')?.ref);
          if (!(await page.$('#e-ref'))) await page.click('[data-open="sA"]');
          await page.fill('#e-ref', ''); await page.click('[data-log="save"][data-id="sA"]');
        }
        await page.waitForFunction(() => !store.get('sA').ref); back[how] = await whole('sA');
        for (const r of [was, back[how]]) delete r.updatedAt;
        assert.deepEqual(back[how], was, `${how}, from ${status}: the report is as it was before the number`);
      }
    }
  });

  await step('undo: "Move it" never writes over a number the other report got meanwhile, and takes 311\'s "closed" text along', async () => {
    await seed(); await settle(); await page.goto(link(plainText)); await page.waitForSelector('#sms-notice [data-smsmove]');
    await page.evaluate(() => { const b = store.get('sB'); b.ref = '311-14141414'; b.status = 'texted'; store.save(b); });
    const a = await whole('sA'), b = await whole('sB'); await page.click('#sms-notice [data-smsmove]'); await settle();
    assert.equal((await whole('sB')).ref, '311-14141414'); assert.deepEqual([await whole('sA'), await whole('sB')], [a, b], 'neither report is touched');
    assert.match(await page.textContent('#toast'), /has 311-14141414 by now: nothing was moved/);
    await seed(); await settle(); await page.goto(link(plainText)); await page.waitForSelector('#sms-notice [data-smsmove]');
    await page.evaluate(m => { TTSms.apply(store.all(), m, SMS_RULES).changed.forEach(r => store.save(r)); }, closedText);
    await page.click('#sms-notice [data-smsmove]');
    assert.equal((await whole('sA')).smsUpdates, undefined); assert.equal((await whole('sB')).smsUpdates.length, 1);
  });

  await step('a reply about another plate, or with two numbers, is put on no report: the app shows it and asks', async () => {
    await seed(); await page.evaluate(() => { const b = store.get('sB'); b.status = 'logged'; store.save(b); }); // one report waiting
    const none = { ref: '', status: 'opened', refFrom: '' };
    await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: 'Complaint for plate TST9999: your Service Request number is 311-66666666.' }]));
    await page.waitForSelector('#sms-skip');
    assert.match(await page.textContent('#modal-root'), /311-66666666.*names another plate.*TST9999/s);
    assert.ok(!(await page.$('#sms-notice')), 'no card says it was filed'); assert.deepEqual((await rows()).sA, none);
    await page.click('#sms-skip'); assert.deepEqual((await rows()).sA, none);
    await settle(); await page.goto(link([{ at: now - 2 * 60e3, from: '311692', text: '311-77777777 is a duplicate of 311-88888888.' }]));
    await page.waitForSelector('#sms-skip'); assert.match(await page.textContent('#modal-root'), /311-77777777.*more than one 311 number, or a duplicate/s);
    assert.deepEqual((await rows()).sA, none);
    await page.click('#sms-skip'); await page.waitForFunction(() => /311-88888888/.test(document.querySelector('#modal-root h2')?.textContent || ''));
    await page.click('[data-smsput="sA"]'); assert.deepEqual((await rows()).sA, { ref: '311-88888888', status: 'texted', refFrom: 'text' });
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

  await step('share sheet: 311\'s reply shared as text reaches the service worker; the app asks, the likeliest report first, and files on the one tapped', async () => {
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
    await page.waitForSelector('[data-smsput]');
    let r = await rows();
    assert.equal(r.sA.ref, ''); assert.equal(r.sA.status, 'opened', 'a shared text has no sender: nothing is filed until the rider says so');
    assert.match(await page.textContent('#modal-root'), /can't see who sent this text, so it was put on no report/);
    assert.equal(await page.$eval('[data-smsput]', b => b.dataset.smsput), 'sA', 'the address in the reply puts 520 Broadway first');
    await page.click('[data-smsput="sA"]');
    r = await rows();
    assert.deepEqual(r.sA, { ref: '311-55555555', status: 'texted', refFrom: 'text' }); assert.equal(r.sB.ref, '');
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

  await step('the sent bar: "Save number" with an empty field leaves a number that came by text where it is', async () => {
    await seed(); await page.evaluate(() => { go('report'); showSentBar(store.get('sA')); });
    await page.evaluate(m => { TTSms.apply(store.all(), m, SMS_RULES).changed.forEach(r => store.save(r)); }, [{ at: now - 2 * 60e3, from: '311692', text: 'Plate TST1111: SR 311-19191919' }]);
    assert.equal((await rows()).sA.ref, '311-19191919');
    await page.click('#sent-more'); await page.click('#sent-save');
    assert.deepEqual((await rows()).sA, { ref: '311-19191919', status: 'texted', refFrom: 'text' });
    assert.match(await page.textContent('#sent-bar'), /311-19191919 came by text and stays on this report/);
    await page.evaluate(() => showSentBar(store.get('sA'))); await page.click('#sent-more'); await page.fill('#sent-ref', '311-20202020'); await page.click('#sent-save');
    assert.equal((await rows()).sA.ref, '311-20202020', 'another number, typed, does replace it');
  });

  await step('the sent bar says how the number can arrive', async () => {
    const txt = await page.evaluate(() => { showSentBar(store.get('sB')); return document.querySelector('#sent-bar').textContent; });
    assert.match(txt, /TattleTale 311 Reader brings it here/);
  });

  await step('no uncaught page errors', async () => { assert.deepEqual(pageErrors, []); });
} finally {
  await browser.close(); server.close();
}
for (const [s, n, ms, err] of results) console.log(`${s === 'ok' ? 'ok  ' : 'FAIL'} ${n} (${ms} ms)${err ? '\n     ' + err : ''}`);
const failed = results.filter(r => r[0] !== 'ok').length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
