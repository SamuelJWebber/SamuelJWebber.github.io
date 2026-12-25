/* On-device plate and text reader for TattleTale NYC: a plate detector and a plate reader, with PP-OCRv4 text
   detection + recognition as the second opinion, all on onnxruntime-web. Runs entirely in the browser.
   Messages in:  {type:'init'} | {type:'read', id, bitmap, frames?, live?, zoom?, ...} | {type:'state', id}
   Messages out: {type:'progress', part, loaded, total, allLoaded, allTotal}
                 {type:'ready', part: 1}   the plate models are in: plates can be read, none of them sure yet
                 {type:'ready', part: 2, plateModels, textReader}   everything that is going to load has loaded
                 {type:'result', id, ...} | {type:'error', id, message} | {type:'error', message} (nothing can read) */
importScripts('vendor/ort.wasm.min.js');
ort.env.wasm.wasmPaths = new URL('vendor/', self.location).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

let det = null, rec = null, CHARS = null, ALLOWED = null, ready = null;
const PLATE_DET = 'models/plate-det.onnx', PLATE_REC = 'models/plate-rec.onnx', PLATE_S = 384;

// The reader's big files are kept in a cache of their own (the same name as in sw.js), read from it when they are
// there and written to it when they are not. Doing it here, not only in the service worker, matters on a first visit:
// these downloads start before the service worker is in charge of the page, and would otherwise not be kept.
const MODEL_CACHE = 'tt-models-1';
async function fetchWithProgress(url, onBytes) {
  const abs = new URL(url, self.location).href, cache = self.caches ? await caches.open(MODEL_CACHE).catch(() => null) : null;
  const kept = cache ? await cache.match(abs).catch(() => null) : null, res = kept || await fetch(url);
  if (!res.ok) throw new Error('Could not load ' + url);
  let buf;
  if (!res.body || !res.body.getReader) { buf = await res.arrayBuffer(); onBytes(buf.byteLength); }
  else {
    const reader = res.body.getReader(); const chunks = []; let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; onBytes(value.length); }
    const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
    buf = out.buffer;
  }
  if (cache && !kept) cache.put(abs, new Response(buf.slice(0), { headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream', 'content-length': String(buf.byteLength) } })).catch(() => {});
  return buf;
}

// The reader arrives in two parts, so the camera can read a plate before everything is down:
//   part 1: the runtime and the two plate models (24 MB as files; about 14 MB as GitHub Pages sends them)
//   part 2: the general text reader, the second opinion a one-tap send needs (16 MB; about 14 MB sent)
// Until part 2 is in, a plate is shown but always stops for a check.
const SESSION_OPTS = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
const WASM = 'vendor/ort-wasm-simd-threaded.wasm';
const BYTES = { [WASM]: 11210254, 'models/plate-det.onnx': 7771218, 'models/plate-rec.onnx': 5262230, 'models/det.onnx': 4745517, 'models/rec.onnx': 10822323 };
// What GitHub Pages sends for each of them (gzip, measured on the live site 2026-12-08). The runtime shrinks to a
// quarter on the way and the models hardly at all, so the bar counts these, not the files' own sizes: it then moves
// with the download, and "about 14 MB" is what a phone plan is charged.
const SENT = { [WASM]: 2923198, 'models/plate-det.onnx': 6768830, 'models/plate-rec.onnx': 3977287, 'models/det.onnx': 4386703, 'models/rec.onnx': 9968834 };
const PARTS = [[WASM, 'models/plate-det.onnx', 'models/plate-rec.onnx'], ['models/det.onnx', 'models/rec.onnx']];
const partSent = PARTS.map(p => p.reduce((s, f) => s + SENT[f], 0)), got = {};
let wasmReady = null, platePart = null, textPart = null, plateOK = false, textOK = false;
// n more bytes of file have arrived (as the page sees them, unpacked): post where its part of the download stands
const tick = file => n => {
  got[file] = Math.min(BYTES[file], (got[file] || 0) + n);
  const part = PARTS.findIndex(p => p.includes(file)), at = p => Math.round(PARTS[p].reduce((s, f) => s + SENT[f] * (got[f] || 0) / BYTES[f], 0));
  postMessage({ type: 'progress', part: part + 1, loaded: at(part), total: partSent[part], allLoaded: at(0) + at(1), allTotal: partSent[0] + partSent[1] });
};
// the runtime is fetched here, not by the library, so its bytes show on the bar and it is asked for once
function runtime(onBytes) {
  wasmReady ||= fetchWithProgress(WASM, onBytes).then(buf => { ort.env.wasm.wasmBinary = buf; }).catch(e => { wasmReady = null; throw e; });
  return wasmReady;
}
function initPlate() {
  platePart ||= (async () => {
    const [, db, rb] = await Promise.all([runtime(tick(WASM)), fetchWithProgress(PLATE_DET, tick(PLATE_DET)), fetchWithProgress(PLATE_REC, tick(PLATE_REC))]);
    const d = await ort.InferenceSession.create(db, SESSION_OPTS), r = await ort.InferenceSession.create(rb, SESSION_OPTS);
    sessions.set(PLATE_DET, Promise.resolve(d)); sessions.set(PLATE_REC, Promise.resolve(r)); plateOK = true;
    postMessage({ type: 'ready', part: 1 });
  })().catch(e => { platePart = null; throw e; });
  return platePart;
}
function initText() {
  textPart ||= (async () => {
    await runtime(tick(WASM));
    const [keys, detBuf, recBuf] = await Promise.all([fetch('models/keys.txt').then(r => { if (!r.ok) throw new Error('Could not load models/keys.txt'); return r.text(); }), fetchWithProgress('models/det.onnx', tick('models/det.onnx')), fetchWithProgress('models/rec.onnx', tick('models/rec.onnx'))]);
    CHARS = ['', ...keys.split(/\r?\n/), ' '];
    ALLOWED = [0]; CHARS.forEach((c, i) => { if (/^[A-Z0-9]$/.test(c)) ALLOWED.push(i); });
    det = await ort.InferenceSession.create(detBuf, SESSION_OPTS);
    rec = await ort.InferenceSession.create(recBuf, SESSION_OPTS); textOK = true;
  })().catch(e => { textPart = null; throw e; });
  return textPart;
}
// Everything, plate models first. The plate models may fail (an old cache, a dropped download) and the general reader
// carries on alone; the general reader may fail and the plate models carry on, never sure. Both failing is an error.
function init() {
  if (ready) return ready;
  ready = (async () => {
    const plateErr = await initPlate().then(() => null, e => e);
    const textErr = await initText().then(() => null, e => e);
    if (plateErr && textErr) throw textErr;
    postMessage({ type: 'ready', part: 2, plateModels: plateOK, textReader: textOK });
  })();
  ready.catch(e => { ready = null; postMessage({ type: 'error', message: String(e && e.message || e) }); });
  return ready;
}

function pixels(bitmap, sx, sy, sw, sh, w, h) {
  const c = new OffscreenCanvas(w, h); const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, sx, sy, sw, sh, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}
// A dark crop (its brightest part below mid-grey) is stretched to the full range before it is read: both readers
// learned from normally exposed plates. On the benchmark photos darkened to 22% this took exactly-right reads from 36
// to 39 of 45. It does nothing for noise, so a picture already averaged from several frames is left alone.
function liftDark(px) {
  const hist = new Uint32Array(256), n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) hist[(px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8]++;
  let lo = 0, hi = 255, acc;
  for (acc = hist[0]; lo < 255 && acc < n * 0.02; acc += hist[++lo]);
  for (acc = hist[255]; hi > 0 && acc < n * 0.02; acc += hist[--hi]);
  if (hi >= 100 || hi - lo < 8) return false;
  const k = 255 / (hi - lo);
  for (let i = 0; i < px.length; i += 4) { px[i] = (px[i] - lo) * k; px[i + 1] = (px[i + 1] - lo) * k; px[i + 2] = (px[i + 2] - lo) * k; }
  return true;
}

// ---------- low light: the same plate in several frames, lined up and averaged ----------
// Sensor noise changes from frame to frame and the plate does not, so the average of K frames carries 1/sqrt(K) of the
// noise. Frames are lined up first, because a hand-held phone moves between them: a coarse search over +-48 px of the
// frame, then a fine one. A frame that moved further than the search reaches is left out.
const STACK_REACH = 48, STACK_W = 320;
function lumOf(px) { const n = px.length >> 2, out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]; return out; }
// Where img, a (w + 2R) x (h + 2R) patch around the same place, best matches ref (w x h): the shift in patch pixels.
// edge: the best match sat on the rim of the search, so the true shift is probably beyond it.
function shiftOf(ref, w, h, img, R) {
  const iw = w + 2 * R; let best = Infinity, bx = 0, by = 0;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    let s = 0;
    for (let y = 0; y < h; y++) { const ro = y * w, io = (y + dy + R) * iw + dx + R; for (let x = 0; x < w; x++) { const d = ref[ro + x] - img[io + x]; s += d * d; } if (s >= best) break; }
    if (s < best) { best = s; bx = dx; by = dy; }
  }
  return { dx: bx, dy: by, edge: Math.abs(bx) === R || Math.abs(by) === R };
}
// The region r of the first frame, averaged with the same place in the other frames. -> { image, sx, sy, used } or
// null when no other frame could be lined up. The image is at most STACK_W wide: a plate needs no more to be read.
function stackRegion(ref, others, r) {
  let tw = Math.min(r.w, STACK_W), th = Math.max(8, Math.round(tw * r.h / r.w));
  const f = Math.max(1, Math.round(tw / 64)), cw = Math.max(8, Math.round(tw / f)), ch = Math.max(4, Math.round(th / f));
  tw = cw * f; th = ch * f;
  const sx = tw / r.w, sy = th / r.h, R = Math.max(2, Math.ceil(STACK_REACH * sx / f));
  // frame fr, the region moved by (ox, oy) target pixels, with e extra target pixels all round, drawn at 1/div size
  const grab = (fr, ox, oy, e, div) => pixels(fr, r.x + (ox - e) / sx, r.y + (oy - e) / sy, (tw + 2 * e) / sx, (th + 2 * e) / sy, (tw + 2 * e) / div, (th + 2 * e) / div);
  const first = grab(ref, 0, 0, 0, 1), acc = Float32Array.from(first), refC = lumOf(grab(ref, 0, 0, 0, f)), refF = f > 1 ? lumOf(first) : refC;
  let used = 1;
  for (const fr of others) {
    if (fr.width !== ref.width || fr.height !== ref.height) continue;
    const c = shiftOf(refC, cw, ch, lumOf(grab(fr, 0, 0, R * f, f)), R); if (c.edge) continue;
    let dx = c.dx * f, dy = c.dy * f;
    if (f > 1) { const fine = shiftOf(refF, tw, th, lumOf(grab(fr, dx, dy, f, 1)), f); dx += fine.dx; dy += fine.dy; }
    const px = grab(fr, dx, dy, 0, 1); for (let i = 0; i < acc.length; i++) acc[i] += px[i]; used++;
  }
  if (used < 2) return null;
  const image = new ImageData(tw, th); for (let i = 0; i < acc.length; i++) image.data[i] = (i & 3) === 3 ? 255 : acc[i] / used;
  return { image, sx, sy, used };
}

async function detect(bitmap, maxSide) {
  const W = bitmap.width, H = bitmap.height, k = Math.min(1, maxSide / Math.max(W, H));
  const w = Math.max(32, Math.round(W * k / 32) * 32), h = Math.max(32, Math.round(H * k / 32) * 32);
  const px = pixels(bitmap, 0, 0, W, H, w, h);
  const plane = w * h, data = new Float32Array(3 * plane);
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  for (let i = 0; i < plane; i++) {
    const r = px[i * 4] / 255, gg = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255;
    data[i] = (b - mean[0]) / std[0]; data[plane + i] = (gg - mean[1]) / std[1]; data[2 * plane + i] = (r - mean[2]) / std[2];
  }
  const out = await det.run({ x: new ort.Tensor('float32', data, [1, 3, h, w]) });
  const prob = out[Object.keys(out)[0]].data;
  const seen = new Uint8Array(plane), stack = new Int32Array(plane), boxes = [];
  for (let p = 0; p < plane; p++) {
    if (seen[p] || prob[p] <= 0.3) continue;
    let top = 0; stack[top++] = p; seen[p] = 1;
    let minx = w, maxx = 0, miny = h, maxy = 0, s = 0, cnt = 0;
    while (top) {
      const q = stack[--top], y = (q / w) | 0, x = q - y * w; s += prob[q]; cnt++;
      if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
      if (x > 0 && !seen[q - 1] && prob[q - 1] > 0.3) { seen[q - 1] = 1; stack[top++] = q - 1; }
      if (x < w - 1 && !seen[q + 1] && prob[q + 1] > 0.3) { seen[q + 1] = 1; stack[top++] = q + 1; }
      if (y > 0 && !seen[q - w] && prob[q - w] > 0.3) { seen[q - w] = 1; stack[top++] = q - w; }
      if (y < h - 1 && !seen[q + w] && prob[q + w] > 0.3) { seen[q + w] = 1; stack[top++] = q + w; }
    }
    const bw = maxx - minx + 1, bh = maxy - miny + 1;
    if (Math.min(bw, bh) < 3 || s / cnt < 0.5) continue;
    const d = bw * bh * 1.6 / (2 * (bw + bh)), sx = W / w, sy = H / h;
    boxes.push({ x1: Math.max(0, (minx - d) * sx), y1: Math.max(0, (miny - d) * sy), x2: Math.min(W, (maxx + 1 + d) * sx), y2: Math.min(H, (maxy + 1 + d) * sy), score: s / cnt });
  }
  return boxes;
}

async function recognize(bitmap, b) {
  const sw = b.x2 - b.x1, sh = b.y2 - b.y1; if (sw < 4 || sh < 4) return null;
  const tw = Math.max(16, Math.min(640, Math.round(48 * sw / sh)));
  const px = pixels(bitmap, b.x1, b.y1, sw, sh, tw, 48), plane = tw * 48, data = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    data[i] = (px[i * 4 + 2] / 255 - 0.5) / 0.5; data[plane + i] = (px[i * 4 + 1] / 255 - 0.5) / 0.5; data[2 * plane + i] = (px[i * 4] / 255 - 0.5) / 0.5;
  }
  const out = await rec.run({ x: new ort.Tensor('float32', data, [1, 3, 48, tw]) });
  const t = out[Object.keys(out)[0]], [, T, C] = t.dims, p = t.data;
  // greedy CTC decode; also keeps the weakest character's probability and the runner-up for each character
  const decode = cols => {
    let txt = '', confs = 0, n = 0, prev = -1, min = 1; const alts = [];
    for (let s = 0; s < T; s++) {
      let bi = 0, bv = -1, si = 0, sv = -1; const base = s * C;
      const scan = c => { const v = p[base + c]; if (v > bv) { si = bi; sv = bv; bv = v; bi = c; } else if (v > sv) { sv = v; si = c; } };
      if (cols) { for (const c of cols) scan(c); } else { for (let c = 0; c < C; c++) scan(c); }
      if (bi !== 0 && bi !== prev) { txt += CHARS[bi]; confs += bv; n++; if (bv < min) min = bv; if (si !== 0 && sv > 0.05) alts.push([txt.length - 1, CHARS[si], +sv.toFixed(3)]); }
      prev = bi;
    }
    return [txt, n ? confs / n : 0, n ? min : 0, alts];
  };
  const [text, conf] = decode(null), [plate, pconf, pmin, alts] = decode(ALLOWED);
  return { text, conf, plate, pconf, pmin, alts, box: b, w: sw, h: sh };
}

// ---------- plate models: a detector trained on license plates, and a reader trained on plate crops ----------
// The general text reader above looks for any text, and loses a plate that is small in a wide frame. These two look
// for plates only: a YOLOv9-t detector (open-image-models, MIT) finds the plate box in the whole frame, and a small
// transformer (fast-plate-ocr, MIT) reads the crop into ten character slots. The general reader then reads the same
// crop as a second opinion. It is also the fallback when no plate box is found or these models did not load.
const PLATE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_', PLATE_SLOTS = 10, PLATE_W = 128, PLATE_H = 64;
const sessions = new Map(); // model file -> Promise<InferenceSession | null>
function session(file) {
  if (!sessions.has(file)) sessions.set(file, fetch(file).then(r => { if (!r.ok) throw new Error(file); return r.arrayBuffer(); })
    .then(buf => ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })).catch(() => null));
  return sessions.get(file);
}
// the frame (or a region of it) fitted into an S x S square on grey, as the detector was trained
function letterbox(bitmap, r, S) {
  const k = Math.min(S / r.w, S / r.h), nw = Math.max(1, Math.round(r.w * k)), nh = Math.max(1, Math.round(r.h * k)), px0 = (S - nw) >> 1, py0 = (S - nh) >> 1;
  const c = new OffscreenCanvas(S, S), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = 'rgb(114,114,114)'; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, r.x, r.y, r.w, r.h, px0, py0, nw, nh);
  return { px: g.getImageData(0, 0, S, S).data, k, px0, py0 };
}
// Several frames of the same scene as one detector input: each is lined up with the first by its middle half
// (to +-6 px at the detector's size, about +-60 px of a 4K frame) and averaged in. In place, on the first frame's pixels.
function averageInto(px, others, S) {
  const h = S >> 1, o = S >> 2, R = 6, mid = (l, m) => { const w = h + 2 * m, out = new Float32Array(w * w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) out[y * w + x] = l[(y + o - m) * S + x + o - m]; return out; };
  const ref = mid(lumOf(px), 0), acc = Float32Array.from(px), cnt = new Uint8Array(S * S).fill(1);
  for (const q of others) {
    const s = shiftOf(ref, h, h, mid(lumOf(q), R), R); if (s.edge) continue;
    for (let y = Math.max(0, -s.dy); y < Math.min(S, S - s.dy); y++) for (let x = Math.max(0, -s.dx); x < Math.min(S, S - s.dx); x++) {
      const i = (y * S + x) * 4, j = ((y + s.dy) * S + x + s.dx) * 4; acc[i] += q[j]; acc[i + 1] += q[j + 1]; acc[i + 2] += q[j + 2]; cnt[y * S + x]++;
    }
  }
  for (let p = 0; p < S * S; p++) { const i = p * 4; px[i] = acc[i] / cnt[p]; px[i + 1] = acc[i + 1] / cnt[p]; px[i + 2] = acc[i + 2] / cnt[p]; }
}
// plate boxes in the bitmap's own pixels, found inside region r (default: the whole frame). others: more frames of the
// same scene, averaged in to quieten a dark, noisy picture before the detector sees it.
async function findPlates(sess, S, bitmap, r, others) {
  r = r || { x: 0, y: 0, w: bitmap.width, h: bitmap.height };
  const lb = letterbox(bitmap, r, S), px = lb.px, plane = S * S, data = new Float32Array(3 * plane);
  if (others && others.length) averageInto(px, others.filter(f => f.width === bitmap.width && f.height === bitmap.height).map(f => letterbox(f, r, S).px), S);
  for (let i = 0; i < plane; i++) { data[i] = px[i * 4] / 255; data[plane + i] = px[i * 4 + 1] / 255; data[2 * plane + i] = px[i * 4 + 2] / 255; }
  lb.data = data;
  const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', lb.data, [1, 3, S, S]) });
  const t = out[sess.outputNames[0]], d = t.data, boxes = [];
  for (let i = 0; i < t.dims[0]; i++) { // each row: batch, x1, y1, x2, y2, class, score
    const o = i * 7, un = (v, pad, off) => (v - pad) / lb.k + off;
    const b = { x1: Math.max(0, un(d[o + 1], lb.px0, r.x)), y1: Math.max(0, un(d[o + 2], lb.py0, r.y)), x2: Math.min(bitmap.width, un(d[o + 3], lb.px0, r.x)), y2: Math.min(bitmap.height, un(d[o + 4], lb.py0, r.y)), score: d[o + 6] };
    if (b.x2 - b.x1 >= 8 && b.y2 - b.y1 >= 4) boxes.push(b);
  }
  return boxes;
}
// the plate reader's answer for one box: text, the weakest character's probability, and each character with its runner-up
async function readPlateCrop(sess, bitmap, b, lift = true) {
  const px = pixels(bitmap, b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1, PLATE_W, PLATE_H), data = new Uint8Array(PLATE_W * PLATE_H * 3);
  if (lift) liftDark(px);
  for (let i = 0, j = 0; i < px.length; i += 4) { data[j++] = px[i]; data[j++] = px[i + 1]; data[j++] = px[i + 2]; }
  const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('uint8', data, [1, PLATE_H, PLATE_W, 3]) });
  const p = out.plate.data, C = PLATE_ALPHABET.length, chars = []; let text = '', min = 1, sum = 0, padMin = 1;
  for (let s = 0; s < PLATE_SLOTS; s++) {
    let bi = 0, bv = -1, si = 0, sv = -1;
    for (let c = 0; c < C; c++) { const v = p[s * C + c]; if (v > bv) { si = bi; sv = bv; bv = v; bi = c; } else if (v > sv) { sv = v; si = c; } }
    if (PLATE_ALPHABET[bi] === '_') { if (bv < padMin) padMin = bv; continue; }
    text += PLATE_ALPHABET[bi]; sum += bv; if (bv < min) min = bv; chars.push([PLATE_ALPHABET[bi], +bv.toFixed(3), PLATE_ALPHABET[si], +sv.toFixed(3)]);
  }
  return { text, min: text ? min : 0, mean: text ? sum / text.length : 0, padMin, chars };
}
// the general text reader on the same plate, enlarged: every line it finds, plus the crop read as one line
async function textOnCrop(bitmap, b, lift = true) {
  const w = b.x2 - b.x1, h = b.y2 - b.y1, ex = 0.12, rx = Math.max(0, b.x1 - w * ex), ry = Math.max(0, b.y1 - h * ex);
  const rw = Math.min(bitmap.width - rx, w * (1 + 2 * ex)), rh = Math.min(bitmap.height - ry, h * (1 + 2 * ex)), S = Math.max(1, Math.min(8, 160 / rh));
  const c = new OffscreenCanvas(Math.max(32, Math.round(rw * S)), Math.max(32, Math.round(rh * S))), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(bitmap, rx, ry, rw, rh, 0, 0, c.width, c.height);
  if (lift) { const im = g.getImageData(0, 0, c.width, c.height); if (liftDark(im.data)) g.putImageData(im, 0, 0); }
  const crop = await createImageBitmap(c), lines = [];
  for (const bb of (await detect(crop, 640)).sort((p, q) => (q.y2 - q.y1) - (p.y2 - p.y1)).slice(0, 4)) { const r = await recognize(crop, bb); if (r && r.text) lines.push(r); }
  const whole = await recognize(crop, { x1: 0, y1: 0, x2: crop.width, y2: crop.height, score: 1 }); if (whole && whole.text) lines.push({ ...whole, whole: true });
  crop.close && crop.close();
  return lines;
}
const SURE_MIN = 0.8; // the weakest character must be at least this likely before a plate may go out with no second look
// ...and the plate must be at least this many pixels wide in the frame the reader was given. Smaller than that a
// character is under 10 px wide, and both readers can agree on the same wrong one (5 for B, A for 4, W for M): every
// wrong one-tap read on the benchmark's 222 photos was a plate under 85 px wide. A 4K phone frame shows a plate this
// wide from about 9 m; zooming or stepping closer makes a small one big enough.
const SURE_MIN_W = 90;
const READ_MIN = 0.5; // below this the plate reader is guessing. No plate is better than a wrong one to correct: on the
                      // benchmark's phone-like variants this floor removed 49 of 71 wrong guesses and 4 of 167 right ones
const boxArea = b => (b.x2 - b.x1) * (b.y2 - b.y1);
function iou(a, b) { const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1); if (w <= 0 || h <= 0) return 0; return w * h / (boxArea(a) + boxArea(b) - w * h); }
// which car: the plate that is big and near the middle of the frame, not merely the box the detector is surest of
function plateRank(b, W, H) { const d = Math.hypot((b.x1 + b.x2) / 2 - W / 2, (b.y1 + b.y2) / 2 - H / 2) / (Math.hypot(W, H) / 2); return boxArea(b) * (1 - 0.7 * d) * (0.5 + b.score); }
const knownFormat = s => PATTERNS.some(([re]) => re.test(s));
// What the two readers make of one plate box.
//   plate: the plate reader's text when it is a plausible length, else the general reader's best line, else ''.
//   sure:  both readers read the same characters, the weakest is likely enough, the plate has a known format,
//          and it is big enough in the frame.
//   small: it would have been sure but for its size.
// Formats never change a character here. They only decide whether a read may go out without a person checking it.
function judgePlate(b, r, lines) {
  const t = r.text, okLen = t.length >= 4 && t.length <= 8, linePlates = lines.map(l => l.plate).filter(Boolean);
  const agree = okLen && t.length >= 5 && linePlates.includes(t);
  if (okLen && (agree || r.min >= READ_MIN)) {
    const clear = agree && r.min >= SURE_MIN && knownFormat(t) && b.score >= 0.5, big = b.x2 - b.x1 >= SURE_MIN_W;
    return { plate: t, agree, sure: clear && big, small: clear && !big, pmin: r.min, pconf: r.mean, score: 3.4 + 1.2 * r.min + (agree ? 0.8 : 0), alts: linePlates.filter(x => x !== t && x.length >= 4 && x.length <= 8) };
  }
  const p = pickPlate(lines); // the plate reader gave no usable text: fall back to the general reader's view of the same crop
  if (p.plate && p.score >= 3.4) return { plate: p.plate, agree: false, sure: false, pmin: p.pmin ?? 0, pconf: p.pconf, score: Math.min(p.score, 4.2), alts: [] };
  return { plate: '', agree: false, sure: false, pmin: 0, pconf: 0, score: 0, alts: [] };
}
// Find the plate with the plate detector and read it with both readers. deep: a still photo, worth a closer look.
// -> null when the plate models are not loaded; otherwise { plate, sure, score, box, state, plates, cands, via: 'plate' }
// frames: more frames of the same scene (a dark camera sends a short burst). They are averaged in, for the detector
// and for the plate that ranks first.
async function plateRead(bitmap, o) {
  const det = await session(PLATE_DET), prec = await session(PLATE_REC); if (!det || !prec) return null;
  const W = bitmap.width, H = bitmap.height, frames = (o.frames || []).filter(f => f.width === W && f.height === H);
  let boxes = await findPlates(det, PLATE_S, bitmap, null, frames);
  if (!boxes.some(b => b.score >= 0.4)) {
    // nothing clear in the whole frame: look closer, the middle first, then (for a photo) four overlapping quarters
    const regions = [{ x: W * 0.25, y: H * 0.25, w: W * 0.5, h: H * 0.5 }];
    if (o.deep) for (const [fx, fy] of [[0, 0], [0.4, 0], [0, 0.4], [0.4, 0.4]]) regions.push({ x: W * fx, y: H * fy, w: W * 0.6, h: H * 0.6 });
    // a full-size phone photo (12 MP and up) has room for a plate too small for the quarters: nine overlapping ninths
    if (o.deep && Math.max(W, H) > 2600) for (const fy of [0, 0.3, 0.6]) for (const fx of [0, 0.3, 0.6]) regions.push({ x: W * fx, y: H * fy, w: W * 0.4, h: H * 0.4 });
    for (const r of regions) { if (performance.now() > o.deadline) break; boxes.push(...await findPlates(det, PLATE_S, bitmap, r, frames)); if (boxes.some(b => b.score >= 0.5)) break; }
  }
  boxes.sort((a, b) => b.score - a.score);
  const kept = []; for (const b of boxes) if (b.score >= 0.3 && !kept.some(k => iou(k, b) > 0.45)) kept.push(b);
  if (!kept.length) return { plate: '', plates: 0, cands: [], via: 'plate' };
  kept.sort((a, b) => plateRank(b, W, H) - plateRank(a, W, H));
  let best = null, stacked = 0; const cands = [];
  for (const b of kept.slice(0, 2)) {
    if (best && performance.now() > o.deadline) break;
    let src = bitmap, bb = b, made = null;
    if (frames.length && b === kept[0]) {
      // the plate and a third of its size all round, from every frame, as one quieter picture
      const mw = (b.x2 - b.x1) * 0.3, mh = (b.y2 - b.y1) * 0.3, x = Math.max(0, Math.floor(b.x1 - mw)), y = Math.max(0, Math.floor(b.y1 - mh));
      const r = { x, y, w: Math.min(W, Math.ceil(b.x2 + mw)) - x, h: Math.min(H, Math.ceil(b.y2 + mh)) - y }, st = r.w >= 16 && r.h >= 8 ? stackRegion(bitmap, frames, r) : null;
      if (st) { src = made = await createImageBitmap(st.image); bb = { x1: (b.x1 - r.x) * st.sx, y1: (b.y1 - r.y) * st.sy, x2: (b.x2 - r.x) * st.sx, y2: (b.y2 - r.y) * st.sy, score: b.score }; stacked = st.used; }
    }
    const r = await readPlateCrop(prec, src, bb, !made), lines = textOK ? await textOnCrop(src, bb, !made) : [], v = judgePlate(b, r, lines);
    made && made.close && made.close();
    if (v.plate) cands.push(v.plate, ...v.alts);
    if (v.plate && !best) { best = { ...v, box: b, lines, chars: r.chars }; if (!o.deep) break; }
  }
  if (!best) return { plate: '', plates: kept.length, cands: [...new Set(cands)], via: 'plate', stacked };
  // another plate of much the same size in view: which car is meant is the person's call, not the reader's
  const rivals = kept.filter(b => b !== best.box && b.score >= 0.5 && boxArea(b) >= 0.4 * boxArea(best.box)).length;
  const joined = best.lines.map(l => l.text.toUpperCase().replace(/[^A-Z]/g, '')).join(' ');
  let state = ''; for (const [k, st] of STATES) if (joined.includes(k)) { state = st; break; }
  if (!state) state = (FORMAT_STATE.find(([re]) => re.test(best.plate)) || [])[1] || '';
  // partial: the general reader has not arrived yet, so nothing here could be sure
  return { plate: best.plate, sure: best.sure && !rivals, small: !!best.small && !rivals, width: Math.round(best.box.x2 - best.box.x1), agree: best.agree, score: best.score, pconf: best.pconf, pmin: best.pmin, box: best.box, state, plates: kept.length, rivals, chars: best.chars, cands: [...new Set(cands)], via: 'plate', stacked, partial: !textOK };
}

// Raw outputs for tuning the rules (tools/bench). Never called by the app.
async function probe(m) {
  await init();
  const bitmap = m.bitmap, out = { w: bitmap.width, h: bitmap.height, det: {} };
  for (const S of m.det || [PLATE_S]) {
    const sess = (await session(`models/plate-det-${S}.onnx`)) || (S === PLATE_S ? await session(PLATE_DET) : null); if (!sess) { out.det[S] = { error: 'no model' }; continue; }
    const t0 = performance.now(), boxes = (await findPlates(sess, S, bitmap)).sort((a, b) => b.score - a.score).slice(0, 4), ms = Math.round(performance.now() - t0), reads = [];
    for (const b of boxes.slice(0, 3)) {
      const one = { box: [Math.round(b.x1), Math.round(b.y1), Math.round(b.x2), Math.round(b.y2)], score: +b.score.toFixed(3) };
      for (const k of m.rec || ['s']) { const rs = (await session(`models/plate-rec-${k}.onnx`)) || (k === 's' ? await session(PLATE_REC) : null); if (rs) { const t1 = performance.now(); one['rec_' + k] = await readPlateCrop(rs, bitmap, b); one['rec_' + k].ms = Math.round(performance.now() - t1); } }
      if (m.text !== false) { const t2 = performance.now(); one.text = (await textOnCrop(bitmap, b)).map(l => ({ plate: l.plate, pconf: +l.pconf.toFixed(3), pmin: +l.pmin.toFixed(3), text: l.text, h: Math.round(l.h), whole: !!l.whole })); one.textMs = Math.round(performance.now() - t2); }
      reads.push(one);
    }
    out.det[S] = { ms, reads };
  }
  bitmap.close && bitmap.close();
  return out;
}

const PATTERNS = [
  [/^[A-Z]{3}\d{4}$/, 3],          // NY, PA, TX, OH, MI, GA, NC, VA passenger
  [/^\d{5}[A-Z]{2}$/, 2.6],        // NY commercial
  [/^T\d{6}C$/, 3],                // NY taxi
  [/^[A-Z]\d{2}[A-Z]{3}$/, 2.6],    // NJ since 1999 (A12-BCD)
  [/^[A-Z]{3}\d{2}[A-Z]$/, 2.3],    // NJ before that (ABC-12D), still on the road
  [/^\d[A-Z]{3}\d{3}$/, 2.2],       // CA
  [/^[A-Z]{2}\d{5}$/, 2],          // CT, IL
  [/^\d[A-Z]{2}\d{3,4}$/, 2],
  [/^[A-Z]{4}\d{2}$/, 1.5],         // FL
  [/^\d[A-Z]{3}\d{2}$/, 1.5],       // MA
  [/^[A-Z]{3}\d{3}$/, 1.1], [/^\d{3}[A-Z]{3}$/, 1.1], [/^[A-Z]{2}\d{4}[A-Z]?$/, 1.0]];
const STATES = [['NEWYORK', 'NY'], ['EMPIRE', 'NY'], ['EXCELSIOR', 'NY'], ['NEWJERSEY', 'NJ'], ['GARDEN', 'NJ'], ['PENNSYLVANIA', 'PA'], ['VISITPA', 'PA'], ['CONNECTICUT', 'CT'], ['CONSTITUTION', 'CT'], ['FLORIDA', 'FL'], ['SUNSHINE', 'FL'], ['MASSACHUSETTS', 'MA'], ['VIRGINIA', 'VA'], ['MARYLAND', 'MD'], ['DELAWARE', 'DE'], ['VERMONT', 'VT'], ['MAINE', 'ME'], ['TEXAS', 'TX'], ['CALIFORNIA', 'CA'], ['OHIO', 'OH'], ['NORTHCAROLINA', 'NC'], ['GEORGIA', 'GA'], ['ILLINOIS', 'IL'], ['MICHIGAN', 'MI'], ['RHODEISLAND', 'RI'], ['NEWHAMPSHIRE', 'NH'], ['LIVEFREE', 'NH'], ['QUEBEC', 'QC'], ['ONTARIO', 'ON']];

const FORMAT_STATE = [[/^[A-Z]\d{2}[A-Z]{3}$/, 'NJ'], [/^[A-Z]{3}\d{2}[A-Z]$/, 'NJ'], [/^\d[A-Z]{3}\d{3}$/, 'CA'], [/^[A-Z]{4}\d{2}$/, 'FL'], [/^\d[A-Z]{3}\d{2}$/, 'MA']];
const GENERIC = 1.3, SIGNLIKE = /\d(AM|PM)|\d(ST|ND|RD|TH|AV|AVE)$|^(ST|AVE?)\d/;
function pickPlate(lines) {
  let best = null;
  for (const L of lines) {
    const s = L.plate;
    if (s.length < 4 || s.length > 8 || !/\d/.test(s)) continue;
    let score = L.pconf * 2, w = 0;
    // a format match only counts when no character is a coin flip (benchmark: wrong reads 6.3% -> 2.7%)
    if ((L.pmin ?? 1) >= 0.6) for (const [re, wgt] of PATTERNS) if (re.test(s)) { w = wgt; break; }
    // any other US format: 5-8 letters and digits, every character read confidently, and not sign text (2AM, 4TH, 103RD)
    if (!w && /[A-Z]/.test(s) && s.length >= 5 && (L.pmin ?? 0) >= 0.9 && !SIGNLIKE.test(s)) w = GENERIC;
    score += w || (/[A-Z]/.test(s) ? 0.8 : 0);
    const ar = L.w / Math.max(1, L.h); if (ar >= 1.8 && ar <= 9) score += 0.5;
    if (!best || score > best.score) best = { score, w, L };
  }
  const joined = lines.map(L => L.text.toUpperCase().replace(/[^A-Z]/g, '')).join(' ');
  let state = '';
  for (const [k, st] of STATES) if (joined.includes(k)) { state = st; break; }
  // no state name readable: some formats only exist in one state
  if (!state && best) state = (FORMAT_STATE.find(([re]) => re.test(best.L.plate)) || [])[1] || '';
  return best ? { plate: best.L.plate, pconf: best.L.pconf, pmin: best.L.pmin, score: best.score, w: best.w, box: best.L.box, state } : { plate: '', pconf: 0, score: 0, box: null, state };
}

// a read good enough to stop looking: a clear read of a standard plate format
const enough = p => p.score >= 4.6 || (p.w >= 2 && p.pconf >= 0.9) || (p.w === GENERIC && (p.pmin ?? 0) >= 0.95);
// partial plate reads: digits present but not a full plate pattern
function partials(lines) {
  return lines.filter(l => l.plate.length >= 3 && (l.plate.match(/\d/g) || []).length >= 2 && !PATTERNS.some(([re]) => re.test(l.plate)))
    .sort((a, b) => b.pconf - a.pconf).slice(0, 3);
}
// how many characters of the partial read survive, in order, in the refined read
function overlap(a, b) {
  const dp = Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) { let prev = 0; for (let j = 1; j <= b.length; j++) { const tmp = dp[j]; dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]); prev = tmp; } }
  return dp[b.length];
}
// re-read a partial: widen the box, enlarge it, and try a few rotations (tilted plates)
async function refine(bitmap, b, partial, trace, deadline = Infinity) {
  const cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2, w = b.x2 - b.x1, h = b.y2 - b.y1;
  const need = Math.min(3, (partial || '').length);
  let best = null;
  for (const ex of [1.4, 1.8, 2.3]) for (const ang of [0, 8, -8, 14, -14, 20, -20]) {
    if (performance.now() > deadline) return best;
    const rw = w * ex + 12, rh = h * ex * 0.75 + 12, S = Math.max(2, Math.min(6, 200 / rh));
    const c = new OffscreenCanvas(Math.round(rw * S), Math.round(rh * S)), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
    g.translate(c.width / 2, c.height / 2); g.rotate(ang * Math.PI / 180); g.scale(S, S);
    g.drawImage(bitmap, cx - rw / 2, cy - rh / 2, rw, rh, -rw / 2, -rh / 2, rw, rh);
    const crop = await createImageBitmap(c);
    const lines = [];
    for (const bb of (await detect(crop, 960)).slice(0, 4)) { const r = await recognize(crop, bb); if (r && r.text) lines.push(r); }
    const whole = await recognize(crop, { x1: 0, y1: 0, x2: crop.width, y2: crop.height, score: 1 });
    if (whole && whole.text) lines.push(whole);
    crop.close && crop.close();
    const p = pickPlate(lines.filter(l => !partial || overlap(partial, l.plate) >= need));
    if (trace && p.plate) trace.push(['refine', partial, p.plate, +p.score.toFixed(2), ex, ang]);
    if (p.plate && p.score >= 3.4 && (!best || p.score > best.score)) best = { ...p, box: { x1: cx - rw / 2, y1: cy - rh / 2, x2: cx + rw / 2, y2: cy + rh / 2 } };
    if (best && enough(best)) return best;
  }
  return best;
}
async function readLines(bitmap, maxSide, maxLines) {
  const boxes = (await detect(bitmap, maxSide)).sort((a, b) => b.score - a.score).slice(0, maxLines);
  const lines = [];
  for (const b of boxes) { const r = await recognize(bitmap, b); if (r && r.text) lines.push(r); }
  return lines;
}
// second pass for small or far plates: 3x3 overlapping tiles, each enlarged 2x
async function zoomPass(bitmap, trace, deadline = Infinity) {
  const W = bitmap.width, H = bitmap.height, n = 3, tw = Math.round(W / n * 1.35), th = Math.round(H / n * 1.35);
  let best = null;
  for (let j = n - 1; j >= 0; j--) for (let i = 0; i < n; i++) {
    if (performance.now() > deadline) return best;
    const x0 = Math.max(0, Math.min(W - tw, Math.round(i * W / n - (tw - W / n) / 2)));
    const y0 = Math.max(0, Math.min(H - th, Math.round(j * H / n - (th - H / n) / 2)));
    const c = new OffscreenCanvas(tw * 2, th * 2), g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, x0, y0, tw, th, 0, 0, tw * 2, th * 2);
    const tile = await createImageBitmap(c);
    const lines = await readLines(tile, 1280, 12);
    tile.close && tile.close();
    const toOrig = b => ({ x1: x0 + b.x1 / 2, y1: y0 + b.y1 / 2, x2: x0 + b.x2 / 2, y2: y0 + b.y2 / 2 });
    const p = pickPlate(lines);
    if (trace && p.plate) trace.push(['tile', i, j, p.plate, +p.score.toFixed(2)]);
    if (p.plate && p.score >= 3.4 && (!best || p.score > best.score)) best = { ...p, box: toOrig(p.box) };
    for (const l of partials(lines)) {
      const r = await refine(bitmap, toOrig(l.box), l.plate, trace, deadline);
      if (r && (!best || r.score > best.score)) best = r;
    }
    if (best && enough(best)) return best;
  }
  return best;
}

onmessage = async e => {
  const m = e.data;
  if (m.type === 'init') { init(); return; }
  if (m.type === 'state') { postMessage({ type: 'state', id: m.id, plateModels: plateOK, textReader: textOK }); return; }
  if (m.type === 'probe') { try { postMessage({ type: 'result', id: m.id, ...(await probe(m)) }); } catch (err) { postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) }); } return; }
  if (m.type === 'read') {
    try {
      // The plate models are enough to start reading. The general reader keeps downloading behind them (init), and is
      // waited for only when it is all there is: the plate models failed, or the caller asked for it alone.
      init();
      const plateErr = await initPlate().then(() => null, e => e);
      if (plateErr || m.reader === 'text') await initText();
      const t0 = performance.now(), deadline = t0 + (m.budgetMs ?? (m.zoom ? 8000 : 1500));
      // 1. the plate models. m.reader 'text' skips them (how the app read before; kept for comparison in tools/bench)
      const pr = m.reader === 'text' ? null : await plateRead(m.bitmap, { deadline, deep: !!m.zoom, frames: m.frames });
      const found = pr && pr.plate;
      // 2. the general text reader: when they found nothing or are not loaded, and when the caller wants the other
      //    text in the picture too (street signs, a company name). Not on a live frame the plate models have
      //    already searched: it would take a second or more to say, at best, "maybe", while the rider is aiming.
      let wantText = m.live && pr ? false : !found || m.wantText || m.maxLines > 16;
      // Still downloading? A live frame never waits for it. A photo waits a few seconds, then goes on without:
      // the plate (if any) is shown for checking, and the result says it was partial.
      if (wantText && !textOK) wantText = m.live ? false : await Promise.race([initText().then(() => true, () => false), new Promise(ok => setTimeout(() => ok(false), m.textWaitMs ?? 6000))]);
      const lines = wantText ? await readLines(m.bitmap, m.maxSide || 1280, m.maxLines || 24) : [];
      let plate = pickPlate(lines); const trace = m.debug ? [['base', plate.plate, +plate.score.toFixed(2)]] : null;
      if (!found && (m.zoom || m.refine) && !enough(plate)) {
        for (const l of partials(lines)) { if (performance.now() > deadline) break; const r = await refine(m.bitmap, l.box, l.plate, trace, deadline); if (r && r.score > plate.score) plate = { ...r, state: r.state || plate.state, zoomed: true }; if (enough(plate)) break; }
        if (m.zoom && !enough(plate)) { const z = await zoomPass(m.bitmap, trace, deadline); if (z && z.score > plate.score) plate = { ...z, state: z.state || plate.state, zoomed: true }; }
      }
      // merge words that sit on the same row into one line (company names, street signs)
      const rows = [];
      for (const l of [...lines].sort((a, b) => (a.box.y1 + a.box.y2) - (b.box.y1 + b.box.y2))) {
        const yc = (l.box.y1 + l.box.y2) / 2;
        const row = rows.find(r => Math.abs(r.yc - yc) < 0.45 * Math.max(r.h, l.h) && l.h / r.h > 0.6 && l.h / r.h < 1.6);
        if (row) row.items.push(l); else rows.push({ yc, h: l.h, items: [l] });
      }
      const merged = [];
      for (const r of rows) {
        r.items.sort((a, b) => a.box.x1 - b.box.x1);
        let cur = null;
        for (const it of r.items) {
          if (cur && it.box.x1 - cur.box.x2 < 1.3 * Math.max(cur.h, it.h)) { cur.text += ' ' + it.text; cur.conf = Math.min(cur.conf, it.conf); cur.box = { x1: cur.box.x1, y1: Math.min(cur.box.y1, it.box.y1), x2: it.box.x2, y2: Math.max(cur.box.y2, it.box.y2) }; cur.w = cur.box.x2 - cur.box.x1; }
          else { cur && merged.push(cur); cur = { text: it.text, conf: it.conf, h: it.h, w: it.w, box: { ...it.box } }; }
        }
        cur && merged.push(cur);
      }
      m.bitmap.close && m.bitmap.close(); for (const f of m.frames || []) f.close && f.close();
      // a plate the plate models found wins. One only the general reader found, after the plate models looked and
      // saw no plate, is never sure on its own.
      if (found) plate = { ...pr, state: pr.state || plate.state };
      else if (pr) plate = { ...plate, sure: false, via: 'text', plates: pr.plates, cands: pr.cands, stacked: pr.stacked, partial: !wantText && !textOK };
      postMessage({ type: 'result', id: m.id, ...plate, lines: lines.map(l => ({ text: l.text, conf: l.conf, plate: l.plate, pconf: l.pconf, pmin: l.pmin, alts: l.alts, h: l.h, w: l.w, box: l.box })), rows: merged, trace, ms: Math.round(performance.now() - t0) });
    } catch (err) { postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) }); }
  }
};
