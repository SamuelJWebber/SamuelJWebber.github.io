// "After 311" once against the real city data: the real screen, NYC Open Data's real rows. RUN BY HAND ONLY, rarely.
// It is not part of any routine test (node --test, followup.playwright.mjs, the flow test, CI) and must never be.
//   node tools/tests/live-followup.playwright.mjs --shots <folder outside the repository>        (from the repository's root)
// (--out works too, but not through PowerShell, which takes it for its own -OutVariable)
// What leaves this machine: at most 6 GET requests to NYC Open Data's 311 table (erm2-nwe9), each made from Node with
// User-Agent "tattletale-nyc" (never a browser's), 3.5 s apart; a seventh is refused. At the first 403 or 429 it stops
// asking for the day and says so. The page's own requests to the city are answered by Node (page.route -> fetch ->
// route.fulfill); every other outside request is aborted. Nothing is sent to 311, nothing is posted anywhere.
//   1 (from Node): a few recent closed illegal-parking rows with a point, created 3 to 6 days ago.
//   2 (the app's own code): the look-up by time and place for a made-up sent report (plate TST1234) placed at one of
//     those rows' point, sent 2 minutes before that row was created.
//   3 and 4 (the app's own code, after "This one is mine"): the precinct's closings and the same-minute closings.
// The screenshots and the request log show a real public complaint's address: they go to that folder, never the repo.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const R = require('../../lib/report.js');
const F = require('../../lib/followup.js');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--shots', '') || arg('--out', '') ? path.resolve(arg('--shots', '') || arg('--out', '')) : '';
if (!OUT) { console.error('--shots <folder> is required (outside the repository)'); process.exit(2); }
if ((OUT + path.sep).startsWith(path.resolve(APP, '..') + path.sep)) { console.error('the folder must be outside the repository'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

// ---------- the only way to the city: from Node, counted, spaced, stopped at the first refusal ----------
const CITY = 'https://data.cityofnewyork.us/resource/erm2-nwe9.json';
const MAX = 6, GAP_MS = 3500, UA = 'tattletale-nyc';
// the fields the app asks for, read from lib/report.js (it does not export them), so this stays in step with the app
const CITY_FIELDS = fs.readFileSync(path.join(APP, 'lib/report.js'), 'utf8').match(/const CITY_FIELDS = '([^']+)'/)[1];
const log = []; let sent = 0, lastAt = 0, stopped = '', chain = Promise.resolve();
const sleep = ms => new Promise(r => setTimeout(r, ms));
function cityFetch(url, from) {
  const job = chain.then(async () => {
    if (!url.startsWith(CITY + '?')) throw new Error('not the 311 table: ' + url);
    if (stopped) return { status: 0, refused: `stopped for the day (${stopped})` };
    if (sent >= MAX) { log.push({ at: new Date().toISOString(), from, status: 'refused', bytes: 0, url }); return { status: 0, refused: `limit of ${MAX} requests` }; }
    const wait = lastAt + GAP_MS - Date.now(); if (wait > 0) await sleep(wait);
    sent++; lastAt = Date.now();
    let status = 0, body = '', err = '';
    try { const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } }); status = res.status; body = await res.text(); }
    catch (e) { err = String(e && e.message || e); }
    lastAt = Date.now();
    let parsed = null; try { parsed = JSON.parse(body); } catch {}
    log.push({ at: new Date().toISOString(), from, status: status || 'error', bytes: body.length, parsed: Array.isArray(parsed), rows: Array.isArray(parsed) ? parsed.length : null, url, err });
    if (status === 403 || status === 429) stopped = `HTTP ${status} on request ${sent}`;
    return { status, body, parsed };
  });
  chain = job.catch(() => {});
  return job;
}
const writeLog = () => fs.writeFileSync(path.join(OUT, 'requests.log'), log.map(x => [x.at, x.from, x.status, `${x.bytes} bytes`, x.parsed ? `parsed ${x.rows} rows` : 'not parsed', decodeURIComponent(x.url), x.err].filter(Boolean).join('\t')).join('\n') + '\n');

// ---------- request 1, from Node: recent closed rows with a point ----------
const day = 864e5, now = Date.now();
const where = `complaint_type='Illegal Parking' AND closed_date IS NOT NULL AND latitude IS NOT NULL AND created_date between '${R.toLocalInput(new Date(now - 6 * day))}' and '${R.toLocalInput(new Date(now - 3 * day))}'`;
const q1 = `${CITY}?$select=${CITY_FIELDS}&$where=${encodeURIComponent(where)}&$order=${encodeURIComponent('created_date DESC')}&$limit=5`;
const first = await cityFetch(q1, 'node');
const found = { rows: Array.isArray(first.parsed) ? first.parsed.length : null };
const done = (code, extra = {}) => { writeLog(); fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ ...found, ...extra, requests: sent, stopped }, null, 2)); console.log(JSON.stringify({ ...found, ...extra, requests: sent, stopped }, null, 2)); process.exit(code); };
if (stopped) done(3, { note: 'the city refused the first request: stopped for the day' });
if (!Array.isArray(first.parsed) || !first.parsed.length) done(4, { note: `request 1 gave no rows (HTTP ${first.status})` });
// one row: a point, a descriptor the app has, and a "nothing there" closing if there is one
const rows = first.parsed.filter(x => x.latitude && x.longitude && x.unique_key && x.created_date);
const viol = d => (R.VIOLATIONS.find(v => v.detail === d) || {}).key || '';
const pick = rows.find(x => viol(x.descriptor) && F.labelKind(R.bucket(x.resolution_description, 'Closed')) === 'noticket') || rows.find(x => viol(x.descriptor)) || rows[0];
if (!pick) done(4, { note: 'no row with a point' });
Object.assign(found, { key: pick.unique_key, descriptor: pick.descriptor, precinct: pick.police_precinct, created: pick.created_date, closed: pick.closed_date, words: pick.resolution_description || '', violation: viol(pick.descriptor) || 'none in the app (bike_lane used)', fieldsMissing: CITY_FIELDS.split(',').filter(k => !(k in pick)) });

// ---------- the app, served here ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain', '.onnx': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(APP, '.' + (name.endsWith('/') ? name + 'index.html' : name));
  if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', date: new Date().toUTCString() }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
let code = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u.href), r => r.abort());
  await ctx.route(u => u.href.startsWith(CITY + '?'), async route => {
    const out = await cityFetch(route.request().url(), 'app');
    if (!out.status) await route.fulfill({ status: 503, contentType: 'text/plain', body: out.refused || 'refused' });
    else await route.fulfill({ status: out.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: out.body });
  });
  await ctx.addInitScript(() => { window.__curbTest = {}; });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => typeof store !== 'undefined' && store.backend && typeof TTFollowUI !== 'undefined');
  const sentMs = +R.fromLocalInput(String(pick.created_date).slice(0, 19)) - 2 * 60e3;
  const r = { id: 'live1', kind: 'parking', violation: viol(pick.descriptor) || 'bike_lane', createdAt: new Date(sentMs - 20e3).toISOString(), observedAt: R.toLocalInput(new Date(sentMs - 25e3)), sentAt: new Date(sentMs).toISOString(),
    plate: 'TST1234', plateState: 'NY', lat: +pick.latitude, lon: +pick.longitude, acc: 10, locSource: 'current', houseNumber: '', street: '', borough: '', crossFrom: '', crossTo: '', where: 'front',
    status: 'texted', channel: 'sms', ref: '', outcome: 'Waiting', thumb: '', notes: '', photoKept: false };
  await page.evaluate(async r => { await store.save(r); }, r);
  const shot = name => page.screenshot({ path: path.join(OUT, `${name}-375.png`), fullPage: true });
  // My reports, the report open: the app's own look-up by time and place (request 2)
  await page.evaluate(() => { location.hash = 'log'; openId = 'live1'; renderLog(); });
  await page.waitForFunction(() => ((store.get('live1').follow || {}).checks || []).length > 0, null, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => !TTFollowUI.busy(), null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(() => { openId = 'live1'; renderLog(); });
  await page.waitForSelector('[data-fu-panel="live1"]');
  const cands = await page.evaluate(() => ((store.get('live1').follow || {}).cands || []).map(c => ({ key: String(c.key), descriptor: c.descriptor, mins: c.mins, m: c.m, closed: !!c.closed, words: !!c.resolution, precinct: c.precinct })));
  Object.assign(found, { state: await page.getAttribute('[data-fu-panel="live1"]', 'data-state'), candidates: cands.length, candidateKeys: cands.map(c => c.key), seededAmongThem: cands.some(c => c.key === String(pick.unique_key)), others: cands.filter(c => c.key !== String(pick.unique_key)) });
  await page.locator('[data-fu-panel="live1"]').scrollIntoViewIfNeeded(); await shot('live-1-candidates');
  // "This one is mine" on the seeded row; then the two context questions (requests 3 and 4)
  const btn = page.locator(`[data-fu="pick"][data-id="live1"][data-key="${pick.unique_key}"]`);
  if (await btn.count()) {
    await btn.click();
    await page.waitForFunction(() => store.get('live1').city && store.get('live1').city.match === 'rider', null, { timeout: 10000 });
    await page.waitForFunction(() => (store.get('live1').follow || {}).ctx || TTFollowUI.busy(), null, { timeout: 15000 }).catch(() => {});
    await page.waitForFunction(() => !TTFollowUI.busy(), null, { timeout: 60000 }).catch(() => {});
    await page.evaluate(() => { openId = 'live1'; renderLog(); });
    await page.waitForFunction(() => !TTFollowUI.busy(), null, { timeout: 60000 }).catch(() => {});
    const t = await page.locator('[data-fu-panel="live1"]').innerText();
    const cx = await page.evaluate(() => (store.get('live1').follow || {}).ctx || null);
    const closedAt = F.fmtAt(String(pick.closed_date).slice(0, 19));
    Object.assign(found, { stateAfterPick: await page.getAttribute('[data-fu-panel="live1"]', 'data-state'), panelShowsClosingTime: t.includes(closedAt), closingTime: closedAt,
      panelShowsWords: t.includes(F.closedAs(R.bucket(pick.resolution_description, 'Closed'), pick.resolution_description)), wordsAsShown: F.closedAs(R.bucket(pick.resolution_description, 'Closed'), pick.resolution_description),
      context: cx ? { precinctTotal: cx.precinct ? cx.precinct.total : null, precinctMedian: cx.precinct ? cx.precinct.median : null, precinctPhrases: cx.precinct ? cx.precinct.phrases.slice(0, 6) : null, sameMinute: cx.minute } : null,
      contextSentences: await page.locator('[data-fu-panel="live1"] .fu-ctx p').allInnerTexts() });
    await page.locator('[data-fu-panel="live1"]').scrollIntoViewIfNeeded(); await shot('live-2-picked');
    const ctxBox = page.locator('[data-fu-panel="live1"] .fu-ctx'); if (await ctxBox.count()) { await ctxBox.scrollIntoViewIfNeeded(); await shot('live-3-context'); }
  } else found.note = 'the seeded row was not offered as a candidate: nothing to pick';
  found.pageErrors = errors;
  const ctxReqs = log.filter(x => x.from === 'app').slice(1);
  found.contextRequests = ctxReqs.map(x => ({ status: x.status, parsed: x.parsed, rows: x.rows, kind: /\$group=/.test(x.url) ? 'precinct' : /closed_date%20between|closed_date between/.test(x.url) ? 'same-minute' : 'other' }));
  const ok = found.seededAmongThem && found.panelShowsClosingTime && found.panelShowsWords && ctxReqs.length >= 2 && ctxReqs.every(x => x.status === 200 && x.parsed) && !errors.length;
  code = ok ? 0 : stopped ? 3 : 1;
} catch (e) { found.error = String(e && e.stack || e); code = 1; }
finally { await browser.close(); server.close(); server.closeAllConnections?.(); }
done(code);
