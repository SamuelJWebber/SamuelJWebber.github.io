// Plate benchmark for TattleTale NYC: scores the phone's own reader (ocr-worker.js, unchanged) on a folder
// of photos that stays outside this repository.
//
//   node tools/bench/bench.mjs <photos-folder> [--labels labels.csv] [--out folder] [--limit N]
//                              [--modes photo,live] [--make-labels]
//   node tools/bench/bench.mjs --selftest            (drawn TST plates only; checks the harness, not accuracy)
//
// Run from tattletale/ after `npm install` in tools/tests (it uses that folder's Playwright).
// Photos of real cars and real plates never go in this repository: the harness refuses a photos or output
// folder inside it. Nothing is uploaded: every request that is not to this machine is aborted.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import * as S from './score.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '../..');
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf('--' + name); if (i < 0) return null; const v = args[i + 1]; return v && !v.startsWith('--') ? (args.splice(i, 2), v) : (args.splice(i, 1), true); };
const selftest = flag('selftest'), labelsPath = flag('labels'), outArg = flag('out'), limit = +(flag('limit') || 0), makeLabels = flag('make-labels');
const modes = String(flag('modes') || 'photo,live').split(',').filter(m => m === 'photo' || m === 'live');
const photosDir = args[0] ? path.resolve(args[0]) : null;
const die = msg => { console.error(msg); process.exit(2); };

// ---------- the repository must never hold the photos or the results ----------
function repoRoot(from) { let d = from; for (;;) { if (fs.existsSync(path.join(d, '.git'))) return d; const up = path.dirname(d); if (up === d) return null; d = up; } }
const ROOT = repoRoot(APP);
const inside = p => ROOT && (path.resolve(p) + path.sep).toLowerCase().startsWith((ROOT + path.sep).toLowerCase());
if (!selftest) {
  if (!photosDir) die('Give the folder of photos: node tools/bench/bench.mjs <photos-folder>   (or --selftest)');
  if (!fs.existsSync(photosDir) || !fs.statSync(photosDir).isDirectory()) die(`Not a folder: ${photosDir}`);
  if (inside(photosDir)) die('That folder is inside this repository. Photos of real cars stay outside it: move them and try again.');
}
const outDir = outArg ? path.resolve(outArg) : photosDir ? path.join(photosDir, '_tt-bench') : null;
if (outDir && inside(outDir)) die('The output folder is inside this repository. Results name real plates: write them somewhere else.');

// ---------- photos and their ground truth ----------
const IMG = /\.(jpe?g|png|webp)$/i;
let files = [];
if (!selftest) {
  files = fs.readdirSync(photosDir).filter(f => IMG.test(f)).sort((a, b) => a.localeCompare(b));
  if (limit > 0 && files.length > limit) { const step = files.length / limit; files = Array.from({ length: limit }, (_, i) => files[Math.floor(i * step)]); }
  if (!files.length) die(`No .jpg, .png or .webp files in ${photosDir}`);
}
if (makeLabels) {
  // a template to fill in by eye; the "app_plate" column is only what the app had, never the truth
  const dest = path.join(photosDir, 'labels.csv');
  if (fs.existsSync(dest)) die(`${dest} already exists; not overwriting it.`);
  fs.writeFileSync(dest, ['file,plate,state,app_plate', ...files.map(f => `${f},,,${S.plateFromAppName(f)}`)].join('\n') + '\n');
  console.log(`Wrote ${dest}. Open each photo, type the plate you see into "plate" (and the state), then run the benchmark.`);
  process.exit(0);
}
const csvPath = labelsPath ? path.resolve(labelsPath) : photosDir && fs.existsSync(path.join(photosDir, 'labels.csv')) ? path.join(photosDir, 'labels.csv') : null;
const labels = csvPath ? S.parseLabelsCsv(fs.readFileSync(csvPath, 'utf8')) : new Map();
function truthOf(f) {
  const hit = labels.get(f.toLowerCase()); if (hit) return hit;
  const txt = path.join(photosDir, f.replace(/\.\w+$/, '.txt'));
  if (fs.existsSync(txt)) return S.parseSidecar(fs.readFileSync(txt, 'utf8'));
  return { plate: '', state: '' };
}

// ---------- a local server: the app's files, one bare page, and the photos by number ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.txt': 'text/plain', '.onnx': 'application/octet-stream', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__bench') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><title>bench</title>'); return; }
  let file;
  const m = url.pathname.match(/^\/__photo\/(\d+)$/);
  if (m) { const f = files[+m[1]]; if (!f) { res.writeHead(404); res.end(); return; } file = path.join(photosDir, f); }
  else { file = path.resolve(APP, '.' + decodeURIComponent(url.pathname)); if (!(file + path.sep).startsWith(APP + path.sep)) { res.writeHead(403); res.end(); return; } }
  fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(buf); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

const require = createRequire(path.join(APP, 'tools/tests/package.json'));
let chromium;
try { ({ chromium } = require('playwright')); } catch { server.close(); die('Playwright is not installed. In tools/tests run: npm install && npm install --no-save playwright && npx playwright install chromium'); }
const browser = await chromium.launch();
const rows = []; let failed = 0, inARow = 0, stoppedAt = 0;
try {
  const ctx = await browser.newContext();
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u.href), r => r.abort());
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/__bench`);
  // In the page: the same worker the app uses, and the same steps app.js takes before it reads a photo.
  await page.evaluate(() => {
    const w = new Worker('/ocr-worker.js'); let seq = 0; const pend = new Map();
    window.ttReady = new Promise((ok, no) => {
      w.onmessage = e => { const m = e.data; if (m.type === 'ready') ok(); else if (m.type === 'error' && m.id == null) no(new Error(m.message)); else if (m.id != null && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
    });
    w.postMessage({ type: 'init' });
    const read = (bmp, opts) => new Promise(res => { const id = ++seq; pend.set(id, res); w.postMessage({ type: 'read', id, bitmap: bmp, ...opts }, [bmp]); });
    const slim = r => r.type === 'error' ? { error: r.message } : { plate: r.plate || '', score: r.score || 0, zoomed: !!r.zoomed, state: r.state || '', ms: r.ms, cands: [...new Set((r.lines || []).map(l => l.plate).filter(p => p && p.length >= 4 && p.length <= 8))] };
    // app.js canvasFrom(): scale so the longer side is at most maxSide; cropBottom drops the app's caption strip
    function canvasOf(bmp, maxSide, keepH) {
      const h0 = keepH || bmp.height, k = Math.min(1, maxSide / Math.max(bmp.width, h0)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(h0 * k); c.getContext('2d').drawImage(bmp, 0, 0, bmp.width, h0, 0, 0, c.width, c.height); return c;
    }
    // a second camera frame: the same scene 4% smaller and moved a little, as a hand-held phone would give
    function shifted(c) {
      const d = document.createElement('canvas'); d.width = c.width; d.height = c.height; const g = d.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, d.width, d.height); g.drawImage(c, c.width * 0.015, c.height * 0.025, c.width * 0.96, c.height * 0.96); return d;
    }
    window.ttRun = async (blob, modes, keepH) => {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      const out = { w: bmp.width, h: bmp.height }, h = keepH || null;
      if (modes.includes('photo')) { // app.js fromGallery -> readShot
        const c = canvasOf(bmp, 2400, h);
        out.photo = slim(await read(await createImageBitmap(c), { maxSide: 1600, zoom: true }));
      }
      if (modes.includes('live')) { // app.js scanLoop, on a 1920 px frame like the camera's
        const c = canvasOf(bmp, 1920, h), opts = { maxSide: 1280, maxLines: 16, refine: true };
        out.live = [slim(await read(await createImageBitmap(c), opts)), slim(await read(await createImageBitmap(shifted(c)), opts))];
      }
      return out;
    };
    // a photo is fetched from this machine; a network change can still break one request, so try three times
    const photo = async i => { let err; for (let k = 0; k < 3; k++) { try { const r = await fetch('/__photo/' + i); if (!r.ok) throw new Error('photo ' + r.status); return await r.blob(); } catch (e) { err = e; await new Promise(r => setTimeout(r, 700)); } } throw err; };
    window.ttRunIndex = async (i, modes, keepH) => window.ttRun(await photo(i), modes, keepH);
    window.ttHeight = async i => (await createImageBitmap(await photo(i), { imageOrientation: 'from-image' })).height;
    // a drawn plate on a grey panel: an invented TST plate, for the self-test only
    window.ttRunDrawn = async (plate, variant, modes) => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d');
      g.fillStyle = ['#6d7379', '#8a8f7c', '#4c5560'][variant % 3]; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#2e3236'; g.fillRect(200, 250, 1200, 600);
      const s = [1, 0.7, 0.45][variant % 3], pw = 480 * s, ph = 220 * s, x = 800 - pw / 2, y = 620;
      g.fillStyle = '#f7f3e3'; g.fillRect(x, y, pw, ph); g.strokeStyle = '#111'; g.lineWidth = 8 * s; g.strokeRect(x, y, pw, ph);
      g.fillStyle = '#12306b'; g.textAlign = 'center'; g.font = `bold ${40 * s}px Arial`; g.fillText('NEW YORK', 800, y + 48 * s);
      g.font = `bold ${120 * s}px Arial`; g.fillText(plate, 800, y + 180 * s);
      return window.ttRun(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)), modes, null);
    };
  });
  const t0 = Date.now();
  await page.evaluate(() => window.ttReady);
  console.log(`Plate reader ready in ${((Date.now() - t0) / 1000).toFixed(1)} s. Modes: ${modes.join(', ')}.`);

  const score = (name, truth, state, r) => {
    const row = { file: name, truth, state, w: r.w, h: r.h };
    if (r.photo && !r.photo.error) { row.photo = S.photoRead(r.photo); row.photoMs = r.photo.ms; row.inRaw = truth ? r.photo.cands.includes(truth) : null; row.readState = r.photo.state; }
    if (r.live && !r.live.some(x => x.error)) { row.live = S.liveRead(r.live); row.liveMs = r.live.reduce((t, x) => t + (x.ms || 0), 0); }
    return row;
  };
  if (selftest) {
    const plates = Array.from({ length: 6 }, (_, i) => 'TST' + String(1234 + i * 1111).padStart(4, '0'));
    for (const [i, p] of plates.entries()) rows.push(score(`drawn-${i}`, p, 'NY', await page.evaluate(([p, i, m]) => window.ttRunDrawn(p, i, m), [p, i, modes])));
  } else {
    for (const [i, f] of files.entries()) {
      const t = truthOf(f);
      try {
        // a photo saved by the app carries the plate in its caption strip: read the picture only
        const keepH = S.isAppPhoto(f) ? S.pictureHeight(await page.evaluate(i => window.ttHeight(i), i)) : null;
        rows.push(score(f, t.plate, t.state, await page.evaluate(([i, m, h]) => window.ttRunIndex(i, m, h), [i, modes, keepH]))); inARow = 0;
      } catch (e) { failed++; inARow++; rows.push({ file: f, truth: t.plate, state: t.state, error: String(e.message || e).slice(0, 120) }); }
      // five photos in a row that will not open is the machine (asleep, browser gone), not the photos: stop and keep what was read
      if (inARow >= 5) { rows.splice(rows.length - inARow, inARow); failed -= inARow; stoppedAt = i + 1 - inARow; console.log(`  stopped after ${stoppedAt} photos: 5 in a row could not be opened`); break; }
      if ((i + 1) % 10 === 0 || i === files.length - 1) console.log(`  ${i + 1} of ${files.length} photos, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  }
} finally { await browser.close(); server.close(); }

// ---------- results ----------
const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const text = [];
text.push(selftest ? 'SELF-TEST on drawn TST plates. This checks that the harness runs and adds up. It says nothing about real photos.' : `Photos: ${photosDir}\nLabels: ${csvPath || 'a .txt beside each photo (or none)'}`);
text.push(S.report(rows, modes));
if (modes.includes('photo')) {
  const lab = rows.filter(r => r.truth && r.photo), raw = lab.filter(r => r.inRaw).length;
  if (lab.length) text.push(`The typed plate appears somewhere in the reader's raw output for ${raw} of ${lab.length} (${S.pct(raw / lab.length)}).`);
  const m = med(rows.map(r => r.photoMs)); if (m != null) text.push(`Median time, photo read: ${(m / 1000).toFixed(1)} s (this machine, headless Chromium, one thread).`);
  const st = S.byState(rows, 'photo'), keys = Object.keys(st);
  if (keys.length > 1 || (keys[0] && keys[0] !== '(no state)')) {
    text.push('By state on the label (photo read):');
    for (const [k, s] of Object.entries(st)) text.push(`  ${k.padEnd(11)} n=${String(s.n).padStart(4)}  right ${S.pct(s.rightRate).padStart(6)}  wrong ${S.pct(s.wrongRate).padStart(6)}  no read ${S.pct(s.noreadRate).padStart(6)}  one tap ${s.oneTap}, wrong ${s.oneTapWrong}`);
  }
}
if (failed) text.push(`${failed} photo${failed > 1 ? 's' : ''} could not be opened.`);
if (stoppedAt) text.push(`INCOMPLETE: the run stopped after ${stoppedAt} of ${files.length} photos, when 5 in a row could not be opened. Run it again.`);
text.push('The reader gives up its second look after 8 seconds, so a slower or busier machine reads fewer plates. Compare runs only from the same machine.');
text.push(`To show a one-tap wrong rate under 2% at 95% confidence takes at least ${S.needForTarget()} one-tap plates with none wrong.`);
console.log('\n' + text.join('\n'));

if (selftest) {
  const problems = [];
  for (const mode of modes) { const s = S.summarize(rows, mode); if (s.n !== rows.length) problems.push(`${mode}: scored ${s.n} of ${rows.length}`); if (s.right + s.wrong + s.noread !== s.n) problems.push(`${mode}: outcomes do not add up`); if (!s.right) problems.push(`${mode}: no drawn plate was read right`); }
  console.log(problems.length ? `SELF-TEST FAILED: ${problems.join('; ')}` : 'SELF-TEST OK');
  process.exit(problems.length ? 1 : 0);
}
fs.mkdirSync(outDir, { recursive: true });
const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const cols = ['file', 'truth', 'state', 'photo_plate', 'photo_outcome', 'photo_one_tap', 'photo_zoomed', 'photo_score', 'photo_ms', 'truth_in_raw', 'read_state', 'live_plate', 'live_outcome', 'live_one_tap', 'live_agree', 'live_ms', 'error'];
const flat = r => ({ file: r.file, truth: r.truth, state: r.state, photo_plate: r.photo?.plate, photo_outcome: r.truth && r.photo ? S.outcome(r.photo.plate, r.truth) : '', photo_one_tap: r.photo ? +r.photo.oneTap : '', photo_zoomed: r.photo ? +r.photo.zoomed : '', photo_score: r.photo ? r.photo.score.toFixed(2) : '', photo_ms: r.photoMs, truth_in_raw: r.inRaw == null ? '' : +r.inRaw, read_state: r.readState, live_plate: r.live?.plate, live_outcome: r.truth && r.live ? S.outcome(r.live.plate, r.truth) : '', live_one_tap: r.live ? +r.live.oneTap : '', live_agree: r.live?.agree, live_ms: r.liveMs, error: r.error });
fs.writeFileSync(path.join(outDir, 'results.csv'), [cols.join(','), ...rows.map(r => { const f = flat(r); return cols.map(c => q(f[c])).join(','); })].join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'summary.txt'), text.join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ photos: files.length, modes: Object.fromEntries(modes.map(m => [m, S.summarize(rows, m)])), byState: modes.includes('photo') ? S.byState(rows, 'photo') : {} }, null, 1) + '\n');
console.log(`\nWrote results.csv, summary.txt and summary.json to ${outDir}`);
