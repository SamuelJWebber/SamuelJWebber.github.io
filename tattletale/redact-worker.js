/* TattleTale NYC: finds every plate and every face in a picture, so a record can cover them before it is shared.
   Started only while a record is being made, ended afterwards. Runs on the phone: ONNX Runtime Web, the plate
   detector the reader already uses (models/plate-det.onnx, from the reader's cache when it is there) and a small face
   detector (models/face-det.onnx, OpenCV Zoo's YuNet). The geometry and decoding live in lib/redact.js.
   Messages in:  {type:'init'} | {type:'detect', id, bitmap, tune?, readBoxes?}
   Messages out: {type:'ready', ms} | {type:'result', id, plates, faces, runs, ms} | {type:'error', id?, message}
   Any error is reported, never swallowed: the page then leaves the photos out of the record (fail closed). */
importScripts('vendor/ort.wasm.min.js', 'lib/redact.js');
ort.env.wasm.wasmPaths = new URL('vendor/', self.location).href;
ort.env.wasm.numThreads = 1;
const MODEL_CACHE = 'tt-models-1', WASM = 'vendor/ort-wasm-simd-threaded.wasm', PLATE = 'models/plate-det.onnx', FACE = 'models/face-det.onnx';
const OPTS = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
const T = self.TTRedact;

// the reader's own cache first (ocr-worker.js keeps the runtime and the plate detector there); what is fetched is kept
async function bytes(url) {
  const abs = new URL(url, self.location).href, cache = self.caches ? await caches.open(MODEL_CACHE).catch(() => null) : null;
  const kept = cache ? await cache.match(abs).catch(() => null) : null, res = kept || await fetch(url);
  if (!res.ok) throw new Error('Could not load ' + url);
  const buf = await res.arrayBuffer();
  if (cache && !kept) cache.put(abs, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return buf;
}
let ready = null, plateSess = null, faceSess = null;
function init() {
  ready ||= (async () => {
    const t0 = performance.now();
    const [w, p, f] = await Promise.all([bytes(WASM), bytes(PLATE), bytes(FACE)]);
    ort.env.wasm.wasmBinary = w;
    plateSess = await ort.InferenceSession.create(p, OPTS);
    faceSess = await ort.InferenceSession.create(f, OPTS);
    return Math.round(performance.now() - t0);
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

// one region of the bitmap, fitted into S x S (flipped left to right when region.mirror), as the model's input tensor
function input(bitmap, region, S, fill, bgr, lut) {
  const lb = T.letterbox(region.w, region.h, S), c = new OffscreenCanvas(S, S), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = fill; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high';
  if (region.mirror) { g.translate(lb.px0 + lb.px0 + lb.nw, 0); g.scale(-1, 1); }
  g.drawImage(bitmap, region.x, region.y, region.w, region.h, lb.px0, lb.py0, lb.nw, lb.nh);
  const px = g.getImageData(0, 0, S, S).data, plane = S * S, data = new Float32Array(3 * plane);
  if (lut) for (let y = lb.py0; y < lb.py0 + lb.nh; y++) for (let i = (y * S + lb.px0) * 4, e = i + lb.nw * 4; i < e; i += 4) { px[i] = lut[px[i]]; px[i + 1] = lut[px[i + 1]]; px[i + 2] = lut[px[i + 2]]; }
  if (bgr) for (let i = 0; i < plane; i++) { data[i] = px[i * 4 + 2]; data[plane + i] = px[i * 4 + 1]; data[2 * plane + i] = px[i * 4]; }
  else for (let i = 0; i < plane; i++) { data[i] = px[i * 4] / 255; data[plane + i] = px[i * 4 + 1] / 255; data[2 * plane + i] = px[i * 4 + 2] / 255; }
  return { lb, tensor: new ort.Tensor('float32', data, [1, 3, S, S]) };
}
async function plates(bitmap, tune) {
  const W = bitmap.width, H = bitmap.height, out = [], t = tune.plate;
  for (const r of T.tiles(W, H, t.tile, t.overlap)) {
    const { lb, tensor } = input(bitmap, r, t.S, 'rgb(114,114,114)', false);
    const o = await plateSess.run({ [plateSess.inputNames[0]]: tensor }), y = o[plateSess.outputNames[0]];
    out.push(...T.decodePlates(y.data, y.dims[0], lb, r, t.min, W, H));
  }
  return out;
}
async function faces(bitmap, tune) {
  const W = bitmap.width, H = bitmap.height, out = [], t = tune.face;
  for (const r of T.faceRegions(W, H, t)) {
    const { lb, tensor } = input(bitmap, r, t.S, '#000', true);
    const o = await faceSess.run({ [faceSess.inputNames[0]]: tensor }), arr = {};
    for (const k of faceSess.outputNames) arr[k] = o[k].data;
    out.push(...T.decodeFaceRegion(arr, t.S, lb, r, T.faceFloor(t), W, H)); // t.min unless glass rule 1 is on (off in the app)
  }
  return out;
}
// rules 2 and 3 of HIDING-SPEC.md's fourth measurement, only when tune.face.glass asks for them (the app's TUNE does
// not): the glass above each real plate read again, enlarged (zoom) and after a tone change (tone). found: the plate
// boxes just detected; readBoxes: the plate reader's own boxes, when the page sends them.
function brightness(bitmap, r) { // a 256-bin histogram of one region's brightness, from a copy at most 256 px on a side
  const k = Math.min(1, 256 / Math.max(r.x2 - r.x1, r.y2 - r.y1)), w = Math.max(1, Math.round((r.x2 - r.x1) * k)), h = Math.max(1, Math.round((r.y2 - r.y1) * k));
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bitmap, r.x1, r.y1, r.x2 - r.x1, r.y2 - r.y1, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) hist[Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2])]++;
  return hist;
}
async function glassFaces(bitmap, tune, found, readBoxes) {
  const W = bitmap.width, H = bitmap.height, t = tune.face, gl = t.glass, passes = T.glassPasses(gl, t), out = [];
  if (!passes.length) return { faces: out, runs: 0 };
  const makers = [...found.filter(b => b.score >= gl.plateMin && T.crediblePlate(b, W, H, tune.plate)), ...(readBoxes || [])];
  const regions = T.glassReadRegions(T.glassRegions(makers, W, H, gl)), floor = T.faceFloor(t), hists = new Map();
  let runs = 0;
  for (const pass of passes) for (const r of T.glassTiles(regions, pass, t.overlap)) {
    let lut = null;
    if (pass.gamma || pass.stretch) {
      if (pass.stretch && !hists.has(r.glass)) hists.set(r.glass, brightness(bitmap, regions[r.glass]));
      lut = T.toneLUT({ ...(pass.stretch ? T.toneRange(hists.get(r.glass), pass.stretch) : {}), gamma: pass.gamma });
    }
    const { lb, tensor } = input(bitmap, r, t.S, '#000', true, lut);
    const o = await faceSess.run({ [faceSess.inputNames[0]]: tensor }), arr = {};
    for (const k of faceSess.outputNames) arr[k] = o[k].data;
    out.push(...T.decodeFaceRegion(arr, t.S, lb, r, floor, W, H)); runs++;
  }
  return { faces: out, runs };
}
self.onmessage = async e => {
  const m = e.data;
  if (m.type === 'init') { try { const ms = await init(); postMessage({ type: 'ready', ms }); } catch (err) { postMessage({ type: 'error', message: String(err && err.message || err) }); } return; }
  if (m.type === 'detect') {
    const t0 = performance.now();
    try {
      await init();
      const tune = m.tune || T.TUNE, bmp = m.bitmap;
      const t1 = performance.now(), p = await plates(bmp, tune), t2 = performance.now(), f = await faces(bmp, tune), t3 = performance.now();
      const runs = T.tiles(bmp.width, bmp.height, tune.plate.tile, tune.plate.overlap).length + T.faceRegions(bmp.width, bmp.height, tune.face).length;
      if (tune.face.glass && T.glassPasses(tune.face.glass, tune.face).length) { // off in the app: its TUNE has no glass
        const g = await glassFaces(bmp, tune, p, m.readBoxes), t4 = performance.now();
        bmp.close && bmp.close();
        postMessage({ type: 'result', id: m.id, plates: p, faces: [...f, ...g.faces], runs: runs + g.runs, glassRuns: g.runs, ms: Math.round(t4 - t0), plateMs: Math.round(t2 - t1), faceMs: Math.round(t3 - t2), glassMs: Math.round(t4 - t3) });
        return;
      }
      bmp.close && bmp.close();
      postMessage({ type: 'result', id: m.id, plates: p, faces: f, runs, ms: Math.round(t3 - t0), plateMs: Math.round(t2 - t1), faceMs: Math.round(t3 - t2) });
    } catch (err) { postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) }); }
  }
};
