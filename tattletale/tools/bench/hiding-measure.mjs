// Runs the app's own redact-worker.js in headless Chromium over a folder of photos and writes every plate and face
// box it finds, one JSON line per photo, so that floors, margins and passes can be scored afterwards in Node
// (hiding-score.mjs). Optionally saves each picture with its automatic covers drawn, for looking at.
// The photos are of real people, so they stay outside this repository: the script refuses a photos or output path
// inside it, and aborts every request that is not to this machine.
//
//   node tools/bench/hiding-measure.mjs <photos dir> <out.jsonl> [--tune today|final|wide|<file.json>]
//        [--save-covered <dir>] [--resize <width>] [--limit N]
//
//   --tune     today: TTRedact.TUNE as the app has it now (the default; "final" is the same thing)
//              wide:  the widest setting HIDING-SPEC.md considers, for proposals and for scoring any setting from one
//                     run: face floor 0.05, the whole picture, 640 px tiles, 320 px tiles enlarged to 640, all mirrored
//              a JSON file: a whole TUNE object, or { "face": {...} } / { "plate": {...} } merged over today's
//   --save-covered  each picture with the covers that tune draws (JPEG, <name>-covered.jpg)
//   --resize   scale each photo to this width before detecting (for timing, e.g. 1920; boxes are then in that size)
// Each line: { file, W, H, ms, plateMs, faceMs, runs, faceRuns, tune, plates: [{x1,y1,x2,y2,s}], faces: [{x1,y1,x2,y2,s,p}] }
// where p is the pass that found the face (base, small, base-m, small-m; glass320, glass200gs and the like when the
// tune file switches on face.glass.zoom / .tone / .passes: then glassRuns and glassMs are those reads and their time).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const T = require(path.join(APP, 'lib/redact.js'));

const die = m => { console.error(m); process.exit(2); };
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const tuneArg = opt('--tune', 'today'), saveDir = opt('--save-covered', null), resize = +opt('--resize', 0) || 0, limit = +opt('--limit', 0) || 0;
const [photosArg, outArg] = args;
if (!photosArg || !outArg) die('usage: node tools/bench/hiding-measure.mjs <photos dir> <out.jsonl> [--tune today|wide|file.json] [--save-covered dir] [--resize 1920] [--limit N]');

// ---------- the repository must never hold the photos or the results ----------
function repoRoot(from) { let d = from; for (;;) { if (fs.existsSync(path.join(d, '.git'))) return d; const up = path.dirname(d); if (up === d) return null; d = up; } }
const ROOT = repoRoot(APP);
const inside = p => ROOT && (path.resolve(p) + path.sep).toLowerCase().startsWith((ROOT + path.sep).toLowerCase());
const PHOTOS = path.resolve(photosArg), OUT = path.resolve(outArg);
if (!fs.existsSync(PHOTOS)) die('No such folder: ' + PHOTOS);
if (inside(PHOTOS)) die('That folder is inside this repository. Photos of people stay outside it.');
if (inside(OUT) || (saveDir && inside(saveDir))) die('The output is inside this repository. Write it somewhere else.');

// ---------- the tune ----------
const clone = o => JSON.parse(JSON.stringify(o));
function wideTune() { const t = clone(T.TUNE); Object.assign(t.face, { min: 0.05, small: 320, smallOverlap: 0.25, mirror: true }); return t; }
function readTune(a) {
  if (a === 'today' || a === 'final') return clone(T.TUNE);
  if (a === 'wide') return wideTune();
  const j = JSON.parse(fs.readFileSync(a, 'utf8')), t = clone(T.TUNE);
  if (j.plate) Object.assign(t.plate, j.plate); if (j.face) Object.assign(t.face, j.face); if (j.mergeIoU != null) t.mergeIoU = j.mergeIoU;
  return t;
}
const tune = readTune(tuneArg);

let files = fs.readdirSync(PHOTOS).filter(f => /\.(jpe?g|png)$/i.test(f)).sort();
if (limit && files.length > limit) files = files.slice(0, limit);
if (!files.length) die('No .jpg or .png photos in ' + PHOTOS);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><script src="/lib/redact.js"></script>'); return; }
  const m = u.match(/^\/__photo\/(\d+)$/), file = m ? path.join(PHOTOS, files[+m[1]] || '') : path.resolve(APP, '.' + u);
  if (!m && !file.startsWith(APP)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (e, b) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(b); });
});

const main = async () => {
  const { chromium } = createRequire(path.join(APP, 'tools/tests/package.json'))('playwright');
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  const out = fs.createWriteStream(OUT);
  if (saveDir) fs.mkdirSync(saveDir, { recursive: true });
  try {
    const ctx = await browser.newContext();
    await ctx.route('**/*', r => { const h = new URL(r.request().url()).hostname; return h === '127.0.0.1' || h === 'localhost' ? r.continue() : r.abort(); });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('  [pageerror]', e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const init = await page.evaluate(async () => {
      window.w = new Worker('/redact-worker.js'); let seq = 0; const pend = new Map();
      window.w.onmessage = e => { const m = e.data; if (m.type === 'ready' || (m.type === 'error' && m.id == null)) { (pend.get('init') || {}).ok?.(m); return; } const p = pend.get(m.id); if (p) { pend.delete(m.id); p.ok(m); } };
      window.load = async (i, width) => {
        const bmp = await createImageBitmap(await (await fetch('/__photo/' + i)).blob(), { imageOrientation: 'from-image' });
        if (!width || width === bmp.width) return bmp;
        const h = Math.round(bmp.height * width / bmp.width), c = new OffscreenCanvas(width, h), g = c.getContext('2d');
        g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, width, h); bmp.close();
        return c.transferToImageBitmap();
      };
      window.detect = async (i, tune, width) => {
        const bmp = await window.load(i, width), W = bmp.width, H = bmp.height, id = ++seq;
        const r = await new Promise(ok => { pend.set(id, { ok }); window.w.postMessage({ type: 'detect', id, bitmap: bmp, tune }, [bmp]); });
        return { W, H, ...r };
      };
      window.cover = async (i, width, boxes) => { // the picture with solid covers, as a base64 JPEG (for looking at, outside the repo)
        const bmp = await window.load(i, width), c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
        g.drawImage(bmp, 0, 0); g.fillStyle = '#1b1b1b';
        for (const b of boxes) g.fillRect(Math.floor(b.x1), Math.floor(b.y1), Math.ceil(b.x2 - b.x1) + 1, Math.ceil(b.y2 - b.y1) + 1);
        const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }), buf = new Uint8Array(await blob.arrayBuffer());
        let s = ''; for (let k = 0; k < buf.length; k += 0x8000) s += String.fromCharCode(...buf.subarray(k, k + 0x8000)); return btoa(s);
      };
      const t0 = performance.now();
      const m = await new Promise(ok => { pend.set('init', { ok }); window.w.postMessage({ type: 'init' }); });
      return { ...m, wall: Math.round(performance.now() - t0) };
    });
    if (init.type !== 'ready') throw new Error('worker did not start: ' + JSON.stringify(init));
    console.log(`init ${init.ms} ms; ${files.length} photos; tune ${tuneArg}${resize ? `; resized to ${resize} px wide` : ''}`);
    const t0 = Date.now();
    for (const [i, f] of files.entries()) {
      let r; try { r = await page.evaluate(([i, tune, width]) => window.detect(i, tune, width), [i, tune, resize]); } catch (e) { r = { error: String(e.message).slice(0, 200) }; }
      // scores are cut to three places, never rounded up: a 0.2996 box must not be scored as if it had reached 0.3
      const keep = b => ({ x1: Math.round(b.x1), y1: Math.round(b.y1), x2: Math.round(b.x2), y2: Math.round(b.y2), s: Math.floor(b.score * 1000) / 1000, ...(b.pass ? { p: b.pass } : {}) });
      const faceRuns = r.W ? T.faceRegions(r.W, r.H, tune.face).length : 0;
      out.write(JSON.stringify({ file: f, W: r.W, H: r.H, ms: r.ms, plateMs: r.plateMs, faceMs: r.faceMs, runs: r.runs, faceRuns, ...(r.glassRuns ? { glassRuns: r.glassRuns, glassMs: r.glassMs } : {}), tune: tuneArg, resize: resize || undefined, error: r.error || (r.type === 'error' ? r.message : undefined), plates: (r.plates || []).map(keep), faces: (r.faces || []).map(keep) }) + '\n');
      if (saveDir && r.plates) {
        const covers = T.planCovers({ plates: r.plates, faces: r.faces }, r.W, r.H, { tune });
        const b64 = await page.evaluate(([i, width, c]) => window.cover(i, width, c), [i, resize, covers]);
        fs.writeFileSync(path.join(saveDir, f.replace(/\.\w+$/, '') + '-covered.jpg'), Buffer.from(b64, 'base64'));
      }
      if ((i + 1) % 5 === 0 || i === files.length - 1) console.log(`${i + 1}/${files.length}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  } finally { await new Promise(r => out.end(r)); await browser.close(); server.close(); }
};
await main();
