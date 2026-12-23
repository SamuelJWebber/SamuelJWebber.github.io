// The rider's walk: TattleTale as a phone shows it, every screen, and the whole path to a text counted in taps,
// screens and seconds. Headless Chromium as an Android phone (touch, an Android Chrome user agent), run from this folder:
//
//   node tools/tests/rider.playwright.mjs [--app <folder>] [--size 375x812] [--out <folder>] [--only first,live,...]
//
// --app serves another copy of tattletale/ (the release before a change: the same walk gives the "before" pictures).
// --out is where the screenshots (NN-screen-state-<width>.png) and rider-<width>.json go; without it, no pictures.
// Parts: first, live, states, check, queue, log, stats, about, denied, offline, idling (all by default).
//
// The camera is a canvas showing a car with a drawn plate (invented TST numbers), the GPS is Playwright's, and the
// page is told it is hidden and visible again when the text opens in Messages and the rider comes back. Every request
// that is not to this machine is aborted, and the city's data (Stats, the block line, "Did NYPD really come?") is
// answered here with hand-written rows shaped like NYC Open Data's: nothing reaches 311 or NYC Open Data.
// Seconds are laptop seconds. Plate reads are the app's own reader on the drawn plates in the timed paths; the screens
// that show one reader state (unsure, small, two plates) script the live reader's answer instead.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import { exifJpeg } from './jpeg.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2);
const flag = (name, dflt) => { const i = args.indexOf('--' + name); if (i < 0) return dflt; const v = args[i + 1]; return v && !v.startsWith('--') ? v : true; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(flag('app', path.resolve(HERE, '../..')));
const [W, H] = String(flag('size', '375x812')).split('x').map(Number);
const OUT = flag('out', '') ? path.resolve(String(flag('out'))) : '';
const ONLY = flag('only', '') ? new Set(String(flag('only')).split(',')) : null;
const DSF = 2, UA = devices['Pixel 7'].userAgent;
if (!fs.existsSync(path.join(APP, 'app.js'))) { console.error(`No app in ${APP}`); process.exit(2); }
if (OUT) fs.mkdirSync(OUT, { recursive: true });

// five blocks in SoHo, each a short ride from the last (all on the city's street map within 15 m)
const P = [
  { latitude: 40.72260, longitude: -73.99820 }, // Crosby St & Spring St
  { latitude: 40.72395, longitude: -73.99745 }, // 76 Prince St
  { latitude: 40.72520, longitude: -73.99690 }, // Broadway & E Houston St
  { latitude: 40.72130, longitude: -73.99890 }, // Broome St & Crosby St
  { latitude: 40.72440, longitude: -73.99560 }, // Jersey St & Lafayette St
];
const OFF_MAP = { latitude: 40.7450, longitude: -74.0300 }; // Hoboken: inside the box, not on a city street
const PLATES = ['TST1001', 'TST1004', 'TST1007', 'TST1101', 'TST1104'];
const MSG_MS = 3000, GPS_BACK_MS = 1000; // time spent in Messages; how long the GPS takes to answer again on return (assumed)

// ---------- a static server for the app, with a slow mode for the reader's big files ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.txt': 'text/plain' };
let slow = 0; // bytes per 50 ms for .onnx and .wasm; 0 = as fast as the disk
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    if (!slow || !/\.(onnx|wasm)$/.test(name)) { res.end(buf); return; }
    let off = 0; const pump = () => { if (res.destroyed) return; if (off >= buf.length) { res.end(); return; } res.write(buf.subarray(off, off += slow)); setTimeout(pump, 50); }; pump();
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://localhost:${server.address().port}`;

// ---------- NYC Open Data, answered here: rows shaped like the real ones, numbers invented ----------
const CITY = /data\.cityofnewyork\.us/;
let cityMode = 'ok'; const cityAsked = [];
const D = { s: 'The Police Department issued a summons in response to the complaint.', n: 'The Police Department responded to the complaint and determined that police action was not necessary.', g: 'The Police Department responded and upon arrival those responsible for the condition were gone.' };
const srRow = (key, created, closed, desc, extra = {}) => ({ unique_key: key, created_date: created + '.000', closed_date: closed ? closed + '.000' : undefined, status: closed ? 'Closed' : 'In Progress', complaint_type: 'Illegal Parking', descriptor: 'Blocked Bike Lane', resolution_description: desc, police_precinct: 'PRECINCT 1', incident_address: '76 PRINCE STREET', cross_street_1: 'CROSBY STREET', cross_street_2: 'LAFAYETTE STREET', latitude: String(P[1].latitude), longitude: String(P[1].longitude), ...extra });
async function cityFixture(route) {
  const u = decodeURIComponent(route.request().url()); cityAsked.push(u);
  if (cityMode === 'down') return route.abort();
  const zoned = /'station',true,'street'\)/.test(u), z = (zone, row) => (zoned ? { zone, ...row } : row);
  let body;
  if (/unique_key=/.test(u)) body = [srRow('61234567', '2026-12-09T08:12:00', '2026-12-09T08:15:00', D.g)];
  // the time-and-place search: one open complaint logged 3 minutes after the send it asks about (the window starts 15
  // minutes before the send), so it falls inside the app's own window whenever the walk runs
  else if (/\$order=created_date/.test(u)) { const from = (u.match(/created_date between '([\d-]+T[\d:]+)'/) || [])[1]; body = from ? [srRow('61234999', new Date(Date.parse(from + 'Z') + 18 * 60e3).toISOString().slice(0, 19), null, '')] : []; }
  else if (/sum\(case/.test(u)) body = [z('street', { n: '80000', f5: '640', f10: '2400', s1: '40000', s3: '24000' }), ...(zoned ? [z('station', { n: '2000', f5: '700', f10: '900', s1: '300', s3: '100' })] : [])];
  else body = [z('street', { resolution_description: D.s, status: 'Closed', n: '2300' }), z('street', { resolution_description: D.n, status: 'Closed', n: '7700' }), z('street', { resolution_description: D.g, status: 'Closed', n: '5100' }), ...(zoned ? [z('station', { resolution_description: D.n, status: 'Closed', n: '699' }), z('station', { resolution_description: D.s, status: 'Closed', n: '1' })] : [])];
  return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
}

// ---------- the phone ----------
// The camera: a canvas, portrait, a car with its plate. window.__scene says what is in front of the lens.
const CAM = () => {
  const W = 1080, H = 1440;
  window.__scene = { plate: 'TST1001', w: 380, lum: 1, blur: 0, two: false, none: false };
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  let n = 0;
  const draw = () => {
    const s = window.__scene, j = (n++ % 3) - 1; // a hand that moves a pixel
    g.filter = s.blur ? `blur(${s.blur}px)` : 'none';
    g.fillStyle = '#9fb0bf'; g.fillRect(0, 0, W, H); g.fillStyle = '#6f777d'; g.fillRect(0, H * 0.58, W, H * 0.42); g.fillStyle = '#3f9b5d'; g.fillRect(0, H * 0.86, W, H * 0.14);
    if (!s.none) {
      const pw = s.w, ph = Math.round(pw / 2), cx = W / 2 + j, py = H * 0.5;
      g.fillStyle = '#2e3236'; g.fillRect(cx - pw * 1.6, py - pw * 1.1, pw * 3.2, pw * 1.6); g.fillStyle = '#1b1e21'; g.fillRect(cx - pw * 1.4, py - pw * 0.95, pw * 2.8, pw * 0.55);
      g.fillStyle = '#f7f3e3'; g.fillRect(cx - pw / 2, py, pw, ph); g.strokeStyle = '#111'; g.lineWidth = Math.max(2, pw / 60); g.strokeRect(cx - pw / 2, py, pw, ph);
      g.fillStyle = '#12306b'; g.textAlign = 'center'; g.font = `bold ${Math.round(pw * 0.085)}px Arial`; g.fillText('NEW YORK', cx, py + ph * 0.2);
      g.font = `bold ${Math.round(pw * 0.2)}px Arial`; g.fillText(s.plate, cx, py + ph * 0.7);
      window.__plateRect = { x1: cx - pw / 2, y1: py, x2: cx + pw / 2, y2: py + ph };
      if (s.two) { const qw = pw * 0.9, qx = W * 0.2, qy = H * 0.66; g.fillStyle = '#f7f3e3'; g.fillRect(qx - qw / 2, qy, qw, qw / 2); g.fillStyle = '#12306b'; g.font = `bold ${Math.round(qw * 0.2)}px Arial`; g.fillText('TST2468', qx, qy + qw * 0.35); }
    }
    g.filter = 'none'; if (s.lum < 1) { g.fillStyle = `rgba(0,0,0,${1 - s.lum})`; g.fillRect(0, 0, W, H); }
  };
  setInterval(draw, 50); draw();
  window.__camDenied = false;
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async c => {
    window.__asked = (window.__asked || 0) + 1;
    if (window.__camDenied) throw new DOMException('Permission denied', 'NotAllowedError');
    if (c && c.video) return cv.captureStream(20);
    throw new DOMException('No microphone here', 'NotFoundError');
  };
  // Messages opening and the rider coming back: a phone hides the page and shows it again; headless never does
  window.__vis = 'visible';
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return window.__vis; } });
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return window.__vis === 'hidden'; } });
  window.__leave = () => { window.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); };
  window.__back = () => { window.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); };
  window.__curbTest = {}; // the text is kept here instead of opening Messages
};
// A first visit: nothing allowed yet. The page is told "prompt" until it has asked (as a phone answers).
const FIRST = () => {
  const asked = { geolocation: false }, q = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = d => (d && d.name === 'geolocation' && !asked.geolocation ? Promise.resolve({ state: 'prompt', onchange: null }) : q(d));
  const g = navigator.geolocation, w = g.watchPosition.bind(g), c = g.getCurrentPosition.bind(g);
  g.watchPosition = (...a) => { asked.geolocation = true; window.__geoAsked = (window.__geoAsked || 0) + 1; return w(...a); };
  g.getCurrentPosition = (...a) => { asked.geolocation = true; window.__geoAsked = (window.__geoAsked || 0) + 1; return c(...a); };
};
const NO_LOCATION = () => { const deny = (ok, no) => { setTimeout(() => no && no({ code: 1, message: 'User denied Geolocation' }), 30); return 1; }; navigator.geolocation.watchPosition = deny; navigator.geolocation.getCurrentPosition = deny; };
const SILENT_GPS = () => { navigator.geolocation.watchPosition = () => 1; navigator.geolocation.getCurrentPosition = () => {}; };

const browser = await chromium.launch();
const errors = [], screens = [], paths = {};
let part = '';
async function phone({ geo = P[0], first = false, noLocation = false, silentGps = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, screen: { width: W, height: H }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true, userAgent: UA, locale: 'en-US', timezoneId: 'America/New_York',
    geolocation: { ...geo, accuracy: 8 }, permissions: ['geolocation'] });
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u.href), r => r.abort());
  await ctx.route(CITY, cityFixture);
  await ctx.addInitScript(CAM);
  if (first) await ctx.addInitScript(FIRST);
  if (noLocation) await ctx.addInitScript(NO_LOCATION);
  if (silentGps) await ctx.addInitScript(SILENT_GPS);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${part}: page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource: net::ERR_FAILED/.test(m.text())) errors.push(`${part}: console error: ${m.text()}`); });
  // the GPS of a phone answers about once a second while the page is in front, and not while it is hidden
  let pos = { ...geo, accuracy: 8 }, on = true;
  const tick = () => (on && pos ? ctx.setGeolocation({ latitude: pos.latitude + (Math.random() - 0.5) * 2e-6, longitude: pos.longitude, accuracy: pos.accuracy }).catch(() => {}) : null);
  const timer = setInterval(tick, 1000);
  const gps = { set: (p, acc = 8) => { pos = { ...p, accuracy: acc }; return tick(); }, pause: () => { on = false; }, resume: () => { on = true; return tick(); } };
  const close = async () => { clearInterval(timer); await ctx.close(); };
  return { ctx, page, gps, close };
}
const open = async (page, hash = 'report') => { await page.goto(`${ORIGIN}/index.html#${hash}`); await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && typeof ocr !== 'undefined', null, { timeout: 30000 }); };
// the live reader's answer, scripted (null = the app's own reader reads the canvas)
const STUB = () => {
  if (window.__stubbed) return; window.__stubbed = true;
  const real = ocr.read.bind(ocr);
  ocr.read = (b, o = {}) => (o.live && window.__liveRead ? window.__liveRead(b, o) : real(b, o));
  window.__script = over => {
    window.__liveRead = !over ? null : async (b, o) => {
      const w = b.width, h = b.height; b.close?.(); (o.frames || []).forEach(f => f.close?.());
      await new Promise(r => setTimeout(r, 300));
      const s = window.__scene, pr = window.__plateRect, ox = (1080 - w) / 2, oy = (1440 - h) / 2;
      if (s.none || over.none) return { plate: '', score: 0, ms: 300, via: 'text' };
      return { plate: s.plate, state: 'NY', score: 5, sure: true, agree: true, ms: 300, via: 'plate', box: { x1: pr.x1 - ox, y1: pr.y1 - oy, x2: pr.x2 - ox, y2: pr.y2 - oy }, ...over };
    };
  };
};

// ---------- looking at a screen ----------
const AUDIT = () => {
  const vw = innerWidth, vh = innerHeight, hdr = Math.round(document.querySelector('header.top')?.getBoundingClientRect().bottom || 0);
  const shown = el => { if (el.closest('[hidden]')) return false; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
  const name = el => { const t = (el.textContent || '').trim().replace(/\s+/g, ' '); return (el.id ? '#' + el.id : el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : '')) + (t ? ` "${t.slice(0, 30)}"` : el.getAttribute('aria-label') ? ` [${el.getAttribute('aria-label')}]` : ''); };
  const targets = [...document.querySelectorAll('button, a, select, textarea, input:not([type=hidden]):not([type=checkbox]):not([type=file]), label.cb, summary')].filter(shown).filter(el => !(el.tagName === 'A' && !el.classList.contains('btn') && el.closest('p, li, .tip')));
  const R = targets.map(el => [el, el.getBoundingClientRect()]);
  const small = R.filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([el, r]) => `${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  // two targets closer than 6 px, among those a finger can reach now (on screen and not under the header)
  const reach = R.filter(([el, r]) => { const y = r.top + r.height / 2, x = r.left + r.width / 2; if (y < hdr || y > vh) return false; const hit = document.elementFromPoint(x, y); return !!hit && (el.contains(hit) || hit.contains(el)); });
  const close = [];
  for (let i = 0; i < reach.length; i++) for (let j = i + 1; j < reach.length; j++) {
    const [a, ra] = reach[i], [b, rb] = reach[j]; if (a.contains(b) || b.contains(a)) continue;
    const dx = Math.max(0, Math.max(ra.left, rb.left) - Math.min(ra.right, rb.right)), dy = Math.max(0, Math.max(ra.top, rb.top) - Math.min(ra.bottom, rb.bottom));
    if (dx < 6 && dy < 6) close.push(`${name(a)} / ${name(b)}: ${dx || dy ? `${Math.round(Math.max(dx, dy))} px apart` : 'touching or overlapping'}`);
  }
  const tiny = new Map(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { const el = n.parentElement; if (!n.textContent.trim() || !el || !shown(el)) continue; const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 12.5) tiny.set(name(el).slice(0, 60), Math.round(fs * 10) / 10); }
  const clipped = [...document.querySelectorAll('.vchip, .chip, .btn, .vbtn, .vtool, nav a, h1, h2, .t, .notice, label')].filter(shown).filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible').map(el => `${name(el)} shows ${el.clientWidth} of ${el.scrollWidth} px`);
  return { header: hdr, hscroll: document.documentElement.scrollWidth > vw + 1 ? document.documentElement.scrollWidth : 0, pageH: document.documentElement.scrollHeight, viewH: vh, small, close: [...new Set(close)], tiny: [...tiny].map(([k, v]) => `${k} ${v}px`), clipped };
};
// where the next thing to press is: on screen, under the header, not covered
async function spot(page, sel) {
  return page.evaluate(sel => {
    const el = document.querySelector(sel); if (!el || el.closest('[hidden]')) return { sel, found: false };
    const r = el.getBoundingClientRect(), hdr = document.querySelector('header.top')?.getBoundingClientRect().bottom || 0;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, hit = cy > 0 && cy < innerHeight ? document.elementFromPoint(cx, cy) : null;
    return { sel, found: true, top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), inView: r.top >= hdr - 1 && r.bottom <= innerHeight + 1, covered: !!hit && !el.contains(hit) && !hit.contains(el), below: Math.max(0, Math.round(r.bottom - innerHeight)) };
  }, sel);
}
let shotN = 0;
async function look(page, id, { next = null, full = false, note = '' } = {}) {
  mark(id);
  const file = `${id}-${W}.png`, audit = await page.evaluate(AUDIT), where = next ? await spot(page, next) : null;
  if (OUT) await page.screenshot({ path: path.join(OUT, file), fullPage: false });
  // a full-page picture draws a sticky button at the bottom of the first screenful and leaves its own slot empty:
  // in the full picture it is drawn where it sits once the page is scrolled to it
  if (OUT && full) {
    const unstick = await page.addStyleTag({ content: '.sendbar { position: static !important; }' });
    await page.screenshot({ path: path.join(OUT, `${id}-full-${W}.png`), fullPage: true });
    await unstick.evaluate(el => el.remove());
  }
  screens.push({ part, file, note, next: where, ...audit }); shotN++;
  return where;
}

// ---------- the rider's hands: taps and scrolls counted ----------
function rider(page, label) {
  const c = { label, taps: 0, outside: 0, scrolls: 0, screens: [], waits: [], deadEnds: [], notes: [], t0: Date.now() };
  c.screen = s => { if (c.screens[c.screens.length - 1] !== s) c.screens.push(s); };
  c.tap = async (sel, what = sel) => {
    const s = await spot(page, sel);
    if (!s.found) throw new Error(`${label}: nothing to tap at ${sel}`);
    if (!s.inView || s.covered) { c.scrolls++; c.notes.push(`scrolled to reach "${what}" (${s.below ? `${s.below} px below the screen` : s.covered ? 'covered' : 'above the screen'})`); await page.locator(sel).first().scrollIntoViewIfNeeded(); }
    c.taps++; await page.locator(sel).first().tap();
  };
  c.wait = async (what, fn, arg, timeout = 30000) => { const t = Date.now(); await page.waitForFunction(fn, arg, { timeout }); const ms = Date.now() - t; c.waits.push([what, ms]); return ms; };
  c.out = (n, what) => { c.outside += n; c.notes.push(`outside the app: ${what}`); };
  c.done = extra => { c.ms = Date.now() - c.t0; Object.assign(c, extra || {}); delete c.tap; delete c.wait; delete c.out; delete c.done; delete c.screen; return c; };
  return c;
}
const smsCount = page => page.evaluate(() => (window.__curbTest.smsLog || []).length);
// ready as the rider sees it: the camera on and its chips shown (while the camera restarts they are hidden and still
// carry the last car's ✓; an earlier version of this test read them then, and tapped 4 ms after coming back)
const READY = () => { const p = document.querySelector('#chip-plate'), l = document.querySelector('#chip-loc'); return !!(cam.on && !document.querySelector('#vf-overlay').hidden && p && l && p.classList.contains('ok') && l.classList.contains('ok') && /✓/.test(p.textContent)); };
// the phone's share sheet (Save photo) and its clipboard, as a phone has them: the sheet counts as "outside the app"
const PHONE_SHEETS = () => { window.__shared = 0; window.__copied = ''; navigator.canShare = () => true; navigator.share = async () => { window.__shared++; }; if (navigator.clipboard) navigator.clipboard.writeText = async t => { window.__copied = t; }; };
// "Open 311 form" opens a new tab; nothing may reach 311, so the tab is closed again unread
async function webForm(page, c, label) {
  const href = await page.$eval('#open-311', a => a.href);
  const [tab] = await Promise.all([page.context().waitForEvent('page', { timeout: 10000 }), c.tap('#open-311', label)]);
  await tab.close().catch(() => {}); return href;
}
// the website path, counted: taps until 311's form is open with the description on the clipboard and the photo saved
async function webPath(page, label, start, startLabel, shot) {
  await page.evaluate(PHONE_SHEETS);
  const w = rider(page, label);
  await w.tap(start, startLabel); await page.waitForSelector('#modal-root #open-311', { timeout: 5000 }); w.screen('website steps');
  if (shot) await look(page, shot, { next: '#web-photo' });
  await w.tap('#web-photo', '1. Save photo'); await page.waitForFunction(() => window.__shared > 0, null, { timeout: 5000 });
  w.out(2, "the phone's share sheet: pick where the photo is saved (unverified on a phone)");
  const form = await webForm(page, w, '2. Open 311 form'); w.screen("311's website, in another tab");
  w.out(1, "311's page: on to its form (unverified: no request reaches 311 from this test)");
  const copied = await page.evaluate(() => window.__copied || '');
  return w.done({ form, clipboard: copied ? copied.slice(0, 70) + '…' : '(nothing)', stepsSay: await page.evaluate(() => document.querySelector('#modal-root p')?.textContent || '') });
}
const viewOf = page => page.evaluate(() => (document.querySelector('#modal-root .modal') ? 'modal' : (location.hash || '#report').slice(1)) + (document.querySelector('#sent-bar') && !document.querySelector('#view-report').hidden ? '+sent-bar' : ''));
// back from Messages: the page is shown again; the GPS answers a moment later
async function messagesAndBack(page, gps) {
  await page.evaluate(() => window.__leave()); gps.pause();
  await page.waitForTimeout(MSG_MS);
  await page.evaluate(() => window.__back()); setTimeout(() => gps.resume(), GPS_BACK_MS);
}
// a tap that should open the text; when it stops on the check screen instead, the rider reads it and taps Text 311
async function toText(page, c, sel, what, onCheck) {
  const n0 = await smsCount(page), t = Date.now();
  await c.tap(sel, what);
  await page.waitForFunction(n => (window.__curbTest.smsLog || []).length > n || location.hash === '#result', n0, { timeout: 20000 });
  const one = (await smsCount(page)) > n0;
  if (!one) {
    await page.waitForFunction(() => !draft || (!draft._reading && !draft._locating), null, { timeout: 60000 }).catch(() => {});
    const why = await page.evaluate(() => [...document.querySelectorAll('#view-result .checks li.warn, #view-result .checks li.bad')].map(li => li.textContent.trim()));
    c.deadEnds.push(`${what}: stopped on the check screen (${why.join(' / ') || 'no reason shown'})`); c.screen('check');
    if (onCheck) await onCheck();
    await c.tap('#sms-link', 'Text 311');
    await page.waitForFunction(n => (window.__curbTest.smsLog || []).length > n, n0, { timeout: 10000 });
  }
  c.screen('Messages');
  return { one, ms: Date.now() - t };
}
const DEBUG = !!process.env.RIDER_DEBUG, mark = m => DEBUG && console.log(`  .. ${part}: ${m}`);
const step = async (name, fn) => { if (ONLY && !ONLY.has(name)) return; part = name; const t = Date.now(); try { await fn(); console.log(`ok   ${name} (${Date.now() - t} ms)`); } catch (e) { errors.push(`${name}: FAILED ${e.message.split('\n')[0]}`); console.log(`FAIL ${name}: ${e.message.split('\n').slice(0, 3).join(' ')}`); if (DEBUG) console.log(e.stack); } };

// a drawn plate photo with EXIF time and GPS, as the phone's camera would save it
async function photoOf(page, plate, when, pos) {
  const b64 = await page.evaluate(plate => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d');
    g.fillStyle = '#8b98a3'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#2e3236'; g.fillRect(200, 250, 1200, 600);
    g.fillStyle = '#f7f3e3'; g.fillRect(560, 620, 480, 220); g.strokeStyle = '#111'; g.lineWidth = 8; g.strokeRect(560, 620, 480, 220);
    g.fillStyle = '#12306b'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.fillText('NEW YORK', 800, 668); g.font = 'bold 110px Arial'; g.fillText(plate, 800, 800);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, plate);
  return exifJpeg({ when, lat: pos?.latitude, lon: pos?.longitude, acc: pos ? 5 : undefined }, Buffer.from(b64, 'base64'));
}
const nyNow = (page, minsAgo) => page.evaluate(m => TTReport.toLocalInput(new Date(Date.now() - m * 60000)), minsAgo);

try {
  // ======== a first visit: the screen before the camera, the reader's download, one car from cold ========
  await step('first', async () => {
    slow = 256 * 1024; // about 5 MB a second for the reader's files, so the bar can be seen
    let ph = await phone({ first: true });
    await open(ph.page);
    await look(ph.page, '01-report-cold', { next: '#btn-start', note: 'first visit, before the camera' });
    await ph.page.locator('#btn-start').tap();
    await ph.page.waitForFunction(() => cam.on && !document.querySelector('#ocr-progress').hidden, null, { timeout: 20000 });
    await ph.page.waitForTimeout(1200);
    await look(ph.page, '02-report-download', { note: 'reader downloading; camera on' });
    await ph.page.evaluate(() => window.scrollTo(0, 9999)); await look(ph.page, '02b-report-download-bottom', { note: 'scrolled down to the download bar' });
    await ph.close(); slow = 0;

    // one car from cold: open the app for the first time, tap through, text ready
    ph = await phone({ first: true }); const { page } = ph;
    const c = rider(page, 'one car, first visit (laptop link)');
    await open(page); c.screen('report: start');
    const tPage = Date.now() - c.t0;
    await c.tap('#btn-start', 'Turn on camera and location'); c.out(2, 'allow the camera, allow location (two system prompts on a phone; headless grants them)');
    await c.wait('camera on', () => cam.on, null, 20000); c.screen('report: camera');
    await c.wait('plate reader ready (both parts; 28 MB from this machine, not a phone link)', () => ocr.full, null, 90000);
    await c.wait('plate read and sure, place found (chips show ✓ and the block)', READY, null, 30000);
    const r1 = await toText(page, c, '#vgrid [data-v="bike_lane"]', 'Blocking bike lane'); c.waits.push(['tap to text', r1.ms]);
    const sms = (await page.evaluate(() => window.__curbTest.smsLog.slice(-1)[0]));
    paths.oneCarCold = c.done({ pageMs: tPage, oneTap: r1.one, sms: sms.split('\n').slice(0, 3).join(' | ') });
    await look(page, '03-sent-bar', { next: '#vgrid [data-v="bike_lane"]', note: 'text opened (Messages would be in front)' });
    await messagesAndBack(page, ph.gps);
    await page.waitForFunction(() => cam.on, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    await look(page, '04-back-from-messages', { next: '#vgrid [data-v="bike_lane"]', note: 'back from Messages: is the next car one tap away?' });
    await ph.close();

    // a tap on a violation before the camera was ever turned on (first visit)
    ph = await phone({ first: true });
    const t = rider(ph.page, 'first tap on a violation, camera never turned on');
    await open(ph.page);
    await t.tap('#vgrid [data-v="bike_lane"]', 'Blocking bike lane (before the camera)');
    await ph.page.waitForFunction(() => location.hash === '#result' || (window.__curbTest.smsLog || []).length, null, { timeout: 20000 });
    await ph.page.waitForFunction(() => !draft || (!draft._reading && !draft._locating), null, { timeout: 60000 }).catch(() => {});
    const st = await ph.page.evaluate(() => ({ hash: location.hash, geoAsked: window.__geoAsked || 0, street: draft?.street || '', plate: draft?.plate || '', checks: [...document.querySelectorAll('#view-result .checks li')].map(li => li.textContent) }));
    paths.tapBeforeCamera = t.done(st);
    await look(ph.page, '05-check-tap-before-camera', { next: '#sms-link', full: true, note: 'first tap was a violation, not the start button' });
    await ph.close();
  });

  // ======== five cars, live, one after another; then what goes wrong on a real ride ========
  await step('live', async () => {
    const ph = await phone(); const { page, gps } = ph;
    await open(page); await page.locator('#btn-start').tap(); await page.waitForFunction(() => cam.on && ocr.full, null, { timeout: 90000 });
    await page.reload(); await page.waitForFunction(() => typeof store !== 'undefined' && store.backend, null, { timeout: 30000 }); // a second visit: the reader is kept
    const ride = rider(page, 'five cars live, one ride (second visit)'), cars = [];
    ride.screen('report: camera');
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now(), taps0 = ride.taps, scrolls0 = ride.scrolls;
      await page.evaluate(p => { window.__scene.plate = p; window.__scene.none = false; }, PLATES[i]); await gps.set(P[i]);
      const wReady = await ride.wait(`car ${i + 1}: until the chips show ✓ and the block`, READY, null, 30000);
      const r = await toText(page, ride, '#vgrid [data-v="bike_lane"]', `car ${i + 1}: Blocking bike lane`);
      ride.out(2, `car ${i + 1}: Send in Messages, then back to the app`);
      cars.push({ car: i + 1, plate: PLATES[i], oneTap: r.one, untilReadyMs: wReady, tapToTextMs: r.ms, totalMs: Date.now() - t0, taps: ride.taps - taps0, scrolls: ride.scrolls - scrolls0 });
      if (i === 1) await look(page, '06-sent-bar-car2', { next: '#vgrid [data-v="bike_lane"]' });
      await messagesAndBack(page, gps); ride.screen('report: camera' + (await viewOf(page)).replace(/^report/, ''));
      const tb = Date.now(); await page.waitForFunction(() => cam.on, null, { timeout: 15000 }).catch(() => {}); cars[i].cameraBackMs = Date.now() - tb;
    }
    await look(page, '07-back-after-car5', { next: '#vgrid [data-v="bike_lane"]' });
    paths.fiveLive = ride.done({ cars, reports: await page.evaluate(() => store.all().filter(r => /^TST1[01]/.test(r.plate)).map(r => [r.plate, r.status, where(r)])) });
    // 311 answers the last text with "please use the website": from the bar, the same report goes there
    paths.webFromBar = await webPath(page, 'the 311 website instead, from the bar after a text', '#sent-web', 'Use the 311 website instead', '08a-web-steps-from-bar');
    await page.locator('#web-done').tap(); await page.waitForFunction(() => !document.querySelector('#modal-root .modal'), null, { timeout: 5000 });
    paths.webFromBar.status = await page.evaluate(() => store.all().find(r => r.plate === 'TST1104')?.status);

    // the unhappy ride: a plate the reader is not sure of, GPS at ±60 m, two cars at one spot, the same car twice
    await page.evaluate(STUB);
    const u = {};
    const backOnReport = async () => { if (await page.evaluate(() => location.hash !== '#report')) await page.evaluate(() => { draft = null; location.hash = 'report'; }); await page.waitForFunction(() => cam.on, null, { timeout: 15000 }).catch(() => {}); };
    // 1. plate never sure: the rider sees no ✓ for two seconds and taps anyway
    {
      const c = rider(page, 'plate not sure'); await page.evaluate(() => window.__script({ sure: false })); await page.evaluate(() => { window.__scene.plate = 'TST7001'; }); await gps.set(P[2]);
      await page.waitForFunction(() => cam.live && cam.live.plate === 'TST7001', null, { timeout: 10000 }); await page.waitForTimeout(2000);
      await look(page, '08-report-plate-unsure', { next: '#vgrid [data-v="bike_lane"]' });
      const n0 = await smsCount(page); await c.tap('#vgrid [data-v="bike_lane"]', 'Blocking bike lane');
      await page.waitForFunction(n => location.hash === '#result' || (window.__curbTest.smsLog || []).length > n, n0, { timeout: 20000 }); c.screen('check');
      await page.waitForFunction(() => !draft || !draft._reading, null, { timeout: 60000 }).catch(() => {});
      await look(page, '09-check-plate-unsure', { next: '#sms-link', full: true });
      await c.tap('#sms-link', 'Text 311'); await page.waitForFunction(n => (window.__curbTest.smsLog || []).length > n, n0, { timeout: 10000 });
      u.plateUnsure = c.done(); await messagesAndBack(page, gps); await backOnReport();
    }
    // 2. GPS at ±60 m with a sure plate
    {
      const c = rider(page, 'GPS ±60 m'); await page.evaluate(() => window.__script({})); await page.evaluate(() => { window.__scene.plate = 'TST7002'; }); await gps.set(P[3], 60);
      await page.waitForFunction(() => here.placeAt && here.placeAt.acc === 60 && cam.live && cam.live.plate === 'TST7002' && !cam.live.unsure, null, { timeout: 15000 });
      await look(page, '10-report-gps-60m', { next: '#vgrid [data-v="bike_lane"]' });
      const n0 = await smsCount(page); await c.tap('#vgrid [data-v="bike_lane"]', 'Blocking bike lane');
      await page.waitForFunction(n => location.hash === '#result' || (window.__curbTest.smsLog || []).length > n, n0, { timeout: 20000 }); c.screen(await viewOf(page));
      await page.waitForFunction(() => !draft || !draft._reading, null, { timeout: 60000 }).catch(() => {});
      await look(page, '11-check-gps-weak', { next: '#sms-link', full: true });
      if (await page.evaluate(() => location.hash === '#result')) { await c.tap('#sms-link', 'Text 311'); await page.waitForFunction(n => (window.__curbTest.smsLog || []).length > n, n0, { timeout: 10000 }); }
      u.gpsWeak = c.done(); await gps.set(P[3], 8); await messagesAndBack(page, gps); await backOnReport();
    }
    // 3. two cars at one spot, and a long stop in Messages: back after 16 s, the GPS answers 3 s after the page is back
    {
      const c = rider(page, 'two cars at one spot, 16 s in Messages'); await gps.set(P[4]); await page.evaluate(() => { window.__scene.plate = 'TST7003'; });
      await c.wait('car A ready', READY, null, 20000);
      const a = await toText(page, c, '#vgrid [data-v="bike_lane"]', 'car A');
      await page.evaluate(() => window.__leave()); gps.pause(); await page.waitForTimeout(16000);
      await page.evaluate(() => { window.__scene.plate = 'TST7004'; window.__back(); }); setTimeout(() => gps.resume(), 3000);
      const t = Date.now(); const wReady = await c.wait('car B: chips show ✓ and the block after coming back', READY, null, 20000);
      const b = await toText(page, c, '#vgrid [data-v="bike_lane"]', 'car B', () => look(page, '12-check-second-car-same-spot', { next: '#sms-link', full: true }));
      u.twoAtOneSpot = c.done({ carAOneTap: a.one, carBOneTap: b.one, readyAfterBackMs: wReady, backToTextMs: Date.now() - t });
      await messagesAndBack(page, gps); await backOnReport();
    }
    // 4. the same car tapped twice: a double tap, and a second tap after coming back
    {
      const c = rider(page, 'same car tapped twice'); await page.evaluate(() => { window.__scene.plate = 'TST7005'; }); await gps.set(P[0]);
      await c.wait('ready', READY, null, 20000); const n0 = await smsCount(page), r0 = await page.evaluate(() => store.all().length);
      const b = page.locator('#vgrid [data-v="bike_lane"]'); await b.tap(); await page.waitForTimeout(120); await b.tap().catch(() => {}); c.taps += 2;
      await page.waitForTimeout(2500);
      const dbl = { texts: (await smsCount(page)) - n0, reports: (await page.evaluate(() => store.all().length)) - r0 };
      await messagesAndBack(page, gps); await backOnReport();
      await c.wait('ready again, same car', READY, null, 20000).catch(() => {});
      const n1 = await smsCount(page); await page.locator('#vgrid [data-v="bike_lane"]').tap(); c.taps++;
      await page.waitForFunction(n => (window.__curbTest.smsLog || []).length > n || location.hash === '#result', n1, { timeout: 20000 }).catch(() => {});
      const again = { texts: (await smsCount(page)) - n1, hash: await page.evaluate(() => location.hash), warn: await page.evaluate(() => [...document.querySelectorAll('#view-result .checks li.warn, #view-result .checks li.bad, #view-result .notice')].map(li => li.textContent)) };
      if (again.hash === '#result') await look(page, '13-check-same-car-again', { next: '#sms-link', full: true });
      u.sameCarTwice = c.done({ doubleTap: dbl, tapAgainAfterReturn: again });
    }
    paths.unhappy = u;
    await ph.close();
  });

  // ======== the Report screen in each state the chips can show ========
  await step('states', async () => {
    const ph = await phone(); const { page, gps } = ph;
    await open(page); await page.locator('#btn-start').tap(); await page.waitForFunction(() => cam.on && ocr.full, null, { timeout: 90000 });
    await page.evaluate(STUB);
    const chips = async (id, over, scene = {}, wait = 1500) => { await page.evaluate(([o, s]) => { Object.assign(window.__scene, { none: false, lum: 1, blur: 0, two: false, w: 380 }, s); window.__script(o); cam.live = null; cam.votes = []; }, [over, scene]); await page.waitForTimeout(wait); return look(page, id, { next: '#vgrid [data-v="bike_lane"]' }); };
    await gps.set(P[0]);
    await chips('20-report-looking', { none: true }, { none: true });
    await chips('21-report-plate-sure', {}, { plate: 'TST1001' });
    await chips('22-report-plate-unsure', { sure: false }, { plate: 'TST1001' });
    await chips('23-report-plate-small', { sure: false, small: true }, { plate: 'TST1001', w: 80 });
    await chips('24-report-two-plates', { sure: false, rivals: 1 }, { plate: 'TST1001', two: true });
    await page.evaluate(() => { ocr.full = false; }); await chips('25-report-plate-partial', {}, { plate: 'TST1001' }); await page.evaluate(() => { ocr.full = true; });
    await page.evaluate(() => { cam.canTorch = true; cam.torch = false; cam.lightOff = false; });
    await chips('26-report-dark', { none: true }, { none: true, lum: 0.12 }, 2500);
    await page.evaluate(() => { cam.canTorch = false; window.__skip = TTCapture.skipFrame; TTCapture.skipFrame = () => true; renderCamTools(); });
    await chips('27-report-shaky', { none: true }, { none: true, lum: 1 }, 3500);
    await page.evaluate(() => { TTCapture.skipFrame = window.__skip; });
    await gps.set(P[0], 60); await chips('28-report-gps-60m', {}, { plate: 'TST1001' }, 2000);
    await gps.set(OFF_MAP); await chips('29-report-off-map', {}, { plate: 'TST1001' }, 2000);
    await ph.close();
    const q = await phone({ silentGps: true }); await open(q.page); await q.page.locator('#btn-start').tap(); await q.page.waitForFunction(() => cam.on, null, { timeout: 20000 }); await q.page.waitForTimeout(1500);
    await look(q.page, '30-report-finding-block', { next: '#vgrid [data-v="bike_lane"]' }); await q.close();
  });

  // ======== the check screen for each reason, from a chosen photo, and the 311 website steps ========
  await step('check', async () => {
    const ph = await phone(); const { page, gps } = ph;
    await open(page); await page.locator('#btn-start').tap(); await page.waitForFunction(() => cam.on && ocr.full, null, { timeout: 90000 });
    await page.evaluate(STUB); await gps.set(P[1]);
    // no plate in view: the tap stops on the check screen with no plate
    await page.evaluate(() => { window.__script({ none: true }); window.__scene.none = true; }); await page.waitForTimeout(1200);
    await page.locator('#vgrid [data-v="hydrant"]').tap();
    await page.waitForFunction(() => location.hash === '#result' && draft && !draft._reading, null, { timeout: 60000 });
    await look(page, '40-check-no-plate', { next: '#sms-link', full: true });
    // the plate field and the keyboard: where does the field sit when it is focused?
    await page.locator('#r-plate').tap(); await page.waitForTimeout(400);
    const fieldAt = await spot(page, '#r-plate'); screens.push({ part, file: '(no picture) plate field focused', next: fieldAt, note: 'a phone keyboard covers about the lower 40% of the screen' });
    await page.evaluate(() => { location.hash = 'report'; draft = null; });
    // one photo chosen from the phone: the "What is wrong?" picker; one with GPS and time, one with neither
    await page.evaluate(() => { delete window.showOpenFilePicker; });
    for (const [id, when, pos, plate] of [['41-check-photo-pick', 25, P[3], 'TST4567'], ['42-check-photo-no-gps', 50, null, 'TST4568']]) {
      await page.evaluate(() => { location.hash = 'report'; }); await page.waitForTimeout(300);
      const buf = await photoOf(page, plate, await nyNow(page, when), pos);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#btn-pick').tap()]);
      await chooser.setFiles({ name: `IMG_${plate}.jpg`, mimeType: 'image/jpeg', buffer: buf });
      await page.waitForFunction(() => location.hash === '#result' && draft && !draft._reading, null, { timeout: 60000 });
      await look(page, id, { next: '#view-result [data-pick="bike_lane"]', full: true });
      if (!pos) { await page.locator('#view-result [data-pick="crosswalk"]').tap(); await page.waitForTimeout(800); await look(page, '43-check-photo-picked-needs-address', { next: '#r-street', full: true }); continue; }
      // the 311 website steps, from this check screen (it has a block), counted
      paths.webFromCheck = await webPath(page, 'the 311 website, from the check screen (a chosen photo)', '[data-act="web"]', 'Use the 311 website', '44-web-steps');
      await page.locator('#web-close').tap().catch(() => {});
    }
    await ph.close();
  });

  // ======== ride now, report later: five photos at once, the queue, five texts ========
  await step('queue', async () => {
    const ph = await phone(); const { page, gps } = ph;
    await open(page, 'queue'); await page.waitForTimeout(500);
    await look(page, '50-queue-empty', { note: 'Queue opened by its address with nothing in it (the tab is hidden then)' });
    await open(page); await page.locator('#btn-start').tap(); await page.waitForFunction(() => cam.on && ocr.full, null, { timeout: 90000 });
    await page.reload(); await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && cam.on, null, { timeout: 30000 });
    await page.evaluate(() => { delete window.showOpenFilePicker; });
    const files = [];
    for (let i = 0; i < 5; i++) files.push({ name: `IMG_20261209_${i}.jpg`, mimeType: 'image/jpeg', buffer: await photoOf(page, PLATES[i], await nyNow(page, 40 - i * 6), P[i]) });
    const c = rider(page, 'five cars, ride now report later (second visit)'); c.screen('report: camera');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), c.tap('#btn-pick', 'Choose photos')]);
    c.out(6, "the phone's picker: five photos and Done"); c.screen('picker');
    await chooser.setFiles(files);
    await page.waitForFunction(() => location.hash === '#queue', null, { timeout: 10000 }); c.screen('queue: reading');
    await page.waitForTimeout(700); await look(page, '51-queue-filling');
    await c.wait('reading five photos', () => window.__curbTest.queue, null, 120000); c.screen('queue: list');
    await look(page, '52-queue-list', { next: '[data-q="start"]', full: true });
    await c.tap('[data-q="start"]', 'Review first car');
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      await page.waitForFunction(() => location.hash === '#result' && document.querySelector('#view-result [data-pick]'), null, { timeout: 20000 }); c.screen('check: car');
      if (i === 0) await look(page, '53-queue-car1', { next: '#view-result [data-pick="bike_lane"]', full: true });
      const n0 = await smsCount(page);
      await c.tap('#view-result [data-pick="bike_lane"]', `car ${i + 1}: Blocking bike lane`);
      await page.waitForFunction(n => (window.__curbTest.smsLog || []).length > n, n0, { timeout: 15000 }).catch(() => {});
      if ((await smsCount(page)) === n0) { c.deadEnds.push(`car ${i + 1}: did not open in one tap`); await c.tap('#sms-link', 'Text 311'); await page.waitForFunction(n => (window.__curbTest.smsLog || []).length > n, n0, { timeout: 10000 }); }
      c.screen('Messages'); c.out(2, `car ${i + 1}: Send in Messages, then back`);
      c.waits.push([`car ${i + 1}: on screen to text opened`, Date.now() - t0]);
      if (i === 0) { await page.waitForTimeout(400); await look(page, '54-queue-awaiting', { note: 'Messages would be in front of this' }); }
      await messagesAndBack(page, gps); c.screen(await viewOf(page));
    }
    await page.waitForTimeout(600);
    await look(page, '55-queue-done', { note: 'after the fifth car' });
    paths.fiveQueue = c.done({ texts: await smsCount(page), statuses: await page.evaluate(() => store.all().map(r => r.status)) });
    await ph.close();
  });

  // ======== My reports: empty, every status, the editor ========
  await step('log', async () => {
    const ph = await phone(); const { page } = ph;
    await open(page, 'log'); await page.waitForTimeout(400);
    await look(page, '60-log-empty');
    await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 120; c.height = 90; const g = c.getContext('2d'); g.fillStyle = '#2e3236'; g.fillRect(0, 0, 120, 90); g.fillStyle = '#f7f3e3'; g.fillRect(40, 50, 40, 20); const thumb = c.toDataURL('image/jpeg', 0.6);
      const ago = h => new Date(Date.now() - h * 3600e3).toISOString(), ny = h => TTReport.toLocalInput(new Date(Date.now() - h * 3600e3));
      const base = (id, plate, h, extra) => ({ id, kind: 'parking', violation: 'bike_lane', createdAt: ago(h), observedAt: ny(h), plate, plateState: 'NY', houseNumber: '76', street: 'PRINCE ST', borough: 'MANHATTAN', crossFrom: 'CROSBY ST', crossTo: 'LAFAYETTE ST', where: 'front', lat: 40.72395, lon: -73.99745, outcome: 'Waiting', thumb, photoKept: true, ref: '', notes: '', ...extra });
      const rs = [
        base('r1', 'TST3001', 0.5, { status: 'opened', channel: 'sms', sentAt: ago(0.5) }),
        base('r2', 'TST3002', 30, { status: 'texted', channel: 'sms', sentAt: ago(30), ref: '311-61234567', rechecks: [{ at: ago(29), lat: 40.72395, lon: -73.99745, plate: 'TST3002', thumb, photo: '' }] }),
        base('r3', 'TST3003', 50, { status: 'web', channel: 'web', sentAt: ago(50), violation: 'hydrant' }),
        base('r4', 'TST3004', 5, { status: 'opened', channel: 'web', sentAt: ago(5), violation: 'crosswalk' }),
        base('r5', 'TST3005', 8, { status: 'logged', violation: 'sidewalk' }),
        base('r6', 'TST3006', 1, { status: 'queued', violation: 'bike_lane' }),
        base('r7', 'TST3007', 6, { status: 'texted', channel: 'sms', sentAt: ago(6), violation: 'double_traffic' }),
        { id: 'r8', kind: 'idling', violation: 'idling', status: 'logged', createdAt: ago(70), observedAt: ny(70), plate: 'TST3008', plateState: 'NJ', company: 'TEST HAULING CO', street: 'LAFAYETTE ST', borough: 'MANHATTAN', houseNumber: '257', where: 'front', outcome: 'Waiting', thumb, ref: '' },
      ];
      for (const r of rs) await store.save(r);
    });
    await page.evaluate(() => { location.hash = 'report'; }); await page.waitForTimeout(200); await page.evaluate(() => { location.hash = 'log'; });
    await page.waitForTimeout(2500); // the city's record is looked up for reports over 3 hours old
    await look(page, '61-log-list', { full: true });
    await page.locator('[data-open="r2"]').tap(); await page.waitForTimeout(400); await page.locator('[data-open="r2"]').scrollIntoViewIfNeeded();
    await look(page, '62-log-editor-closed-fast', { next: '[data-log="save"][data-id="r2"]', full: true });
    await page.locator('[data-open="r2"]').tap(); await page.waitForTimeout(200);
    await page.locator('[data-open="r1"]').tap(); await page.waitForTimeout(400); await page.locator('[data-open="r1"]').scrollIntoViewIfNeeded();
    await look(page, '63-log-editor-opened', { next: '#e-ref' });
    await ph.close();
  });

  // ======== Stats from fixture rows, then with the city's data out of reach ========
  await step('stats', async () => {
    const ph = await phone(); const { page } = ph;
    await open(page); await page.locator('#btn-start').tap(); await page.waitForFunction(() => here.place, null, { timeout: 20000 });
    await page.evaluate(() => { location.hash = 'stats'; });
    await page.waitForFunction(() => /Left out/.test(document.querySelector('#s-time')?.textContent || ''), null, { timeout: 15000 });
    await page.waitForTimeout(800);
    await look(page, '70-stats', { full: true });
    cityMode = 'down'; await page.evaluate(() => { statCache.clear(); location.hash = 'report'; }); await page.evaluate(() => { location.hash = 'stats'; });
    await page.waitForFunction(() => /Could not reach/.test(document.querySelector('#s-city')?.textContent || ''), null, { timeout: 15000 });
    await look(page, '71-stats-offline'); cityMode = 'ok';
    await ph.close();
  });

  // ======== About, top to bottom, and the copy out and back in ========
  await step('about', async () => {
    const ph = await phone(); const { page } = ph;
    await open(page, 'about'); await page.waitForTimeout(600);
    await look(page, '80-about', { full: true });
    await page.evaluate(async () => { await store.save({ id: 'a1', kind: 'parking', violation: 'bike_lane', createdAt: new Date().toISOString(), observedAt: TTReport.toLocalInput(new Date()), plate: 'TST5001', plateState: 'NY', street: 'PRINCE ST', borough: 'MANHATTAN', status: 'logged', outcome: 'Waiting', photoKept: false }); });
    await page.locator('#bk-export').scrollIntoViewIfNeeded();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.locator('#bk-export').tap()]);
    const file = await dl.path(); await page.waitForTimeout(300);
    await look(page, '81-about-copy-saved', { next: '#bk-import' });
    await page.setInputFiles('#bk-file', file); await page.waitForFunction(() => /already here|added/.test(document.querySelector('#bk-status').textContent), null, { timeout: 15000 });
    await look(page, '82-about-copy-brought-in');
    await ph.close();
  });

  // ======== a denied camera, a denied location ========
  await step('denied', async () => {
    let ph = await phone(); await ph.page.evaluate(() => {}); await ph.ctx.addInitScript(() => { window.__camDenied = true; });
    await open(ph.page); await ph.page.locator('#btn-start').tap(); await ph.page.waitForTimeout(1200);
    await look(ph.page, '90-camera-denied', { next: '#btn-pick' });
    const n0 = await smsCount(ph.page); await ph.page.locator('#vgrid [data-v="bike_lane"]').tap(); await ph.page.waitForTimeout(1500);
    await look(ph.page, '91-camera-denied-tap', { note: `after a tap on a violation; texts opened: ${(await smsCount(ph.page)) - n0}` });
    await ph.close();
    ph = await phone({ noLocation: true });
    await open(ph.page); await ph.page.locator('#btn-start').tap(); await ph.page.waitForFunction(() => cam.on, null, { timeout: 20000 }); await ph.page.waitForTimeout(1500);
    await look(ph.page, '92-location-denied', { next: '#vgrid [data-v="bike_lane"]' });
    await ph.page.waitForFunction(() => ocr.full, null, { timeout: 90000 });
    await ph.page.waitForFunction(() => cam.live && !cam.live.unsure, null, { timeout: 20000 }).catch(() => {});
    await ph.page.locator('#vgrid [data-v="bike_lane"]').tap();
    await ph.page.waitForFunction(() => location.hash === '#result' && draft && !draft._reading, null, { timeout: 60000 }).catch(() => {});
    await look(ph.page, '93-check-location-denied', { next: '#r-street', full: true });
    await ph.close();
  });

  // ======== offline: the app after one visit, with the network gone ========
  await step('offline', async () => {
    const ph = await phone(); const { page, ctx } = ph;
    await open(page); await page.locator('#btn-start').tap(); await page.waitForFunction(() => cam.on && ocr.full, null, { timeout: 90000 });
    await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await ctx.setOffline(true); await page.reload().catch(() => {});
    await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && cam.on, null, { timeout: 30000 });
    await page.waitForFunction(() => /✓/.test(document.querySelector('#chip-plate').textContent), null, { timeout: 30000 }).catch(() => {});
    await look(page, '95-report-offline', { next: '#vgrid [data-v="bike_lane"]' });
    await ph.close();
  });

  // ======== Idling ========
  await step('idling', async () => {
    const ph = await phone(); await open(ph.page, 'idling'); await ph.page.waitForTimeout(400);
    await look(ph.page, '97-idling', { next: '#btn-pick-video', full: true }); await ph.close();
  });
} finally {
  await browser.close(); server.close(); server.closeAllConnections?.();
}

// ---------- what was seen ----------
const s = x => (x / 1000).toFixed(1) + ' s';
const report = { app: path.basename(path.dirname(APP)) + '/' + path.basename(APP), size: `${W}x${H}`, dsf: DSF, at: new Date().toISOString(), paths, screens, errors, cityAsked: cityAsked.length };
if (OUT) fs.writeFileSync(path.join(OUT, `rider-${W}.json`), JSON.stringify(report, null, 1));
console.log(`\n${W}x${H}: ${shotN} screens looked at${OUT ? `, pictures in ${OUT}` : ''}`);
for (const [k, p] of Object.entries(paths)) {
  if (k === 'unhappy') { for (const [u, q] of Object.entries(p)) console.log(`  ${u}: ${q.taps} taps, ${q.scrolls} scrolls, ${s(q.ms)}; ${JSON.stringify(Object.fromEntries(Object.entries(q).filter(([x]) => !['label', 'taps', 'outside', 'scrolls', 'screens', 'waits', 't0', 'ms', 'notes', 'deadEnds'].includes(x))))}${q.notes.length ? ' | ' + q.notes.join('; ') : ''}`); continue; }
  console.log(`  ${p.label}: ${p.taps} taps in the app + ${p.outside} outside, ${p.scrolls} scrolls, ${s(p.ms)}; dead ends: ${p.deadEnds.length ? p.deadEnds.join('; ') : 'none'}`);
  for (const [w, ms] of p.waits) console.log(`      ${s(ms).padStart(7)}  ${w}`);
  if (p.cars) for (const c of p.cars) console.log(`      car ${c.car}: ${c.oneTap ? 'one tap' : 'CHECK SCREEN'}, ready after ${s(c.untilReadyMs)}, tap to text ${s(c.tapToTextMs)}, camera back ${s(c.cameraBackMs || 0)}, ${c.scrolls} scrolls`);
  if (p.notes.length) console.log(`      ${p.notes.join('\n      ')}`);
}
const faults = screens.filter(x => x.hscroll || (x.clipped || []).length || (x.next && (!x.next.inView || x.next.covered)));
for (const x of faults) console.log(`  ${x.file}: ${x.hscroll ? `scrolls sideways (${x.hscroll} px); ` : ''}${(x.clipped || []).length ? `clipped: ${x.clipped.join('; ')}; ` : ''}${x.next && !x.next.inView ? `next (${x.next.sel}) ${x.next.found ? `${x.next.below} px below the screen` : 'missing'}` : ''}${x.next?.covered ? ' covered' : ''}`);
console.log(`Errors: ${errors.length ? '\n  ' + errors.join('\n  ') : 'none'}`);
console.log(`City data asked (answered from fixtures): ${cityAsked.length}`);
process.exit(errors.some(e => /FAILED|page error/.test(e)) ? 1 : 0);
