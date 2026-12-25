// Can everyone finish a report? node tools/tests/access.playwright.mjs [--app <folder>] [--size 360x740] [--only words]
// (from the repository's root). Headless Chromium as an Android phone: a keyboard, the focus and the spoken lines a
// screen reader gets, contrast in light and dark, 200% text and zoom, a stray tap, a translated page, no camera, no
// location. It cannot say how TalkBack or VoiceOver sound, or how a gloved finger lands: those need a phone.
// Made-up data only (TST plates, a drawn photo). The plate reader and the detectors are stand-ins with a set answer, so
// this is quick; the real ones are tested in flow and followup. Every request that leaves the machine is aborted, no
// sms: link or outside page is ever followed, and window.__curbTest takes the text in place of Messages.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { report, look, row } from './fixtures/follow.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const APP = path.resolve(flag('app', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')));
const [W, H] = flag('size', '360x740').split('x').map(Number), ONLY = flag('only', '');
const POINT = { latitude: 40.72395, longitude: -73.99745, accuracy: 8 }; // 76 Prince St, Manhattan
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const READER = `let say = { plate: 'TST1234', sure: true, photoMs: 250 };
onmessage = e => { const m = e.data; if (m.type === 'init') postMessage({ type: 'ready', part: 2, textReader: true }); if (m.type === 'say') say = m.say;
  if (m.type === 'read') { [m.bitmap, ...(m.frames || [])].forEach(b => b && b.close && b.close()); setTimeout(() => postMessage({ type: 'result', id: m.id, plate: say.plate, state: 'NY', score: say.plate ? 5 : 0, sure: !!say.sure, agree: true, via: 'plate', ms: 250, lines: [], rows: [], cands: [], box: null }), m.live ? 250 : say.photoMs || 250); } };`;
const DETECTOR = `onmessage = e => { const m = e.data; if (m.type === 'init') postMessage({ type: 'ready', ms: 1 }); if (m.type === 'detect') { m.bitmap.close(); postMessage({ type: 'result', id: m.id, plates: [{ x1: 600, y1: 500, x2: 900, y2: 600, score: 0.9 }], faces: [], ms: 1 }); } };`;

const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + name);
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

// o: { dark, zoom, init (runs before the app), city (answers the city's data) }
async function open(o = {}) {
  const z = o.zoom || 1, { defaultBrowserType, viewport, screen, ...phone } = devices['Pixel 7'];
  const ctx = await browser.newContext({ ...phone, viewport: { width: W / z, height: H / z }, geolocation: POINT, permissions: ['geolocation', 'camera'], serviceWorkers: 'block', colorScheme: o.dark ? 'dark' : 'light' });
  await ctx.route(u => !/^http:\/\/localhost/.test(u.href), r => (o.city && /data\.cityofnewyork\.us/.test(r.request().url()) ? o.city(r) : r.abort()));
  await ctx.route(/\/ocr-worker\.js$/, r => r.fulfill({ contentType: 'text/javascript', body: READER }));
  await ctx.route(/\/redact-worker\.js$/, r => r.fulfill({ contentType: 'text/javascript', body: DETECTOR }));
  await ctx.addInitScript(() => {
    window.__curbTest = {}; window.__say = s => ocr.w.postMessage({ type: 'say', say: s }); window.open = () => null;
    document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href]'); if (a && !a.href.startsWith(location.origin)) e.preventDefault(); }, true);
    // every line a live region is given; same: written again with the words it already had
    window.__heard = []; const last = new WeakMap();
    document.addEventListener('DOMContentLoaded', () => new MutationObserver(ms => { for (const el of new Set(ms.map(m => (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest('[role=status], [aria-live]')).filter(Boolean))) { const t = el.textContent.trim(); window.__heard.push({ t, same: last.get(el) === t }); last.set(el, t); } }).observe(document.body, { childList: true, characterData: true, subtree: true }));
  });
  if (o.init) await ctx.addInitScript(o.init);
  const page = await ctx.newPage(); page.on('pageerror', e => { throw e; });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && ocr.ready);
  return page;
}
const results = [];
const step = async (name, fn) => {
  if (ONLY && !name.includes(ONLY)) return; const t = Date.now(); let err = '';
  try { await fn(); } catch (e) { err = e.message.split('\n').slice(0, 3).join(' '); }
  results.push(!err); console.log(`${err ? 'FAIL' : 'ok  '} ${name} (${Date.now() - t} ms)${err ? '\n     ' + err : ''}`);
  for (const c of browser.contexts()) await c.close();
};
const seed = (page, n, over = {}) => page.evaluate(async ([n, over]) => { for (let i = 0; i < n; i++) { const t = new Date(Date.now() - (i + 1) * 36e5).toISOString(); await store.save({ id: 'tst' + i, kind: 'parking', violation: 'hydrant', createdAt: t, sentAt: t, observedAt: TTReport.toLocalInput(new Date(t)), plate: 'TST000' + i, plateState: 'NY', street: 'PRINCE ST', houseNumber: String(70 + i), borough: 'MANHATTAN', lat: 40.72395, lon: -73.99745, status: 'opened', channel: 'sms', ref: '', outcome: 'Waiting', where: 'front', ...over }); } }, [n, over]);
const press = async (page, sel, key = 'Enter') => { await page.focus(sel); await page.keyboard.press(key); };
const camera = async page => { await press(page, '#btn-start'); await page.waitForFunction(() => cam.on && here.place, null, { timeout: 30000 }); };
const checkScreen = async (page, say) => { await page.evaluate(s => { settings.review = true; if (s) window.__say(s); }, say); await press(page, '#vgrid [data-v="hydrant"]'); await page.waitForSelector('#sms-link', { timeout: 30000 }); };
const settled = page => page.waitForFunction(() => !draft._reading && !draft._locating, null, { timeout: 30000 }).then(() => page.waitForTimeout(150));
const focus = page => page.evaluate(() => { const a = document.activeElement; return { id: a.id, lost: a === document.body, shown: a.getClientRects().length > 0, inDialog: !!a.closest('[role=dialog]'), text: (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 200) }; });
const heard = (page, re) => page.evaluate(s => window.__heard.some(x => new RegExp(s).test(x.t)), re.source);
// Tab n times: how many stops are on the page behind the dialog
const behind = async (page, n) => { let k = 0; for (let i = 0; i < n; i++) { await page.keyboard.press('Tab'); const f = await focus(page); if (!f.inDialog && !f.lost) k++; } return k; };

try {
  await step('a tap that stops on the check screen: the focus goes to its heading, and why nothing went out is spoken', async () => {
    const page = await open(); await camera(page); await checkScreen(page); await settled(page);
    assert.equal((await focus(page)).text, 'Check and send'); assert.ok(await heard(page, /^Not sent yet\./));
  });
  await step('after Text 311: the focus is on the line that says the text was opened, not sent', async () => {
    const page = await open(); await camera(page); await checkScreen(page); await settled(page); await press(page, '#sms-link');
    await page.waitForSelector('#sent-bar'); await page.waitForTimeout(150);
    assert.match((await focus(page)).text, /^Text to 311 opened for TST1234 .*Nothing goes to 311 until you press Send/);
    await press(page, '#sent-yes'); assert.equal((await focus(page)).id, 'view-report');
  });
  await step('dialog, 311 website steps: the focus goes in, Tab stays in, Escape is "Not yet"', async () => {
    const page = await open(); await camera(page); await checkScreen(page); await settled(page); await press(page, '[data-act="web"]');
    await page.waitForSelector('#open-311'); assert.match((await focus(page)).text, /^File on the 311 website/); assert.equal(await behind(page, 12), 0);
    await page.keyboard.press('Escape'); await page.waitForFunction(() => location.hash === '#log' && !document.querySelector('#open-311')); await page.waitForTimeout(100);
    assert.match((await focus(page)).text, /^My reports/); assert.equal(await page.evaluate(() => store.all()[0].status), 'opened', 'Escape says nothing about a filing');
  });
  await step('dialog, which report is this 311 number: the focus goes in, Tab stays in, Escape keeps the number', async () => {
    const page = await open(); await seed(page, 2); await page.evaluate(() => takeTexts([{ at: Date.now(), from: '', text: 'Your service request number is 311-12345678.' }], 'share'));
    await page.waitForSelector('[data-ask]'); await page.waitForTimeout(50); assert.ok((await focus(page)).inDialog); assert.equal(await behind(page, 8), 0);
    await page.keyboard.press('Escape'); assert.equal(await page.locator('[data-ask]').count(), 0); assert.equal(await page.evaluate(() => keptAll().length), 1);
  });
  await step('dialog, copy: Escape closes it and the focus is back on the button', async () => {
    const page = await open(); await page.focus('#btn-pick'); await page.evaluate(() => showCopyModal('TST text')); await page.waitForTimeout(50);
    assert.equal((await focus(page)).id, 'copy-area'); assert.equal(await behind(page, 5), 0); await page.keyboard.press('Escape'); await page.waitForTimeout(50); assert.equal((await focus(page)).id, 'btn-pick');
  });
  await step('My reports: an opened report keeps the focus and says it is open', async () => {
    const page = await open(); await seed(page, 6); await page.evaluate(() => go('log')); await page.waitForSelector('[data-open="tst3"]'); await press(page, '[data-open="tst3"]');
    assert.match((await focus(page)).text, /TST0003/); assert.equal(await page.getAttribute('[data-open="tst3"]', 'aria-expanded'), 'true');
    await page.keyboard.press('Tab'); assert.equal((await focus(page)).id, 'e-ref');
  });
  await step('a plate typed while the photo is still being read arrives as typed', async () => {
    const page = await open(); await page.evaluate(() => window.__say({ plate: '' })); await camera(page); await checkScreen(page, { plate: '', photoMs: 1500 });
    await page.focus('#r-plate'); await page.keyboard.type('TST9876', { delay: 330 }); await settled(page);
    assert.equal(await page.inputValue('#r-plate'), 'TST9876'); assert.match(await page.inputValue('#r-message'), /TST9876/);
  });
  await step('a note typed while the city\'s answer arrives is not wiped; another report does not get it', async () => {
    let let_go; const hold = new Promise(r => { let_go = r; }), t = new Date(Date.now() - 3 * 864e5).toISOString();
    const page = await open({ city: async r => { await hold; await r.fulfill({ contentType: 'application/json', body: '[]' }); } });
    await seed(page, 2, { status: 'texted', sentAt: t, createdAt: t }); await page.evaluate(() => go('log')); await page.waitForSelector('[data-open="tst0"]'); await page.click('[data-open="tst0"]');
    await page.focus('#e-notes'); await page.keyboard.type('gray van by the'); let_go(); await page.waitForFunction(() => store.get('tst0').follow && !TTFollowUI.busy()); await page.waitForTimeout(100); await page.keyboard.type(' school');
    assert.equal(await page.inputValue('#e-notes'), 'gray van by the school'); await page.click('[data-open="tst1"]'); assert.equal(await page.inputValue('#e-notes'), '');
  });
  await step('Idling: Tab goes to the next field, a tick box keeps the focus, one tap on Save after typing saves', async () => {
    const page = await open(); await page.evaluate(() => { go('idling'); idle = { kind: 'idling', id: 'tsti', createdAt: new Date().toISOString(), frames: [], plate: 'TST1234', plateState: 'NY', vehicleType: 'TRUCK', company: '', coState: 'NY', dateFrom: '2026-12-24T10:00:00', dateTo: '2026-12-24T10:04:00', where: 'front', houseNumber: '76', street: 'PRINCE ST', borough: 'MANHATTAN', duration: 200 }; });
    await page.waitForTimeout(150); await page.evaluate(() => renderIdling()); await page.focus('#i-company'); await page.keyboard.type('TEST CO'); await page.keyboard.press('Tab'); await page.waitForTimeout(60); assert.equal((await focus(page)).id, 'i-coHouse');
    await press(page, '#i-exhaust', 'Space'); await page.waitForTimeout(60); assert.equal((await focus(page)).id, 'i-exhaust');
    await page.focus('#i-coZip'); await page.keyboard.type('10012'); await page.tap('[data-act="idle-save"]'); await page.waitForTimeout(300); assert.deepEqual(await page.evaluate(() => store.all().map(r => [r.company, r.coZip])), [['TEST CO', '10012']]);
  });
  await step('the line under the camera is spoken when it changes, never again with the same words', async () => {
    const page = await open(); await camera(page); await page.waitForFunction(() => /One tap opens/.test(document.querySelector('#tap-hint').textContent), null, { timeout: 30000 }); await page.waitForTimeout(3000);
    assert.equal(await page.evaluate(() => window.__heard.filter(x => x.same).length), 0);
  });
  await step('camera refused: the reason is on screen and spoken, also under the "still there?" line', async () => {
    const page = await open({ init: () => { MediaDevices.prototype.getUserMedia = () => Promise.reject(Object.assign(new Error('refused'), { name: 'NotAllowedError' })); } });
    await seed(page, 1); await press(page, '#btn-start'); await page.waitForTimeout(500); assert.ok(await page.evaluate(() => document.querySelector('#toast').classList.contains('show'))); assert.ok(await heard(page, /^Camera is off\./));
  });
  await step('location refused: Text 311 asks for the address and opens nothing until there is one', async () => {
    const page = await open({ init: () => { const g = Geolocation.prototype; g.watchPosition = (ok, no) => { setTimeout(() => no({ code: 1 }), 20); return 1; }; g.getCurrentPosition = (ok, no) => { setTimeout(() => no({ code: 1 }), 20); }; } });
    await press(page, '#btn-start'); await page.waitForFunction(() => cam.on && here.denied); await checkScreen(page); await settled(page); await press(page, '#sms-link');
    assert.equal((await focus(page)).id, 'r-street'); assert.ok(!(await page.evaluate(() => window.__curbTest.sms))); await page.keyboard.type('Prince St'); await page.fill('#r-houseNumber', '76'); await page.selectOption('#r-borough', 'MANHATTAN'); await press(page, '#sms-link');
    assert.match(await page.evaluate(() => window.__curbTest.sms), /Where: 76 Prince St, Manhattan/);
  });
  await step('keyboard: nothing on the check screen takes the focus while hidden under the header or the Text 311 bar', async () => {
    const page = await open(); await camera(page); await checkScreen(page); await settled(page); const bad = [];
    const hidden = () => page.evaluate(() => { const a = document.activeElement; if (a === document.body || a.closest('header, .sendbar')) return ''; const b = a.getBoundingClientRect(); let n = 0; for (const i of [1, 2, 3, 4, 5]) for (const j of [1, 2, 3, 4, 5]) { const e = document.elementFromPoint(b.left + b.width * i / 6, b.top + b.height * j / 6); if (e && a.contains(e)) n++; } return n < 9 ? a.id || a.dataset.act || a.tagName : ''; });
    for (const [key, from] of [['Tab', '[data-act="discard"]'], ['Shift+Tab', '#r-message']]) { await page.focus(from); for (let i = 0; i < 18; i++) { await page.keyboard.press(key); await page.waitForTimeout(40); const x = await hidden(); if (x) bad.push(`${key}: ${x}`); } }
    assert.deepEqual(bad, []);
  });
  await step('queue: one stray tap on Discard deletes nothing, the second does; Skip says which car is next', async () => {
    const page = await open(); await seed(page, 3, { status: 'queued', channel: '', sentAt: '' }); await page.evaluate(() => go('queue')); await page.waitForSelector('[data-q="drop"]');
    await page.tap('[data-q="drop"]'); assert.equal(await page.evaluate(() => store.all().length), 3); assert.ok(await heard(page, /^Tap again to discard$/)); await page.tap('[data-q="drop"]'); assert.equal(await page.evaluate(() => store.all().length), 2);
    await press(page, '[data-q="start"]'); await page.waitForSelector('[data-q="skip"]'); await press(page, '[data-q="skip"]'); assert.ok(await heard(page, /^Car 2 of 2$/));
  });
  await step('a page translated by the browser: choices are saved in the app\'s words, and the words 311\'s form needs stay English', async () => {
    const page = await open(); await seed(page, 1); await page.evaluate(() => go('log')); await page.waitForSelector('[data-open="tst0"]'); await page.click('[data-open="tst0"]');
    // what a translator does to the page: the words of every choice are replaced
    await page.evaluate(() => document.querySelectorAll('#e-out option').forEach(o => { if (o.textContent === 'Ticketed') o.textContent = 'Multado'; })); await page.selectOption('#e-out', { label: 'Multado' }); await page.click('[data-log="save"]');
    assert.equal(await page.evaluate(() => store.get('tst0').outcome), 'Ticketed'); await page.evaluate(() => showWebSteps(store.get('tst0'), 'log', false));
    assert.deepEqual(await page.$$eval('.modal li b', l => l.map(b => [b.textContent, b.translate])), [['Blocked Hydrant', false], ['70 Prince St, Manhattan', false]]);
  });
  await step('the record by keyboard: Enter opens the picture, the arrow keys and Enter cover, the focus comes back', async () => {
    const page = await open(); await page.evaluate(async ([r, k, city]) => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; c.getContext('2d').fillRect(0, 0, 1600, 1200); k.photo = r.id + '#k1'; r.rechecks = [k]; TTFollow.applyCheck(r, [city], Date.now()); await store.save(r); await keepPhoto(r, c); await keepPhoto({ ...r, observedAt: r.observedAt }, c, k.photo); openId = r.id; go('log');
    }, [report({ id: 'tstrec' }), look(), row()]);
    await page.waitForSelector('[data-fu="record"]'); await press(page, '[data-fu="record"]'); await page.waitForSelector('canvas[data-fu-slot="first"]', { timeout: 30000 }); assert.ok((await focus(page)).inDialog);
    await press(page, 'canvas[data-fu-slot="first"]'); await page.waitForSelector('#fu-zoom'); await page.waitForTimeout(50); await page.focus('#fu-zoom canvas'); for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'Enter']) await page.keyboard.press(k);
    const mine = () => page.evaluate(() => window.__curbTest.recordJob.covers.first.filter(c => c.by === 'rider')); let c = await mine(); assert.equal(c.length, 1); assert.ok(c[0].x1 > 780 && c[0].x1 < 830 && c[0].y1 > 580 && c[0].y1 < 640, JSON.stringify(c[0]));
    await page.locator('#fu-zoom canvas').tap(); c = await mine(); assert.equal(c.length, 2, 'a finger still covers'); await page.click('#fu-zoom [data-fu="rec-undo"]');
    await page.keyboard.press('Escape'); await page.waitForTimeout(50); assert.equal(await page.locator('#fu-zoom').count(), 0); assert.equal(await page.evaluate(() => document.activeElement.dataset.fuSlot), 'first');
    await press(page, '#fu-rec-body [data-fu="rec-undo"]'); c = await mine(); assert.equal(c.length, 0); await page.keyboard.press('Escape'); await page.waitForTimeout(50); assert.equal(await page.locator('[role=dialog]').count(), 0); assert.ok(!(await focus(page)).lost);
  });
  // every shown text against the colour painted behind it, opacity included (4.5 to 1; 3 to 1 for large text); not what lies over the camera picture
  const faint = page => page.evaluate(() => {
    const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]), rgba = s => { const m = s.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; }, over = (f, b, o) => [0, 1, 2].map(i => f[i] * f[3] * o + b[i] * (1 - f[3] * o));
    const bad = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const e = w.currentNode.parentElement, t = w.currentNode.textContent.trim(); if (!t || !e.getClientRects().length || e.closest('script, style, option, #vf-overlay, #vf-tools, .toast, .said, :disabled')) continue; const line = []; for (let x = e; x; x = x.parentElement) line.unshift(getComputedStyle(x)); let bg = [255, 255, 255], o = 1; for (const s of line) { o *= +s.opacity; bg = over(rgba(s.backgroundColor), bg, 1); } const cs = getComputedStyle(e), a = lum(over(rgba(cs.color), bg, o)), b = lum(bg), c = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), px = parseFloat(cs.fontSize); if (c < (px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700) ? 3 : 4.5)) bad.push(`"${t.slice(0, 24)}" ${c.toFixed(2)}`); }
    return [...new Set(bad)];
  });
  for (const dark of [false, true]) await step(`contrast, ${dark ? 'dark' : 'light'}: every text on nine screens is dark or light enough to read`, async () => {
    const page = await open({ dark }), bad = []; const see = async s => (await faint(page)).forEach(x => bad.push(`${s}: ${x}`)); await seed(page, 2); await see('report'); await page.evaluate(() => window.__say({ plate: '' })); await camera(page); await page.waitForTimeout(300); await see('camera');
    await checkScreen(page, { plate: 'TST1234', sure: false }); await settled(page); await see('check'); await page.evaluate(() => { draft.street = ''; renderResult(); }); await see('no address'); await page.evaluate(() => showWebSteps(store.get('tst0'), 'log', false)); await see('website steps'); await page.click('#web-close'); await page.waitForTimeout(150); await page.click('[data-open="tst1"]'); await see('my reports');
    for (const v of ['queue', 'idling', 'about', 'stats']) { await page.evaluate(v => go(v), v); await page.waitForTimeout(200); await see(v); } assert.deepEqual(bad, []);
  });
  await step('page zoomed to 200%: the camera button is on screen, the header does not cover the page, nothing runs off the side', async () => {
    const page = await open({ zoom: 2 }), wide = () => page.evaluate(() => document.documentElement.scrollWidth), off = []; await seed(page, 1);
    const cut = await page.evaluate(() => { const b = document.querySelector('#btn-start').getBoundingClientRect(), v = document.querySelector('#vf').getBoundingClientRect(); return Math.round(100 * (Math.min(b.bottom, v.bottom) - Math.max(b.top, v.top)) / b.height); }); assert.equal(cut, 100, `the button shows ${cut}%`);
    for (const v of ['report', 'log', 'queue', 'idling', 'about', 'stats']) { await page.evaluate(v => go(v), v); await page.waitForTimeout(150); const w = await wide(); if (w > W / 2 + 1) off.push(`${v} ${w}`); }
    await page.evaluate(() => { draft = store.get('tst0'); go('result'); }); await page.waitForTimeout(150); if ((await wide()) > W / 2 + 1) off.push('check'); assert.deepEqual(off, []);
    await page.evaluate(() => scrollTo(0, 600)); await page.waitForTimeout(100); const h = await page.evaluate(() => Math.max(0, document.querySelector('.top').getBoundingClientRect().bottom) / innerHeight); assert.ok(h < 0.3, `the header keeps ${Math.round(100 * h)}% of the screen`);
  });
  await step('gloves: every button and tick box of a report is at least 40 px high', async () => {
    const page = await open(), small = async () => page.evaluate(() => [...document.querySelectorAll('main button, main input:not([type=file]), main select, .modal button, .modal a')].filter(e => e.getClientRects().length).map(e => [e.id || e.textContent.trim(), (e.type === 'checkbox' ? e.labels[0] : e).getBoundingClientRect().height]).filter(x => x[1] < 40)); const bad = [...await small()];
    await camera(page); bad.push(...await small()); await checkScreen(page); await settled(page); bad.push(...await small()); await press(page, '[data-act="web"]'); await page.waitForSelector('#open-311'); bad.push(...await small()); assert.deepEqual(bad, []);
  });
} finally { await browser.close(); server.close(); }
console.log(`${results.filter(Boolean).length} of ${results.length} at ${W}x${H}`); process.exitCode = results.every(Boolean) ? 0 : 1;
