/* TattleTale NYC: finds every plate and every face in a picture, so a record can cover them before it is shared.
   Started only while a record is being made, ended afterwards. Runs on the phone: ONNX Runtime Web, the plate
   detector the reader already uses (models/plate-det.onnx, from the reader's cache when it is there) and a small face
   detector (models/face-det.onnx, OpenCV Zoo's YuNet). The geometry and decoding live in lib/redact.js.
   Messages in:  {type:'init'} | {type:'detect', id, bitmap, tune?}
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
function input(bitmap, region, S, fill, bgr) {
  const lb = T.letterbox(region.w, region.h, S), c = new OffscreenCanvas(S, S), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = fill; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high';
  if (region.mirror) { g.translate(lb.px0 + lb.px0 + lb.nw, 0); g.scale(-1, 1); }
  g.drawImage(bitmap, region.x, region.y, region.w, region.h, lb.px0, lb.py0, lb.nw, lb.nh);
  const px = g.getImageData(0, 0, S, S).data, plane = S * S, data = new Float32Array(3 * plane);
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
    out.push(...T.decodeFaceRegion(arr, t.S, lb, r, t.min, W, H));
  }
  return out;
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
      bmp.close && bmp.close();
      postMessage({ type: 'result', id: m.id, plates: p, faces: f, runs, ms: Math.round(t3 - t0), plateMs: Math.round(t2 - t1), faceMs: Math.round(t3 - t2) });
    } catch (err) { postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) }); }
  }
};
