// "Closed, and still there", end to end in headless Chromium, on the real app (lib/followup-ui.js as app.js wires it):
//   node tools/tests/followup.playwright.mjs [--sizes 375x812,412x915] [--shots <folder>]     (from the repository's root)
// The app is served from this process. Every request that is not to this machine is aborted, and NYC Open Data is
// answered here from hand-written rows shaped like the city's, chosen by the point each report was sent from: nothing
// reaches 311 or NYC Open Data. Synthetic only: invented TST plates on drawn cars, and a public-domain painting as the
// face (fixtures/SOURCE.md). --shots writes <state>-<width>.png and record-<n>-<width>.png there (outside the repo).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { exifJpeg } from './jpeg.mjs';
import { WORDS } from './fixtures/follow.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const REC = require('../../lib/record.js');
const FU = require('../../lib/followup.js');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIZES = arg('--sizes', '375x812,412x915').split(',').map(s => s.split('x').map(Number));
const SHOTS = arg('--shots', '') ? path.resolve(arg('--shots')) : '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const POINT = { latitude: 40.72260, longitude: -73.99820 }; // Broadway at Spring St
const results = [];
let W = 0;
let current = null; // the page of the run in progress: a failed step closes any dialog it left open, so the next one can start
const step = async (name, fn) => { const t = Date.now(); try { await fn(); results.push(['ok', `${W}: ${name}`, Date.now() - t]); } catch (e) { results.push(['FAIL', `${W}: ${name}`, Date.now() - t, String(e.message).slice(0, 600)]); if (current) await current.evaluate(() => { const b = document.querySelector('[data-fu="rec-close"]'); if (b) b.click(); }).catch(() => {}); } };
const notes = [];
let RIDER_CLOSED = 0; // the minute the rider types as 311's closing time (set with the reports)

// ---------- the app, served here; the face detector can be made unreachable ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' };
let blockFace = false;
// [x1, y1, x2, y2]: the plate detector's boxes over this part of a picture are dropped, as if it had missed that plate.
// redact-worker.js is then served wrapped: the wrapper filters its results and loads the real file (?real=1).
let dropPlates = null;
// true: redact-worker.js is served wrapped so that it loads, says it is ready, and then dies on the first detect
let killWorker = false;
const killWrapper = `importScripts('redact-worker.js?real=1');
const real = self.onmessage;
self.onmessage = e => { if (e.data && e.data.type === 'detect') throw new Error('test: the detector worker died after loading'); return real(e); };
`;
const dropWrapper = d => `const DROP = ${JSON.stringify(d)}, post = self.postMessage.bind(self), hit = b => b.x1 < DROP[2] && b.x2 > DROP[0] && b.y1 < DROP[3] && b.y2 > DROP[1];
self.postMessage = (m, t) => post(m && m.type === 'result' ? { ...m, plates: (m.plates || []).filter(b => !hit(b)) } : m, t);
importScripts('redact-worker.js?real=1');
`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), name = decodeURIComponent(u.pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  if (blockFace && name.endsWith('/models/face-det.onnx')) { res.writeHead(404); res.end(); return; }
  if (killWorker && name.endsWith('/redact-worker.js') && !u.searchParams.has('real')) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(killWrapper); return; }
  if (dropPlates && name.endsWith('/redact-worker.js') && !u.searchParams.has('real')) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(dropWrapper(dropPlates)); return; }
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL0 = `http://localhost:${server.address().port}/index.html`;

// ---------- NYC Open Data, answered from rows written here ----------
const nyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const ny = ms => { const p = Object.fromEntries(nyFmt.formatToParts(new Date(ms)).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}.000`; };
const H = 3600e3, M = 60e3;
let T0 = Date.now();
const iso = ms => new Date(ms).toISOString();
// one row of the city's table: o.created / o.closed are times in ms; o.lat/o.lon the city's point
function cityRow(o) {
  const closed = o.closed != null;
  return { unique_key: o.key, created_date: ny(o.created), ...(closed ? { closed_date: ny(o.closed), resolution_description: o.words || WORDS.gone, resolution_action_updated_date: ny(o.closed + 5000) } : {}),
    status: closed ? 'Closed' : 'In Progress', complaint_type: 'Illegal Parking', descriptor: o.descriptor || 'Blocked Bike Lane', descriptor_2: '', police_precinct: 'Precinct 5',
    incident_address: o.address || '520 BROADWAY', cross_street_1: 'SPRING STREET', cross_street_2: 'BROOME STREET', latitude: String(o.lat), longitude: String(o.lon) };
}
const cityRows = new Map(); // the report's latitude (5 places) -> what the time-and-place search returns
const PRECINCT = [{ resolution_description: WORDS.gone, bin: '0-4', n: '412' }, { resolution_description: WORDS.gone, bin: '30-59', n: '300' }, { resolution_description: WORDS.summons, bin: '60-119', n: '210' }, { resolution_description: WORDS.noAction, bin: '10-29', n: '78' }];
const cityAsked = [];
async function cityRoute(route) {
  const u = decodeURIComponent(route.request().url()); cityAsked.push(u);
  let body = [];
  const m = u.match(/within_circle\(location,([\d.-]+),([\d.-]+),(\d+)\)/);
  if (/\$group=resolution_description/.test(u)) body = PRECINCT;
  else if (/closed_date between/.test(u)) body = [{ unique_key: '1', incident_address: '10 GREENE STREET', latitude: '40.72100', longitude: '-74.00300' }, { unique_key: '2', incident_address: '45 GRAND STREET', latitude: '40.72180', longitude: '-74.00420' }, { unique_key: '3', intersection_street_1: 'BOWERY', intersection_street_2: 'GRAND STREET', latitude: '40.71830', longitude: '-73.99360' }];
  else if (m) body = cityRows.get((+m[1]).toFixed(5)) || [];
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
}

// ---------- the reports, one point each (220 m apart, so no two are "the same spot") ----------
const at = i => ({ lat: +(POINT.latitude + 0.002 * i).toFixed(5), lon: POINT.longitude });
function base(id, i, sentH, extra = {}) {
  const p = at(i);
  return { id, kind: 'parking', violation: 'bike_lane', createdAt: iso(T0 - sentH * H - 15e3), observedAt: ny(T0 - sentH * H - 15e3).slice(0, 19), sentAt: iso(T0 - sentH * H),
    plate: 'TST1234', plateState: 'NY', lat: p.lat, lon: p.lon, acc: 8, locSource: 'current', houseNumber: '520', street: 'BROADWAY', borough: 'MANHATTAN', crossFrom: 'SPRING ST', crossTo: 'BROOME ST', where: 'front',
    status: 'texted', channel: 'sms', ref: '311-12345678', outcome: 'Waiting', thumb: '', notes: '', photoKept: false, ...extra };
}
// a later look at the spot, h hours from now (negative: in the past), dLat degrees north of the report
const look = (r, h, o = {}) => ({ at: iso(T0 + h * H), phoneAt: iso(T0 + h * H + 6e3), exifAt: iso(T0 + h * H), timeSource: 'exif', lat: r.lat + (o.dLat || 0.00004), lon: r.lon, acc: 6, locSource: 'exif', plate: 'TST1234', plateSure: true, seen: 'there', clock: { offsetMs: 400, rttMs: 90, at: iso(T0 + h * H + 8e3), via: 'test' }, thumb: '', photo: '', ...o });
const rowFor = (r, o = {}) => cityRow({ key: o.key || String(61234500 + Math.floor(Math.random() * 99)), created: Date.parse(r.sentAt) + 3 * M, lat: r.lat + 0.00002, lon: r.lon + 0.00002, ...o });
// --l1-hour <0 to 23>: the first report was sent at about that New York hour, a day or two ago, instead of 26 hours ago
const L1_HOUR = arg('--l1-hour', '');
const L1_AGE = () => { if (L1_HOUR === '') return 26; let h = 21; while (+ny(T0 - h * H).slice(11, 13) !== +L1_HOUR) h++; return h; };
// the search window as the panel must word it, from 15 minutes before the text was opened to 6 hours after, worked out
// here from the report's own time: one date when it stays inside a New York day, both dates when it crosses midnight
const nyWords = o => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...o });
const DAY = { weekday: 'short', month: 'short', day: 'numeric' }, CLOCK = { hour: 'numeric', minute: '2-digit' }, plainSpaces = s => s.replace(/\u202f/g, ' ');
function windowSays(sentAt) {
  const a = Date.parse(sentAt) - 15 * M, b = Date.parse(sentAt) + 6 * H, day = t => nyWords(DAY).format(t).replace(',', ''), clock = t => nyWords(CLOCK).format(t);
  return plainSpaces(ny(a).slice(0, 10) === ny(b).slice(0, 10) ? `between ${clock(a)} and ${clock(b)} on ${day(a)}` : `between ${day(a)}, ${clock(a)} and ${day(b)}, ${clock(b)}`);
}
function seedSet() {
  T0 = Date.now(); cityRows.clear(); RIDER_CLOSED = Math.floor((T0 - 30 * M) / M) * M;
  const S = {};
  // looked up by the app itself on this visit (due: sent 26 hours ago, never looked at)
  S.L1 = base('fuL1', 1, L1_AGE()); cityRows.set(S.L1.lat.toFixed(5), [rowFor(S.L1, { key: '61230001' })]);
  S.L2 = base('fuL2', 2, 26); cityRows.set(S.L2.lat.toFixed(5), [rowFor(S.L2, { key: '61230002', closed: Date.parse(S.L2.sentAt) + 40 * M }), rowFor(S.L2, { key: '61230003', created: Date.parse(S.L2.sentAt) + 70 * M, closed: Date.parse(S.L2.sentAt) + 75 * M, descriptor: 'Blocked Hydrant', address: '540 BROADWAY', lat: S.L2.lat + 0.0009 })]);
  S.L3 = base('fuL3', 3, 26); cityRows.set(S.L3.lat.toFixed(5), []);
  // seeded as the app would have left them (each looked at half an hour ago, so none is due again)
  const looked = (r, rows, h = -0.5) => ({ ...r, _rows: rows, _at: iso(T0 + h * H) });
  S.W = base('fuW', 4, 3);
  // the text to 311 went, nobody answered: no 311 number, and two candidates
  const bNR = base('fuNR', 16, 26, { ref: '' });
  S.NR = looked(bNR, [rowFor(bNR, { key: '61230016' }), rowFor(bNR, { key: '61230017', created: Date.parse(bNR.sentAt) + 70 * M, descriptor: 'Blocked Hydrant', address: '540 BROADWAY', lat: bNR.lat + 0.0009 })]);
  S.N = { ...base('fuN', 5, 80), _checks: [[[], iso(T0 - 55 * H)], [[], iso(T0 - 1 * H)]] };
  S.O = looked(base('fuO', 6, 22), [rowFor(base('fuO', 6, 22), { key: '61230006' })]);
  const closedRow = (r, key, closeH, words) => [rowFor(r, { key, closed: T0 + closeH * H, words })];
  const b7 = base('fuTK', 7, 26); S.TK = looked(b7, closedRow(b7, '61230007', -25.3, WORDS.summons));
  const b8 = base('fuNP', 8, 26); S.NP = looked(b8, closedRow(b8, '61230008', -25.3));
  const b9 = base('fuPB', 9, 5); S.PB = { ...looked(b9, closedRow(b9, '61230009', -2)), rechecks: [look(b9, -4)] };
  const b10 = base('fuPL', 10, 9); S.PL = { ...looked(b10, closedRow(b10, '61230010', -8)), rechecks: [look(b10, -3.5)] };
  const b11 = base('fuPS', 11, 5); S.PS = { ...looked(b11, closedRow(b11, '61230011', -2)), rechecks: [look(b11, -1.6, { dLat: 0.0008 })] };
  const b12 = base('fuPP', 12, 5); S.PP = { ...looked(b12, closedRow(b12, '61230012', -2)), rechecks: [look(b12, -1.6, { plate: 'TST9999' })] };
  const b13 = base('fuG', 13, 2); S.G = looked(b13, closedRow(b13, '61230013', -1));
  // saved by the live release tt-v14: matched by number, an old re-check with no accuracy, no "seen", no clock
  const b14 = base('fuV14', 14, 30, { acc: null, outcome: 'Gone when police came' }), c14 = rowFor(b14, { key: '61230014', closed: T0 - 29.4 * H });
  S.V14 = { ...b14, city: { key: '61230014', match: 'sr', created: c14.created_date.slice(0, 19), closed: c14.closed_date.slice(0, 19), result: 'Gone when police came', precinct: 'Precinct 5', complaintType: 'Illegal Parking', descriptor: 'Blocked Bike Lane', address: '520 BROADWAY', cross1: 'SPRING STREET', cross2: 'BROOME STREET', lat: b14.lat, lon: b14.lon }, cityCheckedAt: iso(T0 - 5 * H), rechecks: [{ at: iso(T0 - 29.1 * H), lat: b14.lat + 0.00003, lon: b14.lon, plate: 'TST1234', thumb: '*', photo: '' }] };
  // two reports from one spot within minutes, both of the city's rows published: each was offered both rows
  const t1 = base('fuT1', 17, 26), t2 = base('fuT2', 17, 25.9, { plate: 'TST5678' });
  const tRows = [rowFor(t1, { key: '61230031' }), rowFor(t1, { key: '61230032', created: Date.parse(t1.sentAt) + 12 * M })];
  S.T1 = looked(t1, tRows); S.T2 = looked(t2, tRows);
  // Messages opened 30 hours ago and never confirmed; the only row the city has here was logged 2 hours ago
  S.LT = base('fuLT', 18, 30, { status: 'opened', ref: '' }); cityRows.set(S.LT.lat.toFixed(5), [cityRow({ key: '61230041', created: T0 - 2 * H, lat: S.LT.lat + 0.00002, lon: S.LT.lon })]);
  // two reports from one spot, and the city has one row, closed with a summons: both matched to it automatically
  const s1 = base('fuS1', 20, 26), s2 = base('fuS2', 20, 25.9, { plate: 'TST5678' }), sRow = [rowFor(s1, { key: '61230051', closed: T0 - 25.3 * H, words: WORDS.summons })];
  S.S1 = looked(s1, sRow); S.S2 = looked(s2, sRow);
  // a busy spot: the city answered with 50 rows, the most the app asks for
  const cp = base('fuCP', 19, 26); S.CP = looked(cp, Array.from({ length: 50 }, (_, i) => rowFor(cp, { key: String(61240000 + i), created: Date.parse(cp.sentAt) + (i + 1) * M })));
  // the main story, at the spot the phone is at: sent 70 minutes ago, its photo kept
  S.M = { ...base('fuM', 0, 70 / 60), _photo: { plate: 'TST1234' } };
  return S;
}

// a drawn car with a TST plate (the flow test's drawing); with the painting standing at the kerb as a passer-by
const PLATE = [560, 620, 1040, 840], FACE_AT = [1300, 870, 0.9]; // painting at (1300, 870), scaled 0.9
const OTHER = [100, 990, 400, 1120]; // a second, smaller car's plate, bottom left (__draw's `other`)
const FACE_INNER = [90, 105, 185, 205].map((v, i) => (i % 2 ? FACE_AT[1] : FACE_AT[0]) + v * FACE_AT[2]); // eyes to chin
const DRAG = [250, 300, 450, 480]; // a cover the rider adds by hand, on the car's side
const meets = (b, r) => b.x1 < r[2] && b.x2 > r[0] && b.y1 < r[3] && b.y2 > r[1];
async function addHelpers(page) {
  await page.evaluate(() => {
    window.__draw = async (plate, painting, noPlate, other) => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d');
      g.fillStyle = '#6d7379'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#2e3236'; g.fillRect(200, 250, 1200, 600);
      if (!noPlate) { // noPlate: the car with no plate on it, so the detectors find none to cover
        g.fillStyle = '#f7f3e3'; g.fillRect(560, 620, 480, 220); g.strokeStyle = '#111'; g.lineWidth = 8; g.strokeRect(560, 620, 480, 220);
        g.fillStyle = '#12306b'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.fillText('NEW YORK', 800, 668); g.font = 'bold 120px Arial'; g.fillText(plate, 800, 800);
      }
      if (other) { // another car, smaller and off to the side, with a plate of its own (OTHER)
        g.fillStyle = '#4a3b35'; g.fillRect(20, 900, 460, 290);
        g.fillStyle = '#f7f3e3'; g.fillRect(100, 990, 300, 130); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(100, 990, 300, 130);
        g.fillStyle = '#12306b'; g.font = 'bold 24px Arial'; g.textAlign = 'center'; g.fillText('NEW YORK', 250, 1020); g.font = 'bold 72px Arial'; g.fillText(other, 250, 1100);
      }
      if (painting) { const b = await createImageBitmap(await (await fetch('tools/tests/fixtures/painted-face.jpg')).blob()); g.drawImage(b, 1300, 870, b.width * 0.9, b.height * 0.9); }
      return c;
    };
    window.__seed = async list => {
      for (const r of list) {
        if (r._photo) { const c = await window.__draw(r._photo.plate, r._photo.painting, false, r._photo.other); delete r._photo; await keepPhoto(r, c); }
        if (r._photo2) { const c = await window.__draw(r._photo2.plate, true, r._photo2.noPlate, r._photo2.other); const key = r.id + '#k1'; await keepPhoto({ ...r, observedAt: TTReport.toLocalInput(new Date(r.rechecks[0].at)) }, c, key); r.rechecks[0].photo = key; delete r._photo2; }
        if (r._rows) { TTFollow.applyCheck(r, r._rows, r._at); delete r._rows; delete r._at; }
        for (const k of r.rechecks || []) if (k.thumb === '*') k.thumb = (await window.__draw('TST1234')).toDataURL('image/jpeg', 0.5).replace(/^(data:image\/jpeg;base64,)/, '$1');
        if (r._checks) { for (const [rows, a] of r._checks) TTFollow.applyCheck(r, rows, a); delete r._checks; }
        await store.save(r);
      }
    };
  });
}
const jpegOf = async (page, plate, painting) => Buffer.from(await page.evaluate(async ([p, q]) => (await window.__draw(p, q)).toDataURL('image/jpeg', 0.9).split(',')[1], [plate, painting]), 'base64');

async function phone(w, h, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    geolocation: { ...POINT, accuracy: 8 }, permissions: ['geolocation', 'camera'], ...o });
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)/.test(u.href), r => r.abort());
  await ctx.route(/data\.cityofnewyork\.us/, cityRoute);
  await ctx.addInitScript(() => { window.__curbTest = {}; });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL0); await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && typeof TTFollowUI !== 'undefined');
  await addHelpers(page);
  return { ctx, page, errors };
}
// an element's picture: the sticky header is unstuck while it is taken, or it lands in the middle of a tall card
const shot = async (page, name, sel) => {
  if (!SHOTS) return; const file = path.join(SHOTS, `${name}-${W}.png`);
  if (!sel) { await page.screenshot({ path: file }); return; }
  await page.evaluate(() => { document.querySelector('.top').style.position = 'static'; });
  try { await page.locator(sel).first().screenshot({ path: file }); } finally { await page.evaluate(() => { document.querySelector('.top').style.position = ''; }); }
};
const openReport = async (page, id) => {
  await page.evaluate(id => { if (location.hash !== '#log') location.hash = 'log'; openId = id; renderLog(); }, id);
  await page.waitForFunction(() => !TTFollowUI.busy(), null, { timeout: 20000 }); // a context answer redraws the panel
  await page.waitForSelector(`[data-fu-panel="${id}"]`); await page.locator(`[data-fu-panel="${id}"]`).scrollIntoViewIfNeeded();
};
const card = id => `.card:has([data-fu-panel="${id}"])`;
const panelText = (page, id) => page.locator(`[data-fu-panel="${id}"]`).innerText();
const stateOf = (page, id) => page.getAttribute(`[data-fu-panel="${id}"]`, 'data-state');
const lum = 'const L = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];';
// the exported record's pixels in a region of one photo, given in that photo's own pixels (before the record scaled it)
async function recordPixels(page, regions) {
  return page.evaluate(async ([regions, lumSrc]) => {
    const L = new Function('d', 'i', 'return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];');
    const rec = window.__curbTest.record, job = window.__curbTest.recordJob, bmp = await createImageBitmap(rec.blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const out = {};
    for (const [name, slot, [x1, y1, x2, y2]] of regions) {
      const P = rec.plan.photos[slot], S = job.sizes[slot]; if (!P || !S) { out[name] = null; continue; }
      const kx = P.w / S.w, ky = P.h / S.h, X1 = Math.ceil(P.x + x1 * kx) + 2, Y1 = Math.ceil(P.y + y1 * ky) + 2, X2 = Math.floor(P.x + x2 * kx) - 2, Y2 = Math.floor(P.y + y2 * ky) - 2;
      const d = g.getImageData(X1, Y1, Math.max(1, X2 - X1), Math.max(1, Y2 - Y1)).data; let max = 0, sum = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const l = L(d, i); if (l > max) max = l; sum += l; n++; }
      out[name] = { max: Math.round(max), mean: Math.round(sum / n), n, box: [X1, Y1, X2, Y2] };
    }
    return out;
  }, [regions, lum]);
}
const saveRecord = async (page, n) => {
  if (!SHOTS) return;
  const b64 = await page.evaluate(async () => { const b = await createImageBitmap(window.__curbTest.record.blob), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); return c.toDataURL('image/png').split(',')[1]; });
  fs.writeFileSync(path.join(SHOTS, `record-${n}-${W}.png`), Buffer.from(b64, 'base64'));
};
const recordBytes = async page => Buffer.from(await page.evaluate(async () => { const u = new Uint8Array(await window.__curbTest.record.blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }), 'base64');
async function makeRecordFor(page, id) {
  await page.evaluate(() => { window.__curbTest.recordJob = null; window.__curbTest.record = null; });
  await page.click(`[data-fu="record"][data-id="${id}"]`);
  await page.waitForFunction(() => window.__curbTest.recordJob, null, { timeout: 120000 });
  return page.evaluate(() => window.__curbTest.recordJob);
}
async function finishRecord(page) {
  await page.evaluate(() => { window.__curbTest.record = null; });
  await page.click('[data-fu="rec-make"]');
  await page.waitForFunction(() => window.__curbTest.record, null, { timeout: 60000 });
  return page.evaluate(() => { const r = window.__curbTest.record; return { name: r.name, text: r.text, facts: r.facts, plan: r.plan, size: r.size, times: r.times, textOnly: r.textOnly, hashes: r.hashes }; });
}
const closeModal = page => page.evaluate(() => { const b = document.querySelector('[data-fu="rec-close"]'); if (b) b.click(); });
// true when the element's box is wholly on screen and, inside the record dialog, not scrolled out of its scrolling part
const inView = (page, sel) => page.evaluate(sel => {
  const el = document.querySelector(sel); if (!el) return false; const b = el.getBoundingClientRect(), sc = el.closest('.fu-scroll'), v = sc ? sc.getBoundingClientRect() : { top: 0, bottom: innerHeight };
  return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight && b.top >= v.top - 1 && b.bottom <= v.bottom + 1 && b.left >= 0 && b.right <= innerWidth;
}, sel);
const toBottom = page => page.evaluate(() => { const s = document.querySelector('.fu-scroll'); s.scrollTop = s.scrollHeight; });
const tick = async page => { await page.evaluate(() => { window.__curbTest.record = null; }); await page.check('#fu-rec-ok'); await page.waitForFunction(() => window.__curbTest.record && window.__curbTest.record.checked, null, { timeout: 60000 }); };
const shareOff = page => page.evaluate(() => document.querySelector('[data-fu="rec-share"]').disabled);

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
try {
  for (const [w, h] of SIZES) {
    W = w;
    // ======== the app as a rider has it: online first, then offline ========
    const { ctx, page, errors } = await phone(w, h); current = page;
    await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});

    await step('empty: no report has gone to 311 yet, and the page says what it will do', async () => {
      await page.evaluate(() => { location.hash = 'log'; });
      await page.waitForSelector('#fu-sum');
      assert.match(await page.locator('#fu-sum').innerText(), /^No report has gone to 311 yet\. Once one has, this page follows it/);
      await shot(page, 'empty');
    });

    const S = seedSet();
    await page.evaluate(list => window.__seed(list), Object.values(S));
    await page.evaluate(() => { location.hash = 'report'; }); await page.evaluate(() => { location.hash = 'log'; });
    // the three reports sent 26 hours ago and never looked up are due: the app looks them up by time and place itself
    await page.waitForFunction(() => ['fuL1', 'fuL2', 'fuL3'].every(id => ((store.get(id).follow || {}).checks || []).length === 1), null, { timeout: 20000 }).catch(() => {});

    await step('look-up by time and place, one candidate: a possible match, said as such', async () => {
      assert.ok(cityAsked.some(u => /within_circle\(location,40\.72460,/.test(u) && /complaint_type='Illegal Parking' AND created_date between/.test(u)), 'the search is by place and time, any descriptor');
      await openReport(page, 'fuL1'); const t = await panelText(page, 'fuL1');
      assert.equal(await stateOf(page, 'fuL1'), 'open');
      const says = `Possible match, not confirmed: city row 61230001 is the only illegal-parking complaint the city logged within 150 m ${windowSays(S.L1.sentAt)}, 3 minutes after you sent it, `;
      assert.ok(plainSpaces(t).includes(says), `the panel does not say: ${says}\n${t.slice(0, 600)}`); assert.match(plainSpaces(t).split(says)[1], /^\d m away\./);
      // a match by time and place is a warning, never a tick, and says whose it may be
      assert.match(t, /so it cannot be certain\. It may be someone else's complaint about the same place\./);
      assert.equal(await page.locator('[data-fu-panel="fuL1"] ul.checks li.ok:has-text("Possible match")').count(), 0); assert.equal(await page.locator('[data-fu-panel="fuL1"] ul.checks li.warn:has-text("Possible match")').count(), 1);
      assert.ok(cityAsked.some(u => /within_circle\(location,40\.72460,/.test(u) && /\$order=created_date&\$limit=50/.test(u)), '50 rows asked for, earliest first');
      assert.doesNotMatch(t, /officer (came|did not come)/i);
      assert.equal(await page.locator(`${card('fuL1')} a.btn:has-text("Check status on 311")`).getAttribute('href'), 'https://portal.311.nyc.gov/check-status/', 'a 311 number: its status can be checked');
      await shot(page, 'lookup-one', card('fuL1'));
    });
    await step('look-up, several candidates: the rider compares on 311\'s status page and picks', async () => {
      await openReport(page, 'fuL2'); assert.equal(await stateOf(page, 'fuL2'), 'ambiguous');
      const t = await panelText(page, 'fuL2'); assert.match(t, /The city logged 2 illegal-parking complaints within 150 m of here/);
      assert.equal(await page.locator('[data-fu-panel="fuL2"] .fu-cand').count(), 2);
      // each candidate's closing in the city's words, quoted short; never the app's label as if NYPD wrote it
      assert.match(t, /closed \w{3} \w{3} \d+, \d+:\d\d [AP]M as "observed no criminal violation upon their arrival"\./);
      assert.doesNotMatch(t, /Gone when police came|"Police saw no criminal violation"/i);
      assert.equal(await page.getAttribute('[data-fu-panel="fuL2"] a[href*="check-status"]', 'href'), 'https://portal.311.nyc.gov/check-status/');
      await shot(page, 'lookup-several', card('fuL2'));
      await page.click('[data-fu="pick"][data-id="fuL2"][data-key="61230003"]');
      await page.waitForFunction(() => store.get('fuL2').city && store.get('fuL2').city.match === 'rider');
      await openReport(page, 'fuL2'); assert.match(await panelText(page, 'fuL2'), /City row 61230003: you said this is yours\./);
      assert.equal(await page.evaluate(() => store.get('fuL2').outcome), 'Police saw no criminal violation', 'the pick filled in "What happened"');
      await shot(page, 'lookup-picked', card('fuL2'));
      // a wrong pick is taken back: the choices come back, and "What happened" is as it was
      await page.click('[data-fu="unpick"][data-id="fuL2"]');
      await page.waitForFunction(() => !store.get('fuL2').city);
      await openReport(page, 'fuL2'); assert.equal(await stateOf(page, 'fuL2'), 'ambiguous');
      assert.equal(await page.locator('[data-fu-panel="fuL2"] .fu-cand').count(), 2);
      assert.equal(await page.evaluate(() => store.get('fuL2').outcome), 'Waiting');
      await shot(page, 'lookup-unpicked', card('fuL2'));
      await page.click('[data-fu="pick"][data-id="fuL2"][data-key="61230003"]'); await page.waitForFunction(() => store.get('fuL2').city && store.get('fuL2').city.match === 'rider');
    });
    await step('look-up, no candidate: not in the city\'s data yet, and when the app looks again', async () => {
      await openReport(page, 'fuL3'); assert.equal(await stateOf(page, 'fuL3'), 'not-yet');
      assert.match(await panelText(page, 'fuL3'), /Not in the city's data when looked at .+\. The data is refreshed once a day and runs about a day behind \(how far behind has not been measured\): the app looks again after /);
      await shot(page, 'lookup-none', card('fuL3'));
    });
    await step('a rider who never got a 311 number: never told to compare with one, and can still pick', async () => {
      await openReport(page, 'fuNR'); assert.equal(await stateOf(page, 'fuNR'), 'ambiguous');
      const t = await panelText(page, 'fuNR');
      assert.doesNotMatch(t, /your 311 number|Look up your 311/i);
      assert.match(t, /There is no 311 number on this report: compare the time, address and type below with what you sent, and pick one only if you are sure\. If none is yours, pick none of them\./);
      assert.match(await page.locator('[data-fu-panel="fuNR"] [data-fu-how]').innerText(), /^No 311 number on this report: compare the time, address and type with what you sent\./);
      assert.equal(await page.locator(`${card('fuNR')} a.btn:has-text("Check status on 311")`).count(), 0, 'no 311 number: no button to check one');
      await shot(page, 'no-number-several', card('fuNR'));
      await page.click('[data-fu="pick"][data-id="fuNR"][data-key="61230016"]'); await page.waitForFunction(() => store.get('fuNR').city && store.get('fuNR').city.match === 'rider');
      await openReport(page, 'fuNR'); assert.match(await panelText(page, 'fuNR'), /City row 61230016: you said this is yours\./);
    });
    await step('the wait before 20 hours: the app says when it first looks, and gives no delay as a fact', async () => {
      await openReport(page, 'fuW'); assert.equal(await stateOf(page, 'fuW'), 'wait-city');
      const t = await panelText(page, 'fuW');
      assert.match(t, /Waiting for the city's data/);
      assert.match(t, /Sent 3 hours ago\. The city's data is refreshed once a day and runs about a day behind; how long a complaint takes to appear in it has not been measured\. The app first looks after \w{3} \w{3} \d+, \d+:\d\d [AP]M: open My reports after that and it looks it up\./);
      assert.doesNotMatch(t, /cannot be there|publishes complaints/);
      assert.equal(await page.locator('[data-fu="check"][data-id="fuW"]').count(), 0, 'no look-up before the city can have it');
      assert.match(t, /The city's data shows NYPD's closing later \(about a day, seen once, not measured\)\. A photo, or "It's gone", from this spot now counts if it turns out to be after the closing and within 3 hours of it; one before the closing makes no record by itself\. Of NYPD's closings with no ticket, 35% were entered within an hour of 311 logging the complaint, 57% within 2 hours and 69% within 3 \(complaints logged December 2025 to November 2026\)\./);
      // the look buttons come straight after the sentences, before anything else
      assert.ok(await page.evaluate(() => { const p = document.querySelector('[data-fu-panel="fuW"]'), l = p.querySelector('ul.checks'), b = p.querySelector('[data-fu="photo"]'); return !!(l.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) && l.nextElementSibling.contains(b); }), 'photo button right after the lines');
      await shot(page, 'wait-20h', card('fuW'));
    });
    await step('"311 told me it\'s closed" with words the app cannot sort and no kind chosen: saved as "Other", no record', async () => {
      await openReport(page, 'fuW'); await page.click('[data-fu="closed311"][data-id="fuW"]'); await page.waitForSelector('#fu-cl-at');
      await page.fill('#fu-cl-at', ny(Date.now() - 20 * M).slice(0, 16)); await page.fill('#fu-cl-text', 'Your service request has been updated. Thank you for contacting 311.');
      await page.click('[data-fu="closed311-save"][data-id="fuW"]');
      await page.waitForFunction(() => (store.get('fuW').follow || {}).riderClosed);
      assert.equal(await page.evaluate(() => store.get('fuW').follow.riderClosed.result), 'Other', 'never the first entry of the list');
      await openReport(page, 'fuW'); assert.equal(await stateOf(page, 'fuW'), 'closed-unclear');
      const t = await panelText(page, 'fuW'); assert.match(t, /Closed: Other/); assert.doesNotMatch(t, /criminal violation/i);
      assert.equal(await page.locator('[data-fu="record"][data-id="fuW"]').count(), 0, 'no record from "Other"');
    });
    await step('"Not found in the city\'s data": two days, the last 79 hours on, nothing of any kind within 150 m', async () => {
      await openReport(page, 'fuN'); assert.equal(await stateOf(page, 'fuN'), 'not-found');
      const t = await panelText(page, 'fuN');
      assert.match(t, /Not found in the city's data/); assert.doesNotMatch(t, /never published/); assert.match(t, /holds no illegal-parking complaint of any kind within 150 m of here in the 6 hours after you opened the text to 311\./); assert.match(t, /may be mistyped/);
      assert.equal(await page.locator('[data-open="fuN"] [data-fu-chip="not-found"]').innerText(), "Not found in the city's data");
      assert.ok(await page.locator('[data-open="fuN"] [data-fu-chip="not-found"]').count(), 'the chip in the list says so too');
      await shot(page, 'not-found', card('fuN'));
    });
    await step('a city row picked for one report is shown as taken on the other, not offered again, and can be moved there', async () => {
      await openReport(page, 'fuT1'); assert.equal(await stateOf(page, 'fuT1'), 'ambiguous');
      await page.click('[data-fu="pick"][data-id="fuT1"][data-key="61230031"]'); await page.waitForFunction(() => store.get('fuT1').city && store.get('fuT1').city.match === 'rider');
      await openReport(page, 'fuT2'); assert.equal(await stateOf(page, 'fuT2'), 'ambiguous');
      assert.match(await panelText(page, 'fuT2'), /City row 61230031 is picked for your report of .+, TST1234, so it is not offered here\. Move it here only if it is this report's\./);
      assert.equal(await page.locator('[data-fu="pick"][data-id="fuT2"][data-key="61230031"]').count(), 0, 'no "This one is mine" on a taken row');
      assert.match(await page.locator('[data-fu-panel="fuT2"] [data-fu-taken="61230031"]').innerText(), /Taken: you picked it for your report of .+, TST1234\./);
      assert.equal(await page.locator('[data-fu="pick"][data-id="fuT2"][data-key="61230032"]').count(), 1, 'the free row is still a choice');
      // the rule itself refuses it, whatever the screen offers
      assert.equal(await page.evaluate(() => TTFollow.choose(JSON.parse(JSON.stringify(store.get('fuT2'))), '61230031', store.all())), false);
      await shot(page, 'taken', card('fuT2'));
      await page.click('[data-fu="move"][data-id="fuT2"][data-key="61230031"]');
      await page.waitForFunction(() => store.get('fuT2').city && store.get('fuT2').city.match === 'rider' && !store.get('fuT1').city);
      assert.equal(await page.evaluate(() => store.get('fuT2').city.key), '61230031'); assert.equal(await page.evaluate(() => store.get('fuT1').outcome), 'Waiting');
      await openReport(page, 'fuT1'); assert.equal(await stateOf(page, 'fuT1'), 'ambiguous');
      assert.equal(await page.locator('[data-fu-panel="fuT1"] [data-fu-taken="61230031"]').count(), 1, 'and now it is taken on the first report');
    });
    await step('"I sent it" 30 hours after Messages was opened: the time is kept, the search does not move, and one line says so', async () => {
      await openReport(page, 'fuLT'); assert.equal(await stateOf(page, 'fuLT'), 'unconfirmed');
      const n = cityAsked.length;
      await page.click(`${card('fuLT')} [data-log="sent"][data-id="fuLT"]`);
      await page.waitForFunction(() => ((store.get('fuLT').follow || {}).checks || []).length === 1, null, { timeout: 20000 });
      const got = await page.evaluate(() => ({ said: store.get('fuLT').follow.saidSentAt, sent: store.get('fuLT').sentAt }));
      assert.ok(Math.abs(Date.parse(got.said) - Date.now()) < 2 * M, 'the time the rider said it was sent is kept'); assert.equal(got.sent, S.LT.sentAt, 'the opening time does not move');
      const u = cityAsked.slice(n).find(x => x.includes(`within_circle(location,${S.LT.lat.toFixed(5)},`)); assert.ok(u, 'the app looked it up by itself');
      const m = u.match(/created_date between '([^']+)' and '([^']+)'/);
      assert.equal(m[1], ny(Date.parse(S.LT.sentAt) - 15 * M).slice(0, 19), 'from 15 minutes before the text was opened');
      assert.equal(m[2], ny(Date.parse(S.LT.sentAt) + 6 * H).slice(0, 19), 'to 6 hours after the opening: a tap over 12 hours late does not widen it');
      // the stranger's row logged 28 hours after the opening is not this report's possible match
      await openReport(page, 'fuLT'); assert.equal(await stateOf(page, 'fuLT'), 'not-yet');
      const t = await panelText(page, 'fuLT');
      assert.match(t, /You told the app it was sent at .+, over 12 hours after you opened the text to 311: the search did not move\./); assert.doesNotMatch(t, /61230041|Possible match/);
      await shot(page, 'said-late', card('fuLT'));
    });
    await step('one row, two reports: the one that picks it holds it alone, "What happened" is filled in, Stats counts one ticket', async () => {
      const ticketed = async () => { await page.evaluate(() => { location.hash = 'stats'; }); await page.waitForSelector('#view-stats .tile'); const v = await page.evaluate(() => { const own = [...document.querySelectorAll('#view-stats .card')].find(c => c.querySelector('h3')?.textContent === 'Your reports'), t = [...own.querySelectorAll('.tile')].find(x => /ticketed/.test(x.textContent)); return t ? +t.querySelector('b').textContent : null; }); await page.evaluate(() => { location.hash = 'log'; }); return v; };
      const before = await ticketed(); assert.notEqual(before, null);
      await openReport(page, 'fuS1'); assert.match(await panelText(page, 'fuS1'), /City row 61230051 is also the match of your report of/, 'both matched automatically: said on both');
      await page.click('[data-fu="pick"][data-id="fuS1"][data-key="61230051"]'); await page.waitForFunction(() => store.get('fuS1').city.match === 'rider');
      await openReport(page, 'fuS1'); const t = await panelText(page, 'fuS1');
      assert.match(t, /City row 61230051: you said this is yours\./); assert.doesNotMatch(t, /also the match/);
      assert.equal(await page.evaluate(() => store.get('fuS1').outcome), 'Ticketed', 'the pick filled in "What happened"');
      await openReport(page, 'fuS2'); assert.equal(await stateOf(page, 'fuS2'), 'taken');
      assert.match(await panelText(page, 'fuS2'), /The app found one illegal-parking complaint within 150 m between .+, and no other\./);
      assert.equal(await page.evaluate(() => store.get('fuS2').outcome), 'Waiting');
      assert.equal(await ticketed(), before + 1, 'one closing, one ticket');
      await shot(page, 'taken-only-row', card('fuS2'));
    });
    await step('a busy spot: the search was cut off at 50 rows, 20 are listed, and the panel says so', async () => {
      await openReport(page, 'fuCP'); assert.equal(await stateOf(page, 'fuCP'), 'ambiguous');
      assert.match(await panelText(page, 'fuCP'), /The city returned 50 complaints, the most the app asks for: there may be more complaints here than the app looked at, and yours may be one of them\. 311's status page shows yours by its 311 number\./);
      assert.match(await panelText(page, 'fuCP'), /The city logged at least 50 illegal-parking complaints within 150 m of here between /);
      assert.equal(await page.locator('[data-fu-panel="fuCP"] .fu-cand').count(), 20);
      await shot(page, 'cut-off', card('fuCP'));
    });
    await step('logged but open: when 311 logged it, and what a photo now would show', async () => {
      await openReport(page, 'fuO'); assert.equal(await stateOf(page, 'fuO'), 'open');
      const t = await panelText(page, 'fuO'); assert.match(t, /NYPD had not closed it in the city's data as looked at [^.]+\./); assert.doesNotMatch(t, /about a day behind\.(?! )|runs about a day behind\./);
      assert.match(t, /A photo from the same spot now would show it 21 hours after 311 logged it\./);
      await shot(page, 'open', card('fuO'));
    });
    await step('closed with a ticket: nothing for a later photo to prove', async () => {
      await openReport(page, 'fuTK'); assert.equal(await stateOf(page, 'fuTK'), 'closed-done');
      assert.match(await panelText(page, 'fuTK'), /NYPD's closing says it acted \(ticketed\)\. Nothing for a later photo to prove\./);
      assert.equal(await page.locator('[data-fu="record"][data-id="fuTK"]').count(), 0);
      await shot(page, 'closed-ticket', card('fuTK'));
    });
    await step('closed as gone, no photo after it, and too late for one now', async () => {
      await openReport(page, 'fuNP'); assert.equal(await stateOf(page, 'fuNP'), 'need-photo');
      const t = await panelText(page, 'fuNP'); assert.match(t, /No look at the spot after the closing yet/); assert.match(t, /over 3 hours the car could have left and come back, so the app makes no record from it\./);
      assert.equal(await page.locator('[data-fu="photo"][data-id="fuNP"]').count(), 0, 'no photo offered when it could not count');
      await shot(page, 'gone-no-photo', card('fuNP'));
    });
    await step('closed as gone, a photo from before the closing: it shows the car before, not after', async () => {
      await openReport(page, 'fuPB'); assert.equal(await stateOf(page, 'fuPB'), 'photo-before');
      assert.match(await panelText(page, 'fuPB'), /shows the car 1 hour after you reported it, but NYPD closed it later, 2 hours after that photo\. It shows the car before the closing, not after it\./);
      await shot(page, 'photo-before', card('fuPB'));
    });
    await step('closed as gone, a photo too long after the closing', async () => {
      await openReport(page, 'fuPL'); assert.equal(await stateOf(page, 'fuPL'), 'late');
      assert.match(await panelText(page, 'fuPL'), /taken 4 hours 30 minutes after the closing\. It shows the spot then, not at the closing/);
      await shot(page, 'photo-too-late', card('fuPL'));
    });
    await step('closed as gone, a photo at another spot', async () => {
      await openReport(page, 'fuPS'); assert.equal(await stateOf(page, 'fuPS'), 'elsewhere');
      assert.match(await panelText(page, 'fuPS'), /was taken 89 m from where you reported the car; the same spot means within 15 m with these GPS readings\./);
      await shot(page, 'other-spot', card('fuPS'));
    });
    await step('closed as gone, another plate read in the later photo: no record', async () => {
      await openReport(page, 'fuPP'); assert.equal(await stateOf(page, 'fuPP'), 'other-plate');
      assert.match(await panelText(page, 'fuPP'), /the app read a different plate in it\. It may be another car or a misread, so the app makes no record from it\./);
      await shot(page, 'other-plate', card('fuPP'));
    });
    await step('a report saved by tt-v14 (a row found by 311 number, an old re-check): a possible match with "Not mine", until the rider picks it', async () => {
      await openReport(page, 'fuV14'); assert.equal(await stateOf(page, 'fuV14'), 'ready');
      const t = await panelText(page, 'fuV14');
      // the city's row key is never a 311 number: the app does not say the rider chose this row
      assert.doesNotMatch(t, /you said this is yours/); assert.match(t, /Possible match: closed, and still there/);
      assert.match(t, /Possible match, not confirmed: city row 61230014, which an older version of the app found by looking up your 311 number as the city's row key\. That key is not a 311 number, so it may be someone else's complaint, anywhere in the city\./);
      assert.equal(await page.locator('[data-fu="unpick"][data-id="fuV14"]').innerText(), 'Not mine');
      assert.equal(await page.evaluate(() => TTFollow.unsettledOutcome(store.get('fuV14'))), true, 'what tt-v14 wrote into "What happened" is not counted yet');
      // tt-v14 kept the app's label, not the city's words: said as such, never quoted, and in today's label
      assert.match(t, /\(the kind of closing that version recorded: police saw no criminal violation; the city's words were not kept by the older version of the app that looked it up\)\./); assert.doesNotMatch(t, /as ""|"Gone when police came"|"Police saw no criminal violation"/i); assert.match(t, /Your photo .+, 18 minutes after the closing, at the same spot \(3 m from the report\), the same plate read\./);
      // its "What happened" was saved as "Gone when police came": shown and offered as today's label, rewritten only on Save
      const shown = await page.evaluate(() => ({ chip: [...document.querySelectorAll('[data-open="fuV14"] .chip')].map(c => c.textContent), sel: document.querySelector('#e-out').value, opts: [...document.querySelectorAll('#e-out option')].map(o => o.textContent), page: document.querySelector('#view-log').innerText, stored: store.get('fuV14').outcome }));
      assert.ok(shown.chip.includes('Police saw no criminal violation'), JSON.stringify(shown.chip)); assert.equal(shown.sel, 'Police saw no criminal violation');
      assert.deepEqual(shown.opts, ['Waiting', 'Ticketed', 'Corrected, no ticket', 'Police saw no criminal violation', 'Police said no action needed', 'Other']);
      assert.doesNotMatch(shown.page, /gone when police came|moved along/i); assert.equal(shown.stored, 'Gone when police came', 'nothing stored is rewritten unasked');
      await shot(page, 'old-v14', card('fuV14'));
      await page.click('[data-log="save"][data-id="fuV14"]'); await page.waitForFunction(() => store.get('fuV14').outcome !== 'Gone when police came');
      assert.equal(await page.evaluate(() => store.get('fuV14').outcome), 'Police saw no criminal violation', "the rider's Save writes today's label");
      // the rider compares and picks it: from here on it is theirs
      await openReport(page, 'fuV14'); await page.click('[data-fu="pick"][data-id="fuV14"][data-key="61230014"]'); await page.waitForFunction(() => store.get('fuV14').city.match === 'rider');
      await openReport(page, 'fuV14'); assert.match(await panelText(page, 'fuV14'), /City row 61230014: you said this is yours\./);
      assert.equal(await page.evaluate(() => TTFollow.unsettledOutcome(store.get('fuV14'))), false);
    });

    // ---- the main story: 311 says closed, the rider passes again, takes the photo, makes the record ----
    await step('"311 told me it\'s closed": the rider\'s note, marked as theirs, a draft', async () => {
      await openReport(page, 'fuM'); assert.equal(await stateOf(page, 'fuM'), 'wait-city');
      await page.click('[data-fu="closed311"][data-id="fuM"]'); await page.waitForSelector('#fu-cl-at');
      // nothing is chosen for the rider: no time, "Choose..."; Save with nothing, or with only a time, is refused in words
      assert.equal(await page.inputValue('#fu-cl-at'), ''); assert.equal(await page.inputValue('#fu-cl-label'), '');
      assert.equal(await page.locator('#fu-cl-label option').first().innerText(), 'Choose...');
      await page.click('[data-fu="closed311-save"][data-id="fuM"]');
      assert.equal(await page.locator('#fu-cl-why').innerText(), FU.RIDER_CLOSED_WHY.time);
      await page.fill('#fu-cl-at', ny(RIDER_CLOSED).slice(0, 16)); await page.click('[data-fu="closed311-save"][data-id="fuM"]');
      assert.equal(await page.locator('#fu-cl-why').innerText(), "Choose what 311's message said, or paste its words.");
      assert.equal(await page.evaluate(() => !!(store.get('fuM').follow || {}).riderClosed), false, 'only a time: nothing saved');
      await page.selectOption('#fu-cl-label', 'Police saw no criminal violation');
      await shot(page, 'rider-closed-form', card('fuM'));
      await page.click('[data-fu="closed311-save"][data-id="fuM"]');
      await page.waitForFunction(() => (store.get('fuM').follow || {}).riderClosed);
      await openReport(page, 'fuM'); assert.equal(await stateOf(page, 'fuM'), 'need-photo');
      const t = await panelText(page, 'fuM'); assert.match(t, /You entered that 311 said it was closed .+ \(chosen from the app's list: police saw no criminal violation; 311's words were not entered\)\. The city has not published its closing yet, so anything made from this is a draft\./);
      assert.match(t, /A photo from the same spot now, 3\d minutes after the closing, would still count\./);
      await shot(page, 'rider-closed', card('fuM'));
    });
    await step('the offer on the Report screen: where, how long ago, one tap to the camera', async () => {
      await page.evaluate(() => { location.hash = 'report'; }); await ctx.setGeolocation({ ...POINT, accuracy: 8 }); // a fresh fix, as a phone moving along gets
      await page.waitForFunction(() => !document.querySelector('#fu-offer').hidden && /you reported a car here/.test(document.querySelector('#fu-offer').textContent), null, { timeout: 20000 });
      assert.match(await page.locator('#fu-offer').innerText(), /^Broadway, between Spring St and Broome St: you reported a car here 1 hour 1\d minutes ago\. Still there\?/);
      const box = await page.locator('#fu-offer [data-fu="photo"]').boundingBox(); assert.ok(box.height >= 44, `button ${box.height} px high`);
      const tall = (await page.locator('#fu-offer').boundingBox()).height; assert.ok(tall <= 110, `the offer is ${Math.round(tall)} px high`); notes.push(`${W}: the offer line is ${Math.round(tall)} px high`);
      assert.equal(await page.locator('#fu-offer [data-fu-when]').count(), 0, 'a closing is known (the rider\'s note): no guess about when it comes');
      // it comes and goes on a GPS fix, so it takes no room in the page: it lies inside the camera's picture, clear of
      // the zoom buttons, the chips and the start button, and the first violation button stays where it is
      const geo = await page.evaluate(() => {
        const el = document.querySelector('#fu-offer'), vf = document.querySelector('#vf'), top = () => Math.round(document.querySelector('#vgrid button').getBoundingClientRect().top);
        const box = x => { const q = x.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; };
        const shown = top(), o = box(el), v = box(vf);
        const others = [...document.querySelectorAll('#vf-tools button, #vf-overlay:not([hidden]) .vchip, #vf-start:not([hidden]) .btn')].filter(x => x.getBoundingClientRect().height > 0).map(x => ({ id: x.id || x.textContent, ...box(x) }));
        el.hidden = true; const gone = top(); TTFollowUI.offer(true); const back = top();
        return { shown, gone, back, visible: !el.hidden, inside: o.l >= v.l - 0.5 && o.r <= v.r + 0.5 && o.t >= v.t - 0.5 && o.b <= v.b + 0.5, hits: others.filter(q => q.l < o.r && q.r > o.l && q.t < o.b && q.b > o.t).map(q => q.id), checked: others.length };
      });
      assert.equal(geo.gone, geo.shown, `the first violation button is at ${geo.shown} px with the offer and ${geo.gone} px without it`);
      assert.equal(geo.back, geo.shown); assert.ok(geo.visible, 'the offer comes back');
      assert.ok(geo.inside, 'the offer lies inside the viewfinder'); assert.deepEqual(geo.hits, [], `the offer covers ${geo.hits.join(', ')}`);
      assert.ok(geo.checked >= 1, 'something on the viewfinder was checked against it');
      await shot(page, 'offer');
    });
    await page.waitForFunction(() => ocr.full, null, { timeout: 120000 }).catch(() => {});
    await step('the second photo through the file input: time from the camera, place from its GPS, plate read', async () => {
      const when = ny(Date.now()).slice(0, 19);
      const jpg = exifJpeg({ when, lat: POINT.latitude + 0.00003, lon: POINT.longitude, acc: 5 }, await jpegOf(page, 'TST1234', true));
      await page.evaluate(() => { window.__curbTest.look = null; });
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#fu-offer [data-fu="photo"]')]);
      await chooser.setFiles({ name: 'IMG_2001.jpg', mimeType: 'image/jpeg', buffer: jpg });
      await page.waitForFunction(() => window.__curbTest.look, null, { timeout: 60000 });
      const k = await page.evaluate(() => window.__curbTest.look.k);
      assert.equal(k.timeSource, 'exif'); assert.equal(k.locSource, 'exif'); assert.equal(k.acc, 5); assert.equal(k.seen, 'there'); assert.ok(k.photo.endsWith('#k1'));
      assert.equal(k.plate, 'TST1234', `the reader read "${k.plate}"`);
      assert.ok(k.clock && Math.abs(k.clock.offsetMs) < 3000 && k.clock.via, 'the phone clock was checked against this site: ' + JSON.stringify(k.clock));
      notes.push(`${W}: second photo plate read ${k.plate} (both readers sure: ${k.plateSure}); clock offset ${k.clock.offsetMs} ms, round trip ${k.clock.rttMs} ms`);
      await page.waitForFunction(() => document.querySelector('#fu-offer').hidden, null, { timeout: 10000 });
      await openReport(page, 'fuM'); assert.equal(await stateOf(page, 'fuM'), 'ready');
      assert.match(await panelText(page, 'fuM'), /Your photo .+, 3\d minutes after the closing, at the same spot \(\d m from the report\), the same plate read\./);
      await shot(page, 'second-photo', card('fuM'));
    });
    await step('a draft record: made from the rider\'s note, and says so first', async () => {
      // every line the dialog's status shows while it works: which photo, and that it can take a minute or two
      await page.evaluate(() => { const seen = window.__statuses = []; window.__statusMo = new MutationObserver(() => { const s = document.querySelector('#fu-rec-status'), t = s && s.textContent; if (t && seen[seen.length - 1] !== t) seen.push(t); }); window.__statusMo.observe(document.body, { subtree: true, childList: true, characterData: true }); });
      const job = await makeRecordFor(page, 'fuM');
      const sts = await page.evaluate(() => { window.__statusMo.disconnect(); return window.__statuses; });
      for (const want of [FU.coverStatus('read', 'first', 1, 2), FU.coverStatus('read', 'second', 2, 2), FU.coverStatus('cover', 'first', 1, 2), FU.coverStatus('cover', 'second', 2, 2)]) assert.ok(sts.includes(want), `"${want}" in ${JSON.stringify(sts)}`);
      assert.ok(sts.indexOf(FU.coverStatus('cover', 'first', 1, 2)) < sts.indexOf(FU.coverStatus('cover', 'second', 2, 2)), 'first, then second');
      assert.match(sts[sts.length - 1], /^Covered: /);
      assert.equal(job.fail, '', 'the detectors loaded'); notes.push(`${W}: record 1 (first ever in this page) ready ${job.times.ready} ms after the tap, detectors loaded in ${job.times.load} ms, first photo ${job.times.first} ms, second ${job.times.second} ms`);
      await shot(page, 'record-preview-draft');
      const r = await finishRecord(page);
      // no words pasted from 311's message: the headline quotes nothing (the rider's pick is the app's label, not 311's
      // words), and says it is a draft
      assert.match(r.facts.headline, /^Draft: the rider says 311 reported this complaint closed \(311's words were not entered\)\. A photo 3\d minutes later shows the car still parked at the spot\. The city has not published the closing yet\.$/);
      assert.match(r.text.split('\n')[1], /^DRAFT: the closing time was entered by the rider/);
      assert.equal(r.name.includes('draft'), true); assert.equal(r.textOnly, false);
      await saveRecord(page, 1); await shot(page, 'record-made-draft');
      await closeModal(page);
    });
    await step('the city\'s closing arrives and replaces the rider\'s, with a note of the difference', async () => {
      const r = S.M; cityRows.set(r.lat.toFixed(5), [rowFor(r, { key: '61230020', closed: RIDER_CLOSED + 7 * M + 20e3 })]);
      await openReport(page, 'fuM'); await page.click('[data-fu="check"][data-id="fuM"]');
      await page.waitForFunction(() => store.get('fuM').city && store.get('fuM').city.closed);
      await openReport(page, 'fuM'); assert.equal(await stateOf(page, 'fuM'), 'ready');
      const t = await panelText(page, 'fuM');
      assert.match(t, /NYPD closed it .+, 4[34] minutes after 311 logged it, as "observed no criminal violation upon their arrival"\./);
      assert.doesNotMatch(t, /"Gone when police came"|half within/i);
      assert.match(t, /You entered .+ from 311's message; the city's record says .+, 7 minutes later\. The city's time is used\./);
      assert.match(t, /Possible match, not confirmed: city row 61230020 is the only illegal-parking complaint/);
      // found by time and place, not picked: title, chip and summary say "possible match", and none is red
      assert.equal(await page.locator('[data-fu-panel="fuM"] .fu-title').innerText(), 'Possible match: closed, and still there');
      assert.equal(await page.locator('[data-fu-panel="fuM"] .fu-title.bad').count(), 0);
      assert.equal(await page.locator('[data-open="fuM"] [data-fu-chip="ready"]').innerText(), 'Possible match: closed, still there');
      assert.match(await page.locator('#fu-sum').innerText(), /1 possible match \(a city row found by time and place, not yet picked as yours\): closed by NYPD with no ticket/);
      // the record made from the rider's note is said to be out of date, not shown as the finished record
      assert.match(await page.locator('[data-fu-panel="fuM"] [data-fu-stale]').innerText(), /is out of date: it was a draft from your note of 311's message, and the city has now published its own closing\. Make it again before you share it\./);
      assert.equal(await page.locator('[data-fu="record"][data-id="fuM"]').innerText(), 'Make the record again');
      await page.waitForFunction(() => (store.get('fuM').follow || {}).ctx, null, { timeout: 15000 });
      await openReport(page, 'fuM'); const t2 = await panelText(page, 'fuM');
      assert.match(t2, /closed 1,000 "Blocked Bike Lane" complaints: 41% within 5 minutes of 311 logging them/);
      assert.match(t2, /entered within 60 seconds of 3 other illegal-parking complaints in the same precinct, at 3 addresses up to [\d.]+ (m|km) from this one\. For comparison, of NYPD's closings with no ticket of the kinds of complaint this app sends, logged December 2025 to November 2026, about 15 in 100 had two or more others entered within 60 seconds in their precinct\. \(NYC Open Data\)/);
      await shot(page, 'city-replaces-draft', card('fuM'));
    });
    await step('the record made: its strength with every reason, the three lines, and a rider\'s cover added and undone', async () => {
      const job = await makeRecordFor(page, 'fuM'); assert.equal(job.fail, '');
      notes.push(`${W}: record 2 (worker started again, files from the cache) ready ${job.times.ready} ms, detectors loaded in ${job.times.load} ms`);
      const grade = await page.locator('#fu-rec-grade').innerText(), reasons = await page.locator('#fu-rec-reasons li').allInnerTexts(), lines = await page.locator('#fu-rec-lines').innerText();
      // a match by time and place only, not picked: never "strong", and the line says what would settle it
      assert.match(grade, /^Strength: (fair|weak)$/); assert.ok(reasons.length >= 6, reasons.join(' | '));
      assert.ok(reasons.some(x => /Matched by time and place only, so it may be someone else's complaint about the same place: it is settled when you compare it with your 311 number on 311's status page and tap "This one is mine"\./.test(x)), reasons.join(' | '));
      assert.ok(reasons.some(x => /only illegal-parking complaint/.test(x)) && reasons.some(x => /Second photo \d+ m from the report's point/.test(x)) && reasons.some(x => /clock was checked against a web server/.test(x)), reasons.join(' | '));
      assert.match(lines, /^Shows: city row 61230020 closed by NYPD/); assert.match(lines, /Rests on: the city's public row \(NYC Open Data, 311 Service Requests, unique key 61230020\)/);
      assert.match(lines, /Does not show: whether or when an officer came; whether the car left and came back/);
      // the rider covers a part of the car by hand, takes it back, and covers it again
      const cv = page.locator('canvas[data-fu-slot="second"]'); await cv.scrollIntoViewIfNeeded(); const b = await cv.boundingBox();
      const drag = async () => { const k = b.width / job.sizes.second.w; await page.mouse.move(b.x + DRAG[0] * k, b.y + DRAG[1] * k); await page.mouse.down(); await page.mouse.move(b.x + DRAG[2] * k, b.y + DRAG[3] * k, { steps: 6 }); await page.mouse.up(); };
      const riders = () => page.evaluate(() => window.__curbTest.recordJob.covers.second.filter(c => c.by === 'rider').length);
      await drag(); assert.equal(await riders(), 1); assert.match(await page.locator('#fu-rec-count').innerText(), /second photo \d+ by the app \+ 1 by you/);
      await page.click('[data-fu="rec-undo"]'); assert.equal(await riders(), 0, 'undo removes only the rider\'s cover');
      assert.ok((await page.evaluate(() => window.__curbTest.recordJob.covers.second.filter(c => c.by === 'auto').length)) >= 2, 'the automatic covers stay');
      await page.locator('canvas[data-fu-slot="second"]').scrollIntoViewIfNeeded(); Object.assign(b, await page.locator('canvas[data-fu-slot="second"]').boundingBox());
      await drag(); assert.equal(await riders(), 1);
      await shot(page, 'record-preview');
      // each photo's label comes before its picture: at 375 px they stack, and a label under its picture would read as
      // the heading of the next one
      const labels = await page.evaluate(() => [...document.querySelectorAll('.fu-pic')].map(p => { const l = p.querySelector('.fu-pic-label'), c = p.querySelector('canvas'); return { text: l && l.textContent, above: !!(l && c) && l.getBoundingClientRect().bottom <= c.getBoundingClientRect().top + 1 }; }));
      assert.deepEqual(labels, [{ text: 'First photo, when reported', above: true }, { text: 'Second photo, after the closing', above: true }]);
      // the warning above the pictures: the measured misses in plain words, not small print
      const warn = page.locator('#fu-rec-warn');
      assert.equal((await warn.innerText()).replace(/\s+/g, ' '), "The app sometimes does not cover a face behind a windshield or a window, and it can miss a plate. In its test photos 5 of 21 such faces stayed visible, while 2 of 307 other faces did (some of those photos were used to tune it). Before you share, look at the car's windshield and windows and cover any face you see. On 30 street photos it had never seen, counted by someone who did not build it, it left 2 of 69 faces at least partly visible (both in shadow behind glass). It covered all 67 plates in daylight test photos where the plate was the main subject, the photos its plate detector was chosen on. Dark or rainy photos, and phone photos, were never measured. Check both pictures yourself. Tap a picture to see it full size. Drag across anything the app missed to cover it.");
      assert.ok(await page.evaluate(() => { const w = document.querySelector('#fu-rec-warn'), c = document.querySelector('canvas[data-fu-slot]'); return parseFloat(getComputedStyle(w).fontSize) >= 14 && (w.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'the warning is above the pictures, at 14 px or more');
      // Close can be reached from the bottom of the dialog
      await toBottom(page); assert.ok(await inView(page, '[data-fu="rec-close"]'), 'Close in view at the bottom of the dialog');
      // made before the tick: Share is off and says why; the picture does not say the covers were checked
      assert.equal(await page.isChecked('#fu-rec-ok'), false);
      let r = await finishRecord(page);
      assert.equal(await shareOff(page), true, 'Share off before the tick'); assert.ok(await page.locator('#fu-rec-sharewhy').isVisible());
      assert.ok(await inView(page, '[data-fu="rec-share"]'), 'the Share button is in view once the record is made');
      assert.match(r.facts.footer, /covered by the app; the person who made it has not checked the covers/);
      // ticked: the picture is made again, says who checked, and Share is on
      await tick(page); r = await page.evaluate(() => ({ footer: window.__curbTest.record.facts.footer, text: window.__curbTest.record.text }));
      assert.equal(await shareOff(page), false, 'Share on after the tick'); assert.equal(await page.locator('#fu-rec-sharewhy').isVisible(), false);
      assert.match(r.footer, /covered by the app and checked by the person who made it/); assert.match(r.text, /checked by the person who made it/);
      // a new cover clears the tick and the record made before it; so does an undo
      const cv2 = page.locator('canvas[data-fu-slot="first"]'); await cv2.scrollIntoViewIfNeeded(); const b2 = await cv2.boundingBox();
      await page.mouse.move(b2.x + 20, b2.y + 20); await page.mouse.down(); await page.mouse.move(b2.x + 60, b2.y + 50, { steps: 5 }); await page.mouse.up();
      assert.equal(await page.isChecked('#fu-rec-ok'), false, 'a new cover clears the tick'); assert.equal(await page.locator('[data-fu="rec-share"]').count(), 0, 'and the record made before it');
      await page.check('#fu-rec-ok'); // ticked with no record made: nothing is made until Make
      await page.click('[data-fu="rec-undo"]'); assert.equal(await page.isChecked('#fu-rec-ok'), false, 'an undo clears the tick');
      assert.equal(await riders(), 1, 'the undo took back only the new cover');
      r = await finishRecord(page); assert.equal(await shareOff(page), true);
      await tick(page); assert.equal(await shareOff(page), false);
      // unticked: Share is off at once, before the picture is made again; and it stays off when the picture made
      // again fails its metadata check
      await page.evaluate(() => { window.__exifFree = TTRecord.exifFree; TTRecord.exifFree = () => false; });
      assert.equal(await page.evaluate(() => { document.querySelector('#fu-rec-ok').click(); return document.querySelector('[data-fu="rec-share"]').disabled; }), true, 'Share off at once on untick');
      await page.waitForFunction(() => /carrying metadata/.test(document.querySelector('#fu-rec-status').textContent), null, { timeout: 30000 });
      assert.equal(await shareOff(page), true, 'still off after the failed remake');
      await page.evaluate(() => { TTRecord.exifFree = window.__exifFree; });
      await tick(page); assert.equal(await shareOff(page), false);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-fu="rec-share"]')]);
      assert.match(dl.suggestedFilename(), /^tattletale-record-61230020-\d{8}-\d{4}\.jpg$/, 'Share saves the record once ticked');
      r = await page.evaluate(() => { const x = window.__curbTest.record; return { times: x.times, size: x.size, plan: x.plan, facts: { grade: x.facts.grade } }; });
      notes.push(`${W}: record 2 made in ${r.times.make} ms: ${r.size} bytes, ${r.plan.width} x ${r.plan.height} px, grade ${r.facts.grade}`);
      await page.locator('#fu-rec-img').scrollIntoViewIfNeeded(); await shot(page, 'record-made');
      await page.locator('[data-fu="rec-share"]').scrollIntoViewIfNeeded(); await shot(page, 'record-made-share');
      await saveRecord(page, 2);
    });
    await step('the exported picture: plate, painted face and the rider\'s area covered, caption strip gone, nothing identifying in the text', async () => {
      const job = await page.evaluate(() => window.__curbTest.recordJob), rec = await page.evaluate(() => ({ text: window.__curbTest.record.text, facts: window.__curbTest.record.facts }));
      for (const s of ['first', 'second']) { assert.equal(job.sizes[s].h, 1200, `${s}: the picture's own height`); assert.equal(job.sizes[s].stored.h, 1200 + 54, `${s}: stored with its 54-row caption strip`); }
      const px = await recordPixels(page, [['plate1', 'first', PLATE], ['plate2', 'second', PLATE], ['face', 'second', FACE_INNER], ['rider', 'second', DRAG], ['open', 'second', [20, 20, 180, 200]], ['bottom', 'second', [0, 1170, 1200, 1200]]]);
      assert.ok(px.plate1.max < 60, 'first photo plate covered: ' + JSON.stringify(px.plate1));
      assert.ok(px.plate2.max < 60, 'second photo plate covered: ' + JSON.stringify(px.plate2));
      assert.ok(px.face.max < 60, 'painted face covered: ' + JSON.stringify(px.face));
      assert.ok(px.rider.max < 60, 'the rider\'s cover: ' + JSON.stringify(px.rider));
      assert.ok(px.open.mean > 90 && px.open.mean < 135, 'the rest of the photo is there (the grey street): ' + JSON.stringify(px.open));
      assert.ok(px.bottom.mean > 90, 'the photo ends with the street, not the black caption strip: ' + JSON.stringify(px.bottom));
      const P = (await page.evaluate(() => window.__curbTest.record.plan)).photos.second; assert.ok(Math.abs(P.w / P.h - 1600 / 1200) < 0.01, `shown at the picture's own shape ${P.w}x${P.h}`);
      const all = rec.text + JSON.stringify(rec.facts);
      for (const bad of ['TST1234', '311-12345678', '12345678', '40.722', '-73.998', '520 BROADWAY', '520 Broadway']) assert.ok(!all.includes(bad), `no "${bad}" in the record's text`);
      assert.match(rec.text, /Look it up: NYC Open Data, 311 Service Requests, unique key 61230020 \(a possible match by time and place\)\./);
      const bytes = await recordBytes(page); assert.equal(REC.exifFree(bytes), true, 'no EXIF, XMP, IPTC or comment in the file');
      notes.push(`${W}: covers on the record: ${JSON.stringify(Object.fromEntries(Object.entries(job.covers).map(([k, v]) => [k, v.map(c => `${c.kind}:${Math.round(c.x2 - c.x1)}x${Math.round(c.y2 - c.y1)}`)])))}`);
    });
    await step('a tap on a preview opens it full size: moved around with a finger, a tap there covers, Back returns', async () => {
      const before = await page.evaluate(() => window.__curbTest.recordJob.covers.first.filter(c => c.by === 'rider').length);
      await page.locator('canvas[data-fu-slot="first"]').scrollIntoViewIfNeeded(); await page.locator('canvas[data-fu-slot="first"]').click();
      await page.waitForSelector('#fu-zoom'); const z = await page.evaluate(() => window.__curbTest.zoom);
      assert.equal(z.slot, 'first'); assert.ok(z.cssW >= z.w && z.cssW >= 2 * z.viewW, `full size: ${JSON.stringify(z)}`);
      assert.equal(await page.evaluate(() => window.__curbTest.recordJob.covers.first.filter(c => c.by === 'rider').length), before, 'a tap on the preview is not a cover');
      const moved = await page.evaluate(() => { const p = document.querySelector('#fu-zoom .pan'); p.scrollLeft = 700; p.scrollTop = 200; return [p.scrollLeft, p.scrollTop, getComputedStyle(p).touchAction]; });
      assert.ok(moved[0] > 0 && moved[1] > 0, 'it can be moved around: ' + moved); assert.match(moved[2], /manipulation|pan-x pan-y/, "a finger moves the picture, not the page");
      assert.ok(await inView(page, '[data-fu="zoom-close"]'), 'Back stays in view');
      await shot(page, 'record-zoom');
      const zb = await page.locator('#fu-zoom canvas').boundingBox(), zk = zb.width / z.w; // a tap where the finger moved to
      await page.mouse.click(zb.x + 900 * zk, zb.y + 500 * zk);
      assert.equal(await page.evaluate(() => window.__curbTest.zoom.riders), before + 1, 'a tap at full size covers');
      const c = await page.evaluate(() => window.__curbTest.recordJob.covers.first.filter(c => c.by === 'rider').pop());
      assert.ok(c.x1 < 900 && c.x2 > 900 && c.y1 < 500 && c.y2 > 500 && c.x2 - c.x1 >= 40, 'centred where tapped: ' + JSON.stringify(c));
      await page.click('#fu-zoom [data-fu="rec-undo"]'); assert.equal(await page.evaluate(() => window.__curbTest.zoom.riders), before);
      await page.click('[data-fu="zoom-close"]'); assert.equal(await page.locator('#fu-zoom').count(), 0);
      assert.equal(await page.isChecked('#fu-rec-ok'), false, 'the covers changed: the tick is cleared');
    });
    await step('the rider picks the row and turns on the 311 number: the record says so', async () => {
      await closeModal(page); await openReport(page, 'fuM');
      await openReport(page, 'fuM'); assert.equal(await page.locator('[data-fu-panel="fuM"] [data-fu-stale]').count(), 0, 'made from the city\'s closing: not out of date');
      await page.click('[data-fu="pick"][data-id="fuM"][data-key="61230020"]'); await page.waitForFunction(() => store.get('fuM').city.match === 'rider');
      await openReport(page, 'fuM'); assert.match(await page.locator('[data-fu-panel="fuM"] [data-fu-stale]').innerText(), /the city's closing, or the city row it rests on, has changed since/);
      // picked: settled, said without doubt
      assert.equal(await page.locator('[data-fu-panel="fuM"] .fu-title.bad').innerText(), 'Closed, and still there');
      assert.equal(await page.locator('[data-open="fuM"] [data-fu-chip="ready"]').innerText(), 'Closed, and still there');
      assert.doesNotMatch(await page.locator('#fu-sum').innerText(), /possible match/);
      await makeRecordFor(page, 'fuM');
      const pickedGrade = await page.locator('#fu-rec-grade').innerText(), pickedReasons = await page.locator('#fu-rec-reasons li').allInnerTexts();
      assert.ok(pickedReasons.some(x => /^✓\s*You picked this city row as yours\.$/.test(x)), pickedReasons.join(' | ')); assert.ok(!pickedReasons.some(x => /Matched by time and place only/.test(x)));
      notes.push(`${W}: after the pick the record's grade is ${pickedGrade}`);
      assert.equal(await page.evaluate(() => window.__curbTest.recordJob.covers.second.filter(c => c.by === 'rider').length), 1, 'the rider\'s cover was kept on the report');
      await page.check('#fu-rec-ref'); const r = await finishRecord(page);
      assert.match(r.facts.headline, /^NYPD closed this complaint as "observed no criminal violation upon their arrival"\. The closing does not say the car had gone; a photo 2\d minutes later shows the car still parked at the spot\.$/);
      assert.match(r.facts.shows, /as "observed no criminal violation upon their arrival", and a photo 2\d minutes later of a car still parked at the same spot, with the same plate read\.$/);
      assert.doesNotMatch(r.text, /at odds|gone when police came|"no violation observed/i);
      assert.match(r.text, /Rider's 311 number: 311-12345678\./); assert.match(r.facts.notShown, /the rider chose it after comparing/);
      await saveRecord(page, 3); await closeModal(page);
    });
    await step('a plate the app read but cannot find now: that photo is out with the reason, until the rider covers it in this dialog', async () => {
      const r = base('fuNF', 15, 2); r.rechecks = [look(r, -0.2)]; const rows = [rowFor(r, { key: '61230040', closed: T0 - 40 * M })];
      await page.evaluate(list => window.__seed(list), [{ ...r, _photo: { plate: 'TST1234' }, _photo2: { plate: 'TST1234', noPlate: true }, _rows: rows, _at: iso(T0 - 0.1 * H) }]);
      await openReport(page, 'fuNF'); assert.equal(await stateOf(page, 'fuNF'), 'ready');
      let job = await makeRecordFor(page, 'fuNF'); assert.equal(job.fail, '');
      // the reader finds no plate in the second photo this time: out, the reason on screen, and the two ways back
      assert.deepEqual(job.gates.second, { in: false, why: 'unchecked', on: 'unread', note: FU.GATE_WHY.unread }, JSON.stringify([job.reads.second, job.covers.second]));
      assert.equal(job.gates.first.in, true); assert.equal(job.gates.first.on, 'box', 'the first photo: the cover is tested where the reader read its plate');
      assert.equal(await page.locator('[data-fu-note="second"]').innerText(), FU.GATE_WHY.unread); assert.equal(await page.locator('[data-fu-note="first"]').count(), 0);
      assert.equal(await page.locator('[data-fu-out="second"]').innerText(), `Left out: the app could not check that the plate in this photo is covered. ${FU.UNCHECKED_BACK}`);
      assert.equal(await page.locator('[data-fu="rec-noplate"][data-slot="second"]').innerText(), 'No plate shows in this photo');
      assert.equal(await page.locator('[data-fu-out="first"]').count(), 0); assert.equal(await page.locator('[data-fu="rec-noplate"][data-slot="first"]').count(), 0);
      await page.locator('[data-fu-out="second"]').scrollIntoViewIfNeeded(); await shot(page, 'record-plate-not-found');
      let out = await finishRecord(page);
      assert.ok(out.plan.photos.first && !out.plan.photos.second, 'only the first photo is drawn: ' + JSON.stringify(out.plan.photos));
      assert.equal(out.facts.coverNote, 'The second photo is left out: the app could not check that its plate is covered.');
      assert.ok(out.facts.reasons.some(x => x.code === 'photo-left-out'), JSON.stringify(out.facts.reasons));
      // way back 1: a cover the rider draws on that photo now
      const cv = page.locator('canvas[data-fu-slot="second"]'); await cv.scrollIntoViewIfNeeded(); const b = await cv.boundingBox(), k = b.width / job.sizes.second.w;
      // a cover narrower than a plate (20 px of the picture, widened to the drag floor of W / 60) does not bring it back
      await page.mouse.move(b.x + 100 * k, b.y + 100 * k); await page.mouse.down(); await page.mouse.move(b.x + 120 * k, b.y + 300 * k, { steps: 6 }); await page.mouse.up();
      assert.deepEqual(await page.evaluate(() => window.__curbTest.recordJob.gates.second), { in: false, why: 'unchecked', on: 'unread', note: `${FU.GATE_WHY.unread} ${FU.SMALL_COVER}` });
      // the undo button is below the pictures: at 375 px the click scrolls the page, so the picture is found again
      await page.click('[data-fu="rec-undo"]'); await cv.scrollIntoViewIfNeeded(); Object.assign(b, await cv.boundingBox());
      await page.mouse.move(b.x + PLATE[0] * k, b.y + PLATE[1] * k); await page.mouse.down(); await page.mouse.move(b.x + PLATE[2] * k, b.y + PLATE[3] * k, { steps: 6 }); await page.mouse.up();
      assert.deepEqual(await page.evaluate(() => window.__curbTest.recordJob.gates.second), { in: true, why: '', on: 'unread', byRider: true, note: `${FU.GATE_WHY.unread} It is in because you drew a cover on it now: check that the plate is under it.` });
      assert.equal(await page.locator('[data-fu-out="second"]').count(), 0, 'the notice is gone');
      assert.match(await page.locator('[data-fu-note="second"]').innerText(), /check that the plate is under it\.$/);
      out = await finishRecord(page); assert.ok(out.plan.photos.second, 'the second photo is back in');
      assert.equal(out.facts.coverNote, 'The app could not check the plate cover in the second photo: the person who made it covered the plate by hand.');
      assert.ok(out.text.split('\n').includes(out.facts.coverNote), 'and in the text');
      assert.deepEqual(await page.evaluate(() => store.get('fuNF').follow.record.hand), { first: '', second: 'cover' });
      // a cover kept from that session does not count the next time: the photo is out again until the rider acts again
      await closeModal(page); await openReport(page, 'fuNF'); job = await makeRecordFor(page, 'fuNF');
      assert.equal(job.covers.second.filter(c => c.by === 'rider').length, 1, 'the cover was kept'); assert.equal(job.gates.second.in, false, 'but it does not put the photo back in');
      await closeModal(page);
    });
    await step('another car\'s plate covered is not enough; "No plate shows in this photo" is the other way back, and can be taken back', async () => {
      const r = base('fuOC', 17, 2); r.rechecks = [look(r, -0.2)]; const rows = [rowFor(r, { key: '61230041', closed: T0 - 40 * M })];
      // the second photo: the reported car with no plate showing, another car's plate beside it
      await page.evaluate(list => window.__seed(list), [{ ...r, _photo: { plate: 'TST1234' }, _photo2: { plate: 'TST1234', noPlate: true, other: 'TST9876' }, _rows: rows, _at: iso(T0 - 0.1 * H) }]);
      await openReport(page, 'fuOC'); const job = await makeRecordFor(page, 'fuOC'); assert.equal(job.fail, '');
      assert.ok(job.covers.second.some(c => c.by === 'auto' && (c.kind === 'plate' || c.kind === 'mixed') && meets(c, OTHER)), 'the other car\'s plate is covered: ' + JSON.stringify(job.covers.second));
      assert.equal(job.gates.second.in, false, 'and that does not let the photo in: ' + JSON.stringify([job.gates.second, job.reads.second]));
      assert.equal(job.gates.second.why, 'unchecked'); assert.ok(['other', 'unread'].includes(job.gates.second.on), job.gates.second.on);
      // way back 2: the rider says no plate shows
      await page.click('[data-fu="rec-noplate"][data-slot="second"]');
      let g = await page.evaluate(() => window.__curbTest.recordJob.gates.second);
      assert.equal(g.in, true); assert.equal(g.noPlate, true); assert.match(await page.locator('[data-fu-note="second"]').innerText(), /It is in because you said no plate shows in it\. The plate reader did not check this photo's plate: before you share, look again that no plate shows\.$/);
      await page.locator('[data-fu-pic="second"]').scrollIntoViewIfNeeded(); await shot(page, 'record-no-plate-said');
      const out = await finishRecord(page); assert.ok(out.plan.photos.second);
      assert.equal(out.facts.coverNote, 'The app could not check the plate cover in the second photo: the person who made it says no plate shows in the second photo.');
      assert.deepEqual(await page.evaluate(() => store.get('fuOC').follow.record.hand), { first: '', second: 'noplate' });
      // taken back: out again, and the record made before it is gone
      await page.click('[data-fu="rec-noplate"][data-slot="second"]');
      g = await page.evaluate(() => window.__curbTest.recordJob.gates.second); assert.equal(g.in, false);
      assert.equal(await page.locator('[data-fu="rec-share"]').count(), 0);
      await closeModal(page);
    });
    await step('"It\'s gone" in one tap: recorded, agrees with the closing, counted', async () => {
      await openReport(page, 'fuG'); assert.equal(await stateOf(page, 'fuG'), 'need-photo');
      await ctx.setGeolocation({ latitude: S.G.lat + 0.00003, longitude: S.G.lon, accuracy: 6 }); await page.waitForFunction(lat => here.lat === lat, S.G.lat + 0.00003); // standing at the spot
      await page.click('[data-fu="gone"][data-id="fuG"]'); await page.waitForFunction(() => (store.get('fuG').rechecks || []).length === 1, null, { timeout: 15000 });
      await openReport(page, 'fuG'); assert.equal(await stateOf(page, 'fuG'), 'gone-after');
      assert.match(await panelText(page, 'fuG'), /and the car was gone\. A record is made only from a photo of the car still there after the closing, so there is none to make\./);
      assert.match(await page.locator('#fu-sum').innerText(), /re-checks? within 3 hours after a closing: .*1 gone/);
      await shot(page, 'gone', card('fuG'));
      await ctx.setGeolocation({ ...POINT, accuracy: 8 });
    });
    await step('"Save my records as a file": rows with no plate, 311 number, name or GPS point, and it says the city key leads to the address', async () => {
      assert.match(await page.locator('[data-fu-rows-what]').innerText(), /^\d+ rows\. No plate, photo, name or 311 number, and no GPS point\. Each row holds the city's row key, and the city's public row for that key shows the address 311 gave the complaint\.$/);
      assert.doesNotMatch(await page.locator('#fu-sum').innerText(), /exact place/);
      await page.evaluate(() => { window.__curbTest.rows = null; });
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-fu="rows"]')]);
      const x = await page.evaluate(() => window.__curbTest.rows);
      assert.ok(!/exact place/.test(x.readme) && /that public row shows the address 311 gave the complaint/.test(x.readme), x.readme);
      assert.match(dl.suggestedFilename(), /^tattletale-records-\d{4}-\d\d-\d\d\.zip$/);
      assert.ok(x.rows.length >= 4, `${x.rows.length} rows`);
      const flat = JSON.stringify(x.rows) + x.csv;
      for (const bad of ['TST', '311-12345678', '12345678', '40.72', '-73.99', 'BROADWAY', 'Broadway', 'fuM', 'data:image']) assert.ok(!flat.includes(bad), `no "${bad}" in the rows`);
      const m = x.rows.find(r => r.city_key === '61230020'); assert.equal(m.match, 'rider'); assert.equal(m.record_made, true); assert.match(m.sha256_record, /^[0-9a-f]{64}$/); assert.match(m.sha256_photo2, /^[0-9a-f]{64}$/);
      assert.equal(m.event, 'nyc-311/erm2-nwe9/61230020');
      await shot(page, 'rows-saved', '#fu-sum');
    });
    await step('the offer can be put away for a report, and stays away', async () => {
      const d = base('fuD', 0, 2); d.lat = POINT.latitude; d.lon = POINT.longitude; await page.evaluate(list => window.__seed(list), [d]);
      await page.evaluate(() => { location.hash = 'report'; }); await ctx.setGeolocation({ ...POINT, accuracy: 7 });
      await page.waitForFunction(() => !document.querySelector('#fu-offer').hidden && document.querySelector('#fu-offer [data-id="fuD"]'), null, { timeout: 20000 });
      // no closing known, sent about 2 hours ago: the note beside the buttons, and the line grows no taller
      const noteOf = async () => ({ note: await page.locator('#fu-offer [data-fu-when]').innerText(), tall: Math.round((await page.locator('#fu-offer').boundingBox()).height) });
      const two = await noteOf(); assert.equal(two.note, "Now is often after NYPD's closing"); assert.ok(two.tall <= 110, `the offer with its note is ${two.tall} px high`);
      notes.push(`${W}: the offer with its note is ${two.tall} px high`);
      await page.click('#fu-offer [data-fu="dismiss"]');
      await page.waitForFunction(() => document.querySelector('#fu-offer').hidden && (store.get('fuD').follow || {}).dismissed);
      await page.evaluate(() => TTFollowUI.offer(true)); assert.equal(await page.evaluate(() => document.querySelector('#fu-offer').hidden), true);
      // sent 25 minutes ago: a look now usually comes before NYPD's closing
      const e = base('fuE', 0, 25 / 60); e.lat = POINT.latitude; e.lon = POINT.longitude; await page.evaluate(list => window.__seed(list), [e]);
      await page.evaluate(() => TTFollowUI.offer(true));
      await page.waitForFunction(() => !document.querySelector('#fu-offer').hidden && document.querySelector('#fu-offer [data-id="fuE"]'), null, { timeout: 20000 });
      assert.match(await page.locator('#fu-offer p').innerText(), /you reported a car here 2\d minutes ago\. Still there\?$/);
      const soon = await noteOf(); assert.equal(soon.note, "Now is usually before NYPD's closing"); assert.ok(soon.tall <= 110, `the offer with its note is ${soon.tall} px high`);
      await shot(page, 'offer-soon');
      await page.click('#fu-offer [data-fu="dismiss"]');
      await page.waitForFunction(() => document.querySelector('#fu-offer').hidden && (store.get('fuE').follow || {}).dismissed);
    });
    await step('offline, after one visit: the city\'s data with the day it was checked; a record still made, its photos covered', async () => {
      await page.evaluate(() => { location.hash = 'report'; });
      await page.waitForFunction(async () => !!(await (await caches.open('tt-models-1')).match(new URL('models/face-det.onnx', location.href).href)), null, { timeout: 20000 });
      await ctx.setOffline(true); await page.reload();
      await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && typeof TTFollowUI !== 'undefined', null, { timeout: 30000 });
      await addHelpers(page);
      await openReport(page, 'fuM');
      const t = await panelText(page, 'fuM'); assert.match(t, /Closed, and still there/); assert.match(t, /Offline\. This is the city's data as checked \w{3} \w{3} \d+\. Looking again needs a connection; photos and records still work\./);
      assert.equal(await page.locator('[data-fu="check"][data-id="fuM"]').count(), 0, 'no look-up offered (a ready report needs none)');
      await openReport(page, 'fuO'); assert.ok(await page.locator('[data-fu="check"][data-id="fuO"][disabled]').count(), 'look-up shown as needing a connection');
      await openReport(page, 'fuO'); await shot(page, 'offline', card('fuO'));
      await openReport(page, 'fuM'); const job = await makeRecordFor(page, 'fuM');
      assert.equal(job.fail, '', 'the detectors loaded from the phone with no signal'); notes.push(`${W}: record offline ready ${job.times.ready} ms, detectors loaded in ${job.times.load} ms`);
      const r = await finishRecord(page); assert.equal(r.textOnly, false);
      const px = await recordPixels(page, [['plate2', 'second', PLATE], ['face', 'second', FACE_INNER]]);
      assert.ok(px.plate2.max < 60 && px.face.max < 60, JSON.stringify(px));
      await saveRecord(page, 4); await closeModal(page);
      await ctx.setOffline(false);
    });
    await step('no uncaught page errors', async () => { assert.deepEqual(errors, []); });
    await ctx.close();

    // ======== the detectors cannot be loaded: a text-only record, and the reason on screen ========
    blockFace = true;
    const B = await phone(w, h, { serviceWorkers: 'block' }); current = B.page;
    await step('detectors blocked: a text-only record, the reason on screen, no photo in it', async () => {
      T0 = Date.now(); const r = base('fuB', 20, 2); r.rechecks = [look(r, -0.2)]; const rows = [rowFor(r, { key: '61230030', closed: T0 - 40 * M })];
      await B.page.evaluate(list => window.__seed(list), [{ ...r, _photo: { plate: 'TST5555' }, _photo2: { plate: 'TST5555' }, _rows: rows, _at: iso(T0 - 0.1 * H) }]);
      await openReport(B.page, 'fuB'); assert.equal(await stateOf(B.page, 'fuB'), 'ready');
      const job = await makeRecordFor(B.page, 'fuB'); assert.match(job.fail, /face-det\.onnx/, job.fail);
      assert.match(await B.page.locator('#fu-rec-fail').innerText(), /Plates and faces could not be covered on this phone \(.+\)\. No photo goes into this record: it is made of text only\./);
      assert.equal(await B.page.locator('canvas[data-fu-slot]').count(), 0, 'no preview of an uncovered photo');
      assert.equal(await B.page.locator('#fu-rec-grade').innerText(), 'Strength: weak');
      assert.ok((await B.page.locator('#fu-rec-reasons li').allInnerTexts()).some(x => /No photo is in this record: plates and faces could not be covered on this phone\./.test(x)));
      assert.match(await B.page.locator('#fu-rec-lines').innerText(), /\(the photo itself stays on the phone\)\./);
      await shot(B.page, 'detectors-blocked');
      assert.equal(await B.page.locator('#fu-rec-ok').count(), 0, 'a text-only record needs no tick');
      const out = await finishRecord(B.page);
      assert.equal(out.textOnly, true); assert.deepEqual(out.plan.photos, {}, 'no photo drawn into the record');
      assert.equal(await shareOff(B.page), false, 'and its Share is on');
      assert.match(out.text, /^Possible match: NYPD closed the complaint/); assert.ok(!out.text.includes('TST5555'));
      assert.match(JSON.stringify(out.facts), /A photo is left out: plates and faces could not be covered on this phone\./);
      await saveRecord(B.page, 5); await shot(B.page, 'detectors-blocked-made');
      assert.equal((await B.page.evaluate(() => store.get('fuB').follow.record)).textOnly, true);
    });
    await step('detectors blocked: no uncaught page errors', async () => { assert.deepEqual(B.errors, []); });
    await B.ctx.close(); blockFace = false;

    // ======== two cars, and the detectors miss the reported car's plate: the reader's own box is covered ========
    dropPlates = PLATE;
    const C = await phone(w, h, { serviceWorkers: 'block' }); current = C.page;
    await step('two cars, the detectors find only the other plate: the cover lands where the reader read the reported one', async () => {
      T0 = Date.now(); const r = base('fuTC', 21, 2); r.rechecks = [look(r, -0.2)]; const rows = [rowFor(r, { key: '61230050', closed: T0 - 40 * M })];
      await C.page.evaluate(list => window.__seed(list), [{ ...r, _photo: { plate: 'TST1234', other: 'TST9876' }, _photo2: { plate: 'TST1234', other: 'TST9876' }, _rows: rows, _at: iso(T0 - 0.1 * H) }]);
      await openReport(C.page, 'fuTC'); assert.equal(await stateOf(C.page, 'fuTC'), 'ready');
      const job = await makeRecordFor(C.page, 'fuTC'); assert.equal(job.fail, '');
      const iou = (a, q) => { const x = Math.min(a.x2, q[2]) - Math.max(a.x1, q[0]), y = Math.min(a.y2, q[3]) - Math.max(a.y1, q[1]); if (x <= 0 || y <= 0) return 0; return x * y / ((a.x2 - a.x1) * (a.y2 - a.y1) + (q[2] - q[0]) * (q[3] - q[1]) - x * y); };
      for (const s of ['first', 'second']) {
        const f = job.found[s], rd = job.reads[s];
        assert.ok(!f.plates.some(b => meets(b, PLATE)), `${s}: no detector box left on the reported plate: ${JSON.stringify(f.plates)}`);
        assert.ok(f.plates.some(b => meets(b, OTHER)), `${s}: the detectors found the other car's plate, so a plate cover lies in the photo: ${JSON.stringify(f.plates)}`);
        assert.equal(FU.normPlate(rd && rd.plate), 'TST1234', `${s}: the reader read ${JSON.stringify(rd)}`);
        // the reader's box, in the pixels of the picture the record draws, lies on the drawn plate
        assert.ok(iou(rd.box, PLATE) >= 0.5, `${s}: the reader's box ${JSON.stringify(rd.box)} on the drawn plate ${PLATE} (IoU ${iou(rd.box, PLATE).toFixed(2)})`);
        assert.deepEqual(f.readBoxes, [rd.box]);
        assert.deepEqual(job.gates[s], { in: true, why: '', on: 'box' });
        notes.push(`${W}: two cars, ${s} photo: reader's box ${[rd.box.x1, rd.box.y1, rd.box.x2, rd.box.y2].map(Math.round).join(',')} on the drawn plate ${PLATE.join(',')} (IoU ${iou(rd.box, PLATE).toFixed(2)})`);
      }
      // the covers without the reader's box leave the reported plate bare: the rule before would have let it out uncovered
      const bare = await C.page.evaluate(P => { const j = window.__curbTest.recordJob, X = TTRedact; return ['first', 'second'].map(s => X.fullyCovered({ x1: P[0], y1: P[1], x2: P[2], y2: P[3] }, X.planCovers({ plates: j.found[s].plates, faces: j.found[s].faces }, j.sizes[s].w, j.sizes[s].h))); }, PLATE);
      assert.deepEqual(bare, [false, false], 'without the reader\'s box nothing covers the reported plate');
      assert.equal(await C.page.locator('[data-fu-note]').count(), 0, 'nothing to say: the cover was checked where the plate was read');
      await finishRecord(C.page);
      const px = await recordPixels(C.page, [['plate1', 'first', PLATE], ['plate2', 'second', PLATE], ['other1', 'first', OTHER], ['other2', 'second', OTHER], ['open', 'second', [20, 20, 180, 200]]]);
      for (const k of ['plate1', 'plate2', 'other1', 'other2']) assert.ok(px[k].max < 60, `${k} covered in the exported record: ${JSON.stringify(px[k])}`);
      assert.ok(px.open.mean > 90 && px.open.mean < 135, 'the rest of the photo is there: ' + JSON.stringify(px.open));
      await saveRecord(C.page, 6); await closeModal(C.page);
    });
    await step('two cars: no uncaught page errors', async () => { assert.deepEqual(C.errors, []); });
    await C.ctx.close(); dropPlates = null;

    // ======== the detector worker dies after it loaded: the dialog fails closed, never hangs ========
    killWorker = true;
    const K = await phone(w, h, { serviceWorkers: 'block' }); current = K.page;
    await step('the detector worker dies after loading: the waiting detect is rejected, and the record is text only with the reason', async () => {
      T0 = Date.now(); const r = base('fuK', 22, 2); r.rechecks = [look(r, -0.2)]; const rows = [rowFor(r, { key: '61230060', closed: T0 - 40 * M })];
      await K.page.evaluate(list => window.__seed(list), [{ ...r, _photo: { plate: 'TST1234' }, _photo2: { plate: 'TST1234' }, _rows: rows, _at: iso(T0 - 0.1 * H) }]);
      await openReport(K.page, 'fuK'); await K.page.evaluate(() => { window.__curbTest.recordJob = null; });
      await K.page.click('[data-fu="record"][data-id="fuK"]');
      // before the fix this never came: the dialog stayed on "Covering plates and faces..." for good
      await K.page.waitForFunction(() => window.__curbTest.recordJob, null, { timeout: 90000 });
      const job = await K.page.evaluate(() => window.__curbTest.recordJob);
      assert.match(job.fail, /detector worker died after loading/, job.fail); assert.ok(job.times.load >= 0, 'it had loaded first: ' + JSON.stringify(job.times));
      assert.match(await K.page.locator('#fu-rec-fail').innerText(), /No photo goes into this record: it is made of text only\./);
      assert.equal(await K.page.locator('canvas[data-fu-slot]').count(), 0, 'no preview of an uncovered photo');
      const out = await finishRecord(K.page); assert.equal(out.textOnly, true);
      await closeModal(K.page);
    });
    await K.ctx.close(); killWorker = false;
  }
} finally { await browser.close(); server.close(); server.closeAllConnections?.(); }

for (const n of notes) console.log('  ' + n);
console.log(`  NYC Open Data asked ${cityAsked.length} times (answered here from fixtures)`);
for (const [s, name, ms, err] of results) console.log(`${s.padEnd(4)} ${name} (${ms} ms)${err ? '\n     ' + err : ''}`);
const failed = results.filter(r => r[0] !== 'ok').length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
