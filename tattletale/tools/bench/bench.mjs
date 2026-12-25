// Plate benchmark for TattleTale NYC: scores the phone's own reader (ocr-worker.js, unchanged) on a folder
// of photos that stays outside this repository.
//
//   node tools/bench/bench.mjs <photos-folder> [--labels labels.csv] [--out folder] [--limit N]
//                              [--modes photo,live] [--variants far60,blur,...] [--reader text|plate]
//                              [--burst N] [--synth ny|nj] [--make-labels]
//   node tools/bench/bench.mjs --selftest            (drawn TST plates only; checks the harness, not accuracy)
//
// Run from the repository's root after `npm install` in tools/tests (it uses that folder's Playwright).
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
// Phone-like versions of each photo, made in the browser (see VARIANTS in the page script). 'none' is the photo as it is.
const VARIANT_NAMES = ['none', 'far60', 'far45', 'angle', 'blur', 'shake', 'dusk', 'night'];
const variants = String(flag('variants') || 'none').split(',').map(v => v.trim()).filter(Boolean);
const reader = flag('reader'); // 'text' = the general text reader alone (how the app read before the plate models); default = the app's own choice
// How many frames the camera hands over for one look or one tap. 1 = a single frame, as the app read until 2026-12-08.
// More: the app's own rules decide what to do with them (lib/capture.js): in dim light they are lined up and
// averaged; with the 'shake' variant, where each frame is smeared by a different amount, the sharpest is read.
const burst = Math.max(1, Math.min(12, +(flag('burst') || 1) || 1));
// Synthetic plates: the current New York or New Jersey design, drawn, with an invented TST number, painted over the
// plate in each photo (the photo's sidecar must give the plate's box). Not real plates and not real streets.
const synthArg = flag('synth'), synth = synthArg && synthArg !== true ? String(synthArg).toUpperCase() : null;
const photosDir = args[0] ? path.resolve(args[0]) : null;
const die = msg => { console.error(msg); process.exit(2); };
for (const v of variants) if (!VARIANT_NAMES.includes(v)) die(`Unknown variant "${v}". Have: ${VARIANT_NAMES.join(', ')}`);
if (reader && reader !== true && !['text', 'plate'].includes(reader)) die('--reader is text or plate');
if (synthArg && !['NY', 'NJ'].includes(synth)) die('--synth is ny or nj');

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
  const txt = path.join(photosDir, f.replace(/\.\w+$/, '.txt')), side = fs.existsSync(txt) ? fs.readFileSync(txt, 'utf8') : null, box = side ? S.sidecarBox(side) : null;
  const hit = labels.get(f.toLowerCase()); if (hit) return { ...hit, box };
  if (side) return { ...S.parseSidecar(side), box };
  return { plate: '', state: '', box: null };
}

// ---------- a local server: the app's files, one bare page, and the photos by number ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.txt': 'text/plain', '.onnx': 'application/octet-stream', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__bench') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><title>bench</title><script src="/lib/capture.js"></script>'); return; }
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
const runs = []; // one per variant: { variant, rows, failed, stoppedAt }
try {
  const ctx = await browser.newContext();
  await ctx.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u.href), r => r.abort());
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/__bench`);
  // In the page: the same worker the app uses, and the same steps app.js takes before it reads a photo.
  await page.evaluate(() => {
    const w = new Worker('/ocr-worker.js'); let seq = 0; const pend = new Map();
    window.ttReady = new Promise((ok, no) => {
      w.onmessage = e => { const m = e.data; if (m.type === 'ready') { if ((m.part || 2) === 2) ok(); } else if (m.type === 'error' && m.id == null) no(new Error(m.message)); else if (m.id != null && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
    });
    w.postMessage({ type: 'init' });
    const read = (bmp, opts) => new Promise(res => { const id = ++seq; pend.set(id, res); w.postMessage({ type: 'read', id, bitmap: bmp, ...opts }, [bmp, ...(opts.frames || [])]); });
    const slim = r => r.type === 'error' ? { error: r.message } : { plate: r.plate || '', score: r.score || 0, zoomed: !!r.zoomed, sure: r.sure, via: r.via || 'text', plates: r.plates ?? null, state: r.state || '', ms: r.ms, stacked: r.stacked || 0, small: !!r.small, width: r.width ?? null,
      cands: [...new Set([...(r.lines || []).map(l => l.plate), ...(r.cands || [])].filter(p => p && p.length >= 4 && p.length <= 8))] };
    // app.js canvasFrom(): scale so the longer side is at most maxSide; keepH drops the app's caption strip
    function canvasOf(bmp, maxSide, keepH) {
      const h0 = keepH || bmp.height, k = Math.min(1, maxSide / Math.max(bmp.width, h0)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(h0 * k); c.getContext('2d').drawImage(bmp, 0, 0, bmp.width, h0, 0, 0, c.width, c.height); return c;
    }
    // a second camera frame: the same scene 4% smaller and moved a little, as a hand-held phone would give
    function shifted(c) {
      const d = document.createElement('canvas'); d.width = c.width; d.height = c.height; const g = d.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, d.width, d.height); g.drawImage(c, c.width * 0.015, c.height * 0.025, c.width * 0.96, c.height * 0.96); return d;
    }
    // ---- phone-like versions of a photo. Stand-ins made from the same pixels, not real phone photos. ----
    const blank = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const rnd = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    function noise(c, amp, seed) { // repeatable sensor-like noise; a different seed is a different frame
      const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), d = im.data; let s = seed >>> 0;
      for (let i = 0; i < d.length; i += 4) { s = (s * 1664525 + 1013904223) >>> 0; const n = ((s >>> 16) / 65535 - 0.5) * 2 * amp; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
      g.putImageData(im, 0, 0); return c;
    }
    // frame k of a hand-held burst: the same scene moved by up to 6 px each way (at 1280 wide). Frame 0 is the scene.
    function moved(src, k, seed) {
      if (!k) return src;
      const r = rnd(seed * 131 + k * 7919 + 1), J = 6 * Math.max(1, src.width / 1280), c = blank(src.width, src.height), g = c.getContext('2d');
      g.drawImage(src, 0, 0); g.drawImage(src, (r() - 0.5) * 2 * J, (r() - 0.5) * 2 * J); return c;
    }
    // n copies spread evenly along a line of len px at angle ang: what a moving phone does during one exposure
    function smear(src, len, ang) {
      const c = blank(src.width, src.height), g = c.getContext('2d'), n = Math.max(2, Math.ceil(len) + 1), ux = Math.cos(ang), uy = Math.sin(ang);
      for (let i = 0; i < n; i++) { g.globalAlpha = 1 / (i + 1); const t = (i / (n - 1) - 0.5) * len; g.drawImage(src, t * ux, t * uy); }
      return c;
    }
    const SHAKE_MEAN = 10; // px at 1280 wide: the same smear as 'blur' on average, but different in every frame
    const VARIANTS = {
      // the same scene from further away: the photo at 60% (or 45%) inside a frame of the original size
      far60: src => farther(src, 0.6), far45: src => farther(src, 0.45),
      // seen from the side: squeezed to 70% wide and sheared, as a plate looks from about 45 degrees
      angle: src => { const c = blank(src.width, src.height), g = c.getContext('2d'); g.fillStyle = '#555'; g.fillRect(0, 0, c.width, c.height); g.setTransform(0.7, 0.12, 0, 1, src.width * 0.15, -src.width * 0.06); g.drawImage(src, 0, 0); return c; },
      // a moving phone: nine copies smeared along a slanted 10 px path. Every frame the same: there is no better frame to pick.
      blur: src => { const c = blank(src.width, src.height), g = c.getContext('2d'), n = 9, len = 10 * Math.max(1, src.width / 1280); g.globalAlpha = 1; g.drawImage(src, 0, 0); for (let i = 1; i < n; i++) { g.globalAlpha = 1 / (i + 1); const t = (i / (n - 1) - 0.5) * len; g.drawImage(src, t * 0.9, t * 0.42); } return c; },
      // a shaking hand: each frame smeared by its own amount (Rayleigh, 10 px on average) in its own direction, so
      // some frames of a burst are nearly sharp and most are not
      shake: (src, k, seed) => { const r = rnd(seed * 977 + k * 104729 + 5); return smear(src, SHAKE_MEAN / 1.2533 * Math.sqrt(-2 * Math.log(1 - r())) * Math.max(1, src.width / 1280), r() * Math.PI); },
      // low light: darker, flatter, noisier. The noise is new in every frame; the plate is not.
      dusk: (src, k) => { const c = blank(src.width, src.height), g = c.getContext('2d'); g.filter = 'brightness(0.45) contrast(0.85)'; g.drawImage(src, 0, 0); g.filter = 'none'; return noise(c, 10, 7 + k * 7919); },
      night: (src, k) => { const c = blank(src.width, src.height), g = c.getContext('2d'); g.filter = 'brightness(0.22) contrast(0.8) blur(0.6px)'; g.drawImage(src, 0, 0); g.filter = 'none'; return noise(c, 18, 11 + k * 7919); },
    };
    function farther(src, k) {
      const c = blank(src.width, src.height), g = c.getContext('2d');
      g.filter = 'blur(14px) brightness(0.9)'; g.drawImage(src, -src.width * 0.1, -src.height * 0.1, src.width * 1.2, src.height * 1.2); g.filter = 'none'; // a soft surround, so the frame is not a black border
      g.imageSmoothingQuality = 'high'; g.drawImage(src, src.width * (1 - k) / 2, src.height * (1 - k) / 2, src.width * k, src.height * k); return c;
    }
    // frame k of the scene as the variant shows it
    const frameOf = (src, variant, k, seed) => { const m = variant === 'shake' ? src : moved(src, k, seed); return variant === 'none' ? m : VARIANTS[variant](m, k, seed); };
    // the app's own measure of a frame (app.js frameQuality): a 256 px square at full detail in the middle
    function quality(c) {
      const q = blank(256, 256), g = q.getContext('2d', { willReadFrequently: true }), s = Math.max(16, Math.min(256, c.width, c.height));
      g.drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, 0, 0, 256, 256); return TTCapture.patchStats(g.getImageData(0, 0, 256, 256).data, 256, 256);
    }
    // One look or one tap by the camera, as app.js does it. n frames are on offer, starting at frame k0.
    //   shake: frames are taken until TTCapture.burstDone says stop (or n runs out) and the sharpest is read
    //   dim light: the first frame is read with the rest lined up and averaged in (TTCapture.STACK)
    //   otherwise: one frame
    async function look(src, variant, k0, n, seed, opts, want, prep = c => c) {
      if (variant === 'shake') {
        const shots = [], sharps = [];
        for (let k = 0; k < n; k++) { const c = prep(frameOf(src, variant, k0 + k, seed)); shots.push(c); sharps.push(quality(c).sharp); if (n >= TTCapture.BURST.min && TTCapture.burstDone(sharps, 0)) break; }
        const r = await read(await createImageBitmap(shots[TTCapture.sharpestIndex(sharps)]), opts); r.frames = shots.length; return r;
      }
      const first = prep(frameOf(src, variant, k0, seed)), frames = [];
      if (n > 1 && TTCapture.isDim(quality(first).lum)) for (let k = 1; k < Math.min(n, want); k++) frames.push(await createImageBitmap(prep(frameOf(src, variant, k0 + k, seed))));
      const r = await read(await createImageBitmap(first), { ...opts, frames }); r.frames = frames.length + 1; return r;
    }

    // ---- synthetic plates: the current New York and New Jersey designs, drawn, with an invented TST number ----
    const FONTS = '"Bahnschrift", "Arial Narrow", Arial, sans-serif';
    window.ttFont = () => { const g = blank(8, 8).getContext('2d'); g.font = '100px monospace'; const m = g.measureText('TST1234').width; for (const f of ['Bahnschrift', 'Arial Narrow', 'Arial']) { g.font = `100px "${f}", monospace`; if (Math.abs(g.measureText('TST1234').width - m) > 1) return f; } return 'the browser default'; };
    function plateArt(text, state) {
      const W = 600, H = 300, c = blank(W, H), g = c.getContext('2d'), ny = state === 'NY', ink = ny ? '#0c2a5e' : '#141414';
      if (ny) { g.fillStyle = '#fbfbf6'; g.fillRect(0, 0, W, H); g.fillStyle = '#0c2a5e'; g.fillRect(0, 0, W, 16); g.fillStyle = '#e3ad1f'; g.fillRect(0, 16, W, 6); g.fillRect(0, H - 48, W, 48); }
      else { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#f1d643'); gr.addColorStop(0.7, '#faf0b8'); gr.addColorStop(1, '#fffdf0'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = `700 40px ${FONTS}`; g.fillText(ny ? 'NEW YORK' : 'NEW JERSEY', W / 2, ny ? 64 : 50);
      g.font = `${ny ? '700 30px' : 'italic 600 32px'} ${FONTS}`; g.fillText(ny ? 'EXCELSIOR' : 'Garden State', W / 2, H - 14);
      // the number: two groups with the state's small mark between them, fitted to 86% of the plate's width
      const a = text.slice(0, 3), b = text.slice(3); g.font = `600 172px ${FONTS}`; try { g.fontStretch = 'condensed'; g.letterSpacing = '5px'; } catch {}
      const wa = g.measureText(a).width, wb = g.measureText(b).width, gap = 46, total = wa + gap + wb, k = Math.min(1, W * 0.86 / total);
      g.save(); g.translate(W / 2, 0); g.scale(k, 1); g.textAlign = 'left';
      g.fillText(a, -total / 2, 226); g.fillText(b, -total / 2 + wa + gap, 226);
      g.beginPath(); g.ellipse(-total / 2 + wa + gap / 2 - 2, 166, 9, 17, ny ? 0.5 : 0.15, 0, Math.PI * 2); g.fill(); g.restore();
      g.strokeStyle = ny ? '#0c2a5e' : '#2a2a2a'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
      return c;
    }
    // painted over the real plate, in the light the real plate was in and no sharper than the photo
    function paintPlate(bmp, sy) {
      const c = blank(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
      const [x, y, w, h] = sy.box, d = g.getImageData(x, y, Math.max(1, w), Math.max(1, h)).data, l = [];
      for (let i = 0; i < d.length; i += 4) l.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      l.sort((p, q) => q - p); const top = l.slice(0, Math.max(1, l.length / 3 | 0)), white = top.reduce((t, v) => t + v, 0) / top.length;
      g.filter = `brightness(${Math.max(0.35, Math.min(1, white / 235)).toFixed(2)}) blur(${(0.35 * Math.max(1, bmp.width / 1280)).toFixed(2)}px)`;
      g.imageSmoothingQuality = 'high'; g.drawImage(plateArt(sy.text, sy.state), x, y, w, h); g.filter = 'none';
      return c;
    }
    window.ttPlateArt = (text, state) => plateArt(text, state).toDataURL('image/png');

    // o: { burst, seed, synth: { text, state, box } | null }
    window.ttRun = async (blob, modes, keepH, variant, extra, o = {}) => {
      let bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      if (keepH) bmp = await createImageBitmap(bmp, 0, 0, bmp.width, keepH);
      if (o.synth) bmp = await createImageBitmap(paintPlate(bmp, o.synth));
      const out = { w: bmp.width, h: bmp.height }, n = o.burst || 1, seed = o.seed || 0, v = variant || 'none';
      if (modes.includes('photo')) { // a tap that stops on the check screen (app.js sharpFrame -> readShot), or a chosen photo: read at its own size
        const r = await look(bmp, v, 0, n, seed, { maxSide: 1600, zoom: true, ...extra }, TTCapture.STACK.tap);
        out.photo = slim(r); out.photoFrames = r.frames;
      }
      if (modes.includes('live') && v !== 'shake') { // app.js scanLoop: what the viewfinder shows, at the camera's own detail (4K at most), two looks
        const opts = { refine: true, live: true, ...extra }, a = await look(bmp, v, 100, n, seed, opts, TTCapture.STACK.live, c => canvasOf(c, 3840)), b = await look(bmp, v, 200, n, seed, opts, TTCapture.STACK.live, c => shifted(canvasOf(c, 3840)));
        out.live = [slim(a), slim(b)];
      }
      return out;
    };
    // a photo is fetched from this machine; a network change can still break one request, so try three times
    const photo = async i => { let err; for (let k = 0; k < 3; k++) { try { const r = await fetch('/__photo/' + i); if (!r.ok) throw new Error('photo ' + r.status); return await r.blob(); } catch (e) { err = e; await new Promise(r => setTimeout(r, 700)); } } throw err; };
    window.ttRunIndex = async (i, modes, keepH, variant, extra, o) => window.ttRun(await photo(i), modes, keepH, variant, extra, o);
    window.ttHeight = async i => (await createImageBitmap(await photo(i), { imageOrientation: 'from-image' })).height;
    // a drawn plate on a grey panel: an invented TST plate, for the self-test only
    window.ttRunDrawn = async (plate, variant, modes, extra, more = {}) => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d');
      g.fillStyle = ['#6d7379', '#8a8f7c', '#4c5560'][variant % 3]; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#2e3236'; g.fillRect(200, 250, 1200, 600);
      const s = [1, 0.7, 0.45][variant % 3], pw = 480 * s, ph = 220 * s, x = 800 - pw / 2, y = 620;
      g.fillStyle = '#f7f3e3'; g.fillRect(x, y, pw, ph); g.strokeStyle = '#111'; g.lineWidth = 8 * s; g.strokeRect(x, y, pw, ph);
      g.fillStyle = '#12306b'; g.textAlign = 'center'; g.font = `bold ${40 * s}px Arial`; g.fillText('NEW YORK', 800, y + 48 * s);
      g.font = `bold ${120 * s}px Arial`; g.fillText(plate, 800, y + 180 * s);
      return window.ttRun(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)), modes, null, more.variant || 'none', extra, { burst: more.burst || 1, seed: variant });
    };
  });
  const t0 = Date.now();
  await page.evaluate(() => window.ttReady);
  const extra = reader && reader !== true ? { reader } : {};
  const font = synth ? await page.evaluate(() => window.ttFont()) : null;
  // one drawn plate beside the results, so anyone can see what was painted into the photos
  if (synth) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, `synthetic-${synth}-example.png`), Buffer.from((await page.evaluate(([t, st]) => window.ttPlateArt(t, st), [S.synthPlate(synth, 0), synth])).split(',')[1], 'base64')); }
  console.log(`Plate reader ready in ${((Date.now() - t0) / 1000).toFixed(1)} s. Modes: ${modes.join(', ')}. Reader: ${extra.reader || "the app's own choice"}. Frames per look: ${burst}.${synth ? ` Synthetic ${synth} plates, drawn in ${font}.` : ''}`);

  const score = (name, truth, state, r) => {
    const row = { file: name, truth, state, w: r.w, h: r.h };
    if (r.photo && !r.photo.error) { row.photo = S.photoRead(r.photo); row.photoMs = r.photo.ms; row.inRaw = truth ? r.photo.cands.includes(truth) : null; row.readState = r.photo.state; row.via = r.photo.via; row.plates = r.photo.plates; row.frames = r.photoFrames; row.stacked = r.photo.stacked; row.width = r.photo.width; row.small = r.photo.small; }
    if (r.live && !r.live.some(x => x.error)) { row.live = S.liveRead(r.live); row.liveMs = r.live.reduce((t, x) => t + (x.ms || 0), 0); }
    return row;
  };
  if (selftest) {
    const rows = [], plates = Array.from({ length: 6 }, (_, i) => 'TST' + String(1234 + i * 1111).padStart(4, '0'));
    for (const [i, p] of plates.entries()) rows.push(score(`drawn-${i}`, p, 'NY', await page.evaluate(([p, i, m, x]) => window.ttRunDrawn(p, i, m, x), [p, i, modes, extra])));
    // the same rows again as a dim burst: four noisy frames of the first drawn plate must come back as one read
    const dim = await page.evaluate(([p, m, x]) => window.ttRunDrawn(p, 0, m, x, { variant: 'night', burst: 4 }), [plates[0], ['photo'], extra]);
    if (!(dim.photoFrames > 1)) { console.log('SELF-TEST FAILED: a dark burst was not sent as several frames'); process.exitCode = 1; }
    runs.push({ variant: 'none', rows, failed: 0, stoppedAt: 0 });
  } else {
    for (const variant of variants) {
      const rows = []; let failed = 0, inARow = 0, stoppedAt = 0, noBox = 0; const tv = Date.now();
      for (const [i, f] of files.entries()) {
        const t = truthOf(f), sy = synth ? (t.box ? { text: S.synthPlate(synth, i), state: synth, box: t.box } : null) : null;
        if (synth) { if (!sy) { noBox++; continue; } t.plate = sy.text; t.state = synth; }
        try {
          // a photo saved by the app carries the plate in its caption strip: read the picture only
          const keepH = S.isAppPhoto(f) ? S.pictureHeight(await page.evaluate(i => window.ttHeight(i), i)) : null;
          rows.push(score(f, t.plate, t.state, await page.evaluate(([i, m, h, v, x, o]) => window.ttRunIndex(i, m, h, v, x, o), [i, modes, keepH, variant, extra, { burst, seed: i, synth: sy }]))); inARow = 0;
        } catch (e) { failed++; inARow++; rows.push({ file: f, truth: t.plate, state: t.state, error: String(e.message || e).slice(0, 120) }); }
        // five photos in a row that will not open is the machine (asleep, browser gone), not the photos: stop and keep what was read
        if (inARow >= 5) { rows.splice(rows.length - inARow, inARow); failed -= inARow; stoppedAt = i + 1 - inARow; console.log(`  stopped after ${stoppedAt} photos: 5 in a row could not be opened`); break; }
        if ((i + 1) % 10 === 0 || i === files.length - 1) console.log(`  ${variant}: ${i + 1} of ${files.length} photos, ${((Date.now() - tv) / 1000).toFixed(0)} s`);
      }
      runs.push({ variant, rows, failed, stoppedAt, noBox });
      if (stoppedAt) break;
    }
  }
} finally { await browser.close(); server.close(); }

// ---------- results ----------
const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const VARIANT_TEXT = { none: 'The photos as they are', far60: 'Further away: each photo at 60% inside the same frame', far45: 'Further still: each photo at 45% inside the same frame', angle: 'From the side: squeezed and sheared, about 45 degrees', blur: 'A moving phone: a 10 px slanted smear, the same in every frame', shake: 'A shaking hand: every frame smeared by its own amount (10 px on average), the sharpest of the burst read', dusk: 'Dusk: 45% brightness, with noise', night: 'Night: 22% brightness, with more noise' };
const text = [];
text.push(selftest ? 'SELF-TEST on drawn TST plates. This checks that the harness runs and adds up. It says nothing about real photos.' : `Photos: ${photosDir}\nLabels: ${csvPath || 'a .txt beside each photo (or none)'}\nReader: ${reader && reader !== true ? reader : "the app's own choice"}\nFrames per look or tap: ${burst}${burst > 1 ? ' (averaged in dim light; with shake, the sharpest read)' : ' (one frame, as the app read until 2026-12-08)'}`);
if (synth) text.push(`SYNTHETIC ${synth} PLATES. The plate in each photo is painted over with a drawn ${synth === 'NY' ? 'New York' : 'New Jersey'} plate carrying an invented TST number.\nThis measures the plate's layout and letter shapes in these scenes. It is not a measure of real ${synth} plates on real streets.`);
for (const run of runs) {
  const { rows } = run;
  text.push(`\n== ${synth ? `SYNTHETIC ${synth}: ` : ''}${VARIANT_TEXT[run.variant]}${run.variant === 'none' ? '' : ' (a stand-in made from the same photos, not a real phone photo)'} ==`);
  if (run.noBox) text.push(`${run.noBox} photo${run.noBox > 1 ? 's' : ''} left out: no plate box beside the photo to paint over.`);
  text.push(S.report(rows, modes));
  if (modes.includes('photo')) {
    const lab = rows.filter(r => r.truth && r.photo), raw = lab.filter(r => r.inRaw).length;
    if (lab.length) text.push(`The typed plate appears somewhere in the reader's raw output for ${raw} of ${lab.length} (${S.pct(raw / lab.length)}).`);
    const m = med(rows.map(r => r.photoMs)); if (m != null) text.push(`Median time, photo read: ${(m / 1000).toFixed(1)} s (this machine, headless Chromium, one thread).`);
    const sm = rows.filter(r => r.small).length; if (sm) text.push(`Read clearly but too small in the frame to send in one tap (the rider is told to zoom in): ${sm}.`);
    const st4 = rows.filter(r => r.stacked > 1).length; if (st4) text.push(`Read from several frames averaged: ${st4} of ${rows.length}.`);
    if (run.variant === 'shake') { const fr = med(rows.map(r => r.frames)); text.push(`Frames taken per tap (median): ${fr}.`); }
    if (synth) { const lab = rows.filter(r => r.photo && r.photo.plate), ok = lab.filter(r => r.readState === synth).length; text.push(`State read as ${synth} (from the plate's own words or its format) for ${ok} of ${lab.length} plates read. The app starts from NY when it cannot tell.`); }
    const via = rows.filter(r => r.photo && r.photo.plate && r.via === 'plate').length; if (via) text.push(`Read by the plate models: ${via}; by the general text reader: ${rows.filter(r => r.photo && r.photo.plate && r.via !== 'plate').length}.`);
    const st = S.byState(rows, 'photo'), keys = Object.keys(st);
    if (keys.length > 1 || (keys[0] && keys[0] !== '(no state)')) {
      text.push('By state on the label (photo read):');
      for (const [k, s] of Object.entries(st)) text.push(`  ${k.padEnd(11)} n=${String(s.n).padStart(4)}  right ${S.pct(s.rightRate).padStart(6)}  wrong ${S.pct(s.wrongRate).padStart(6)}  no read ${S.pct(s.noreadRate).padStart(6)}  one tap ${s.oneTap}, wrong ${s.oneTapWrong}`);
    }
  }
  if (modes.includes('live')) { const m = med(rows.map(r => r.liveMs)); if (m != null) text.push(`Median time, two live frames: ${(m / 1000).toFixed(1)} s.`); }
  if (run.failed) text.push(`${run.failed} photo${run.failed > 1 ? 's' : ''} could not be opened.`);
  if (run.stoppedAt) text.push(`INCOMPLETE: the run stopped after ${run.stoppedAt} of ${files.length} photos, when 5 in a row could not be opened. Run it again.`);
}
text.push('\nThe reader works against the clock, so a slower or busier machine reads fewer plates. Compare runs only from the same machine.');
text.push(`To show a one-tap wrong rate under 2% at 95% confidence takes at least ${S.needForTarget()} one-tap plates with none wrong.`);
console.log('\n' + text.join('\n'));

if (selftest) {
  const problems = [], rows = runs[0].rows;
  for (const mode of modes) { const s = S.summarize(rows, mode); if (s.n !== rows.length) problems.push(`${mode}: scored ${s.n} of ${rows.length}`); if (s.right + s.wrong + s.noread !== s.n) problems.push(`${mode}: outcomes do not add up`); if (!s.right) problems.push(`${mode}: no drawn plate was read right`); }
  console.log(problems.length ? `SELF-TEST FAILED: ${problems.join('; ')}` : 'SELF-TEST OK');
  process.exit(problems.length ? 1 : 0);
}
fs.mkdirSync(outDir, { recursive: true });
const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const cols = ['variant', 'file', 'truth', 'state', 'photo_plate', 'photo_outcome', 'photo_one_tap', 'photo_zoomed', 'photo_via', 'photo_plates', 'photo_score', 'photo_ms', 'photo_frames', 'photo_stacked', 'photo_plate_px', 'photo_small', 'truth_in_raw', 'read_state', 'live_plate', 'live_outcome', 'live_one_tap', 'live_agree', 'live_ms', 'error'];
const flat = (v, r) => ({ variant: v, file: r.file, truth: r.truth, state: r.state, photo_plate: r.photo?.plate, photo_outcome: r.truth && r.photo ? S.outcome(r.photo.plate, r.truth) : '', photo_one_tap: r.photo ? +r.photo.oneTap : '', photo_zoomed: r.photo ? +r.photo.zoomed : '', photo_via: r.via, photo_plates: r.plates, photo_score: r.photo ? r.photo.score.toFixed(2) : '', photo_ms: r.photoMs, photo_frames: r.frames, photo_stacked: r.stacked, photo_plate_px: r.width, photo_small: r.small == null ? '' : +r.small, truth_in_raw: r.inRaw == null ? '' : +r.inRaw, read_state: r.readState, live_plate: r.live?.plate, live_outcome: r.truth && r.live ? S.outcome(r.live.plate, r.truth) : '', live_one_tap: r.live ? +r.live.oneTap : '', live_agree: r.live?.agree, live_ms: r.liveMs, error: r.error });
fs.writeFileSync(path.join(outDir, 'results.csv'), [cols.join(','), ...runs.flatMap(run => run.rows.map(r => { const f = flat(run.variant, r); return cols.map(c => q(f[c])).join(','); }))].join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'summary.txt'), text.join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ photos: files.length, reader: reader && reader !== true ? reader : 'app', burst, synthetic: synth, variants: Object.fromEntries(runs.map(run => [run.variant, { modes: Object.fromEntries(modes.map(m => [m, S.summarize(run.rows, m)])), byState: modes.includes('photo') ? S.byState(run.rows, 'photo') : {} }])) }, null, 1) + '\n');
console.log(`\nWrote results.csv, summary.txt and summary.json to ${outDir}`);
