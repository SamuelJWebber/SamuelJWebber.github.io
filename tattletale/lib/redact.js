/* TattleTale NYC: covering plates and faces before a record is shared. The pure parts: where the caption strip starts,
   the tiles each detector reads, decoding the two detectors' outputs from typed arrays, growing and merging boxes, and
   checking that a region is fully covered. The detectors themselves run in redact-worker.js.
   Tuned to hide too much rather than too little: low score floors, every box grown, the picture read whole and in
   overlapping tiles, every plate and every face (not only the reported car's), each covered by a solid block.
   A classic script: window.TTRedact in the browser and in redact-worker.js, module.exports under Node (tools/tests). */
(function (root) {
  'use strict';

  // ---------- the caption strip ----------
  // app.js captioned() prints the plate, the block and the time in a black strip of max(28, round(h * 0.045)) rows
  // under a picture h rows high. A record must cut it off exactly: it holds the plate as text.
  const STRIP = { min: 28, k: 0.045 };
  const stripRows = h => Math.max(STRIP.min, Math.round(h * STRIP.k));
  // the picture's own height inside a stored photo of height H, or null when no picture height gives H (then the
  // photo did not come from captioned(), and nothing can say where its caption is: the caller leaves it out)
  function imageHeight(H) {
    H = Math.round(+H); if (!(H > STRIP.min)) return null;
    let lo = 1, hi = H; // h + stripRows(h) grows strictly with h, so a binary search finds the one h, if there is one
    while (lo < hi) { const mid = (lo + hi) >> 1; if (mid + stripRows(mid) < H) lo = mid + 1; else hi = mid; }
    return lo + stripRows(lo) === H ? lo : null;
  }

  // ---------- tuning: chosen on the photos that are not held out (tt-follow/FINDINGS.md) ----------
  // face.small: the side of an extra pass of smaller tiles, each enlarged to the detector's S (0: none);
  // face.mirror: every face region also read flipped left to right; face.low: wider margins for a low-score face.
  // The face values were chosen on the 26 tuning photos by tools/bench/HIDING-SPEC.md (second measurement, 2026-12-15).
  // The limits and mergeIoU were chosen by its third measurement, on those photos and the 30 of the second.
  const TUNE = {
    plate: { S: 384, tile: 768, overlap: 0.25, min: 0.05, grow: { x: 0.25, y: 0.45, px: 6 }, limit: { area: 0.06, tall: 0.9 } },
    face: { S: 640, tile: 640, overlap: 0.25, min: 0.3, grow: { x: 0.3, top: 0.5, bottom: 0.25, px: 6 }, small: 320, smallOverlap: 0.25, mirror: false, low: { below: 0.5, grow: { x: 0.45, top: 0.7, bottom: 0.35, px: 8 } }, limit: { smallShare: 0.4, bigShare: 0.25, bigScore: 0.8 } },
    // covers are joined into one rectangle only when they overlap by more than this (IoU), or one lies inside the other.
    // Joined at any overlap (0, until 2026-12-15), scattered boxes chained into rectangles far larger than any of them;
    // every box is drawn either way, so nothing is less hidden.
    mergeIoU: 0.3,
  };
  // ---------- boxes of impossible size (HIDING-SPEC.md, third measurement, 2026-12-15) ----------
  // A few detector boxes are of a size no face or plate has where they were found, and one of them can black out a
  // whole picture. face.limit = { smallShare, bigShare, bigScore }, plate.limit = { area, tall }; no limit object, no rule.
  // (a) a face box from the enlarged pass ('small') longer than smallShare of that pass's tile side: that pass exists
  //     to enlarge small faces, and a face that fills its tile is read by the other passes too;
  // (b) a face box from the other passes longer than bigShare of the picture's shorter side, unless it scores bigScore;
  // (c) a plate box that covers more than `area` of the picture and is taller than `tall` times its width.
  // A box the plate reader itself read (readBoxes) is never tested.
  function credibleFace(b, W, H, f) {
    const lim = f && f.limit; if (!lim) return true;
    const side = Math.max(b.x2 - b.x1, b.y2 - b.y1);
    if (String(b.pass || 'base').indexOf('small') === 0) return !(lim.smallShare > 0) || side <= lim.smallShare * f.small;
    return !(lim.bigShare > 0) || side <= lim.bigShare * Math.min(W, H) || b.score >= lim.bigScore;
  }
  // ---------- a car's glass (HIDING-SPEC.md, fourth measurement, 2026-12-15): OFF unless TUNE.face.glass is set ----------
  // Every face the covers have left visible was behind glass. A glass region is where a windshield or rear window
  // lies above a plate seen roughly head on: `wide` plate widths across, centred on the plate, from up[0] to up[1]
  // plate widths above its top edge. face.glass = { floor, plateMin, wide, up: [near, far], band: [near, far, wide] }.
  // floor: inside a glass region a face box counts from this score (below face.min); plateMin: only plate boxes of
  // at least this score make a region (the reader's own boxes always do); band: a cover that needs no detector,
  // over where heads sit behind the glass of the reported car (the reader's box only), kind 'glass'.
  function glassRegions(plates, W, H, g) {
    return (plates || []).map(p => {
      const w = p.x2 - p.x1, cx = (p.x1 + p.x2) / 2;
      return { x1: Math.max(0, cx - g.wide * w / 2), x2: Math.min(W, cx + g.wide * w / 2), y1: Math.max(0, p.y1 - g.up[1] * w), y2: Math.max(0, p.y1 - g.up[0] * w) };
    }).filter(r => r.x2 - r.x1 >= 2 && r.y2 - r.y1 >= 2);
  }
  // the floor the worker decodes face boxes at: face.min, or the glass floor when rule 1 sets a lower one (planCovers
  // then keeps a box under face.min only inside a glass region). Without it rule 1 would never see a box to keep.
  const faceFloor = f => (f.glass && f.glass.floor > 0 ? Math.min(f.min, f.glass.floor) : f.min);
  const centreIn = (b, r) => { const x = (b.x1 + b.x2) / 2, y = (b.y1 + b.y2) / 2; return x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2; };
  // the band over the heads behind the glass of the car whose plate the reader read: [near, far, wide] in plate widths
  function glassBand(readBox, W, H, band) {
    const w = readBox.x2 - readBox.x1, cx = (readBox.x1 + readBox.x2) / 2;
    const b = { x1: Math.max(0, cx - band[2] * w / 2), x2: Math.min(W, cx + band[2] * w / 2), y1: Math.max(0, readBox.y1 - band[1] * w), y2: Math.max(0, readBox.y1 - band[0] * w) };
    return b.x2 - b.x1 >= 2 && b.y2 - b.y1 >= 2 ? b : null;
  }
  // ---------- rules 2 and 3 of the fourth measurement: the glass read again (OFF unless face.glass.zoom / .tone) ----------
  // glass.zoom: 320 or 200: the glass regions read again in tiles of that many px, each enlarged to the detector's S
  // (rule 2). glass.tone = { gamma, stretch: [lowPct, highPct] }: the regions read again after a tone change (rule 3):
  // the region's own brightness range stretched between those percentiles, then gamma (0.5 lifts shadow); either
  // alone or both. The toned read uses rule 2's tiles when zoom is set, else tiles of face.small px (the enlarged
  // pass the whole picture already gets). glass.passes (the bench only): an explicit list of { tile, gamma, stretch }.
  // A box from these reads is a face box like any other: the floor is face.min, or glass.floor inside a region.
  function glassPasses(g, f) {
    if (!g) return [];
    const tone = g.tone && (g.tone.gamma > 0 || g.tone.stretch) ? g.tone : null, side = g.zoom > 0 ? g.zoom : (f && f.small) || (f && f.tile) || 320;
    const list = Array.isArray(g.passes) ? g.passes : [...(g.zoom > 0 ? [{ tile: g.zoom }] : []), ...(tone ? [{ tile: side, gamma: tone.gamma, stretch: tone.stretch }] : [])];
    return list.filter(p => p && p.tile > 0).map(p => {
      const gamma = p.gamma > 0 && p.gamma !== 1 ? p.gamma : null, stretch = Array.isArray(p.stretch) ? p.stretch : null;
      return { tile: p.tile, gamma, stretch, name: 'glass' + p.tile + (gamma ? 'g' : '') + (stretch ? 's' : '') };
    });
  }
  // the regions to read: whole pixels, and a region nearly the same as an earlier one (the same plate found in two
  // tiles) only once
  function glassReadRegions(regions) {
    const out = [];
    for (const r of regions || []) {
      const q = { x1: Math.floor(r.x1), y1: Math.floor(r.y1), x2: Math.ceil(r.x2), y2: Math.ceil(r.y2) };
      if (q.x2 - q.x1 >= 8 && q.y2 - q.y1 >= 8 && !out.some(o => iou(o, q) > 0.7)) out.push(q);
    }
    return out;
  }
  // one pass's tiles over the regions (as glassReadRegions gives them): squares of pass.tile px, overlapping, each
  // inside its region; a region smaller than a tile is read whole. Each tile carries the pass name and its region.
  function glassTiles(regions, pass, overlap = 0.25) {
    const out = [];
    (regions || []).forEach((r, k) => {
      const rw = r.x2 - r.x1, rh = r.y2 - r.y1;
      for (const y of starts(rh, pass.tile, overlap)) for (const x of starts(rw, pass.tile, overlap)) out.push({ x: r.x1 + x, y: r.y1 + y, w: Math.min(pass.tile, rw - x), h: Math.min(pass.tile, rh - y), pass: pass.name, glass: k });
    });
    return out;
  }
  // the darkest and brightest levels to stretch between: the low and high percentiles of a 256-bin brightness histogram
  function toneRange(hist, pct) {
    let n = 0; for (let i = 0; i < 256; i++) n += hist[i] || 0;
    if (!(n > 0) || !pct) return { lo: 0, hi: 255 };
    const at = q => { let c = 0; for (let i = 0; i < 256; i++) { c += hist[i] || 0; if (c >= q * n) return i; } return 255; };
    const lo = at(pct[0] / 100), hi = at(pct[1] / 100);
    return hi > lo ? { lo, hi } : { lo: 0, hi: 255 };
  }
  // level -> level: stretched from [lo, hi] to [0, 255], then gamma (out = in ^ gamma on a 0 to 1 scale)
  function toneLUT(o) {
    const lo = o && o.lo != null ? o.lo : 0, hi = o && o.hi != null ? o.hi : 255, gamma = o && o.gamma > 0 ? o.gamma : 1, lut = new Uint8Array(256);
    for (let i = 0; i < 256; i++) lut[i] = Math.round(255 * Math.pow(Math.min(1, Math.max(0, (i - lo) / (hi - lo))), gamma));
    return lut;
  }
  function crediblePlate(b, W, H, p) {
    const lim = p && p.limit; if (!lim) return true;
    const w = b.x2 - b.x1, h = b.y2 - b.y1;
    return !(w * h > lim.area * W * H && h > lim.tall * w);
  }

  // ---------- tiles ----------
  // evenly spaced starts so the last tile ends at the edge; neighbours overlap by at least `overlap`
  function starts(L, side, overlap) {
    if (L <= side) return [0];
    const step = Math.max(1, Math.floor(side * (1 - overlap))), n = Math.ceil((L - side) / step) + 1;
    return Array.from({ length: n }, (_, i) => Math.round(i * (L - side) / (n - 1)));
  }
  // the whole picture first, then square tiles of `side` px read at the detector's own size (small things get bigger)
  function tiles(W, H, side, overlap = 0.25) {
    const out = [{ x: 0, y: 0, w: W, h: H, whole: true }];
    if (Math.max(W, H) <= side * 1.15) return out;
    for (const y of starts(H, side, overlap)) for (const x of starts(W, side, overlap)) out.push({ x, y, w: Math.min(side, W - x), h: Math.min(side, H - y) });
    return out;
  }
  // every region the face detector reads, each named by its pass: 'base' (the whole picture and tile-px tiles),
  // 'small' (small-px tiles, enlarged to S: a 20 px face is read at 40 px), and the same with '-m' when mirrored
  function faceRegions(W, H, f) {
    const base = tiles(W, H, f.tile, f.overlap).map(r => ({ ...r, pass: 'base' }));
    const small = f.small > 0 ? tiles(W, H, f.small, f.smallOverlap ?? f.overlap).filter(r => !r.whole).map(r => ({ ...r, pass: 'small' })) : [];
    const one = [...base, ...small];
    return f.mirror ? [...one, ...one.map(r => ({ ...r, pass: r.pass + '-m', mirror: true }))] : one;
  }
  // a box found in a region that was read flipped left to right, put back where it is in the picture
  function unmirror(b, region, W) {
    const e = region.x + region.x + region.w;
    return { ...b, x1: Math.max(0, e - b.x2), x2: Math.min(W, e - b.x1) };
  }
  // a region fitted into an S x S square, aspect kept, centred (the way both detectors are fed)
  function letterbox(rw, rh, S) {
    const k = Math.min(S / rw, S / rh), nw = Math.max(1, Math.round(rw * k)), nh = Math.max(1, Math.round(rh * k));
    return { k, nw, nh, px0: (S - nw) >> 1, py0: (S - nh) >> 1 };
  }

  // ---------- decoding ----------
  // plate-det.onnx (YOLOv9-t end2end): rows of [batch, x1, y1, x2, y2, class, score] in the S x S input
  function decodePlates(data, rows, lb, region, min, W, H) {
    const out = [];
    for (let i = 0; i < rows; i++) {
      const o = i * 7, score = data[o + 6]; if (!(score >= min)) continue;
      const un = (v, pad, off) => (v - pad) / lb.k + off;
      const b = { x1: Math.max(0, un(data[o + 1], lb.px0, region.x)), y1: Math.max(0, un(data[o + 2], lb.py0, region.y)), x2: Math.min(W, un(data[o + 3], lb.px0, region.x)), y2: Math.min(H, un(data[o + 4], lb.py0, region.y)), score, kind: 'plate' };
      if (b.x2 - b.x1 >= 2 && b.y2 - b.y1 >= 2) out.push(b);
    }
    return out;
  }
  // face-det.onnx (YuNet 2023mar, 640 x 640, anchor-free): for strides 8, 16, 32 the outputs cls_s, obj_s (one value per
  // cell), bbox_s (4 per cell: dx, dy, log w, log h) and kps_s. Score = sqrt(cls * obj), as OpenCV's FaceDetectorYN.
  const STRIDES = [8, 16, 32];
  function decodeFaces(out, S, lb, region, min, W, H) {
    const res = [], clamp = v => Math.min(1, Math.max(0, v));
    for (const st of STRIDES) {
      const cls = out['cls_' + st], obj = out['obj_' + st], bb = out['bbox_' + st]; if (!cls || !obj || !bb) throw new Error('face model outputs missing');
      const cols = Math.floor(S / st), rows = Math.floor(S / st);
      if (cls.length !== cols * rows) throw new Error(`face model: ${cls.length} cells at stride ${st}, expected ${cols * rows}`);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c, score = Math.sqrt(clamp(cls[i]) * clamp(obj[i])); if (!(score >= min)) continue;
        const cx = (c + bb[i * 4]) * st, cy = (r + bb[i * 4 + 1]) * st, w = Math.exp(bb[i * 4 + 2]) * st, h = Math.exp(bb[i * 4 + 3]) * st;
        const un = (v, pad, off) => (v - pad) / lb.k + off;
        const b = { x1: Math.max(0, un(cx - w / 2, lb.px0, region.x)), y1: Math.max(0, un(cy - h / 2, lb.py0, region.y)), x2: Math.min(W, un(cx + w / 2, lb.px0, region.x)), y2: Math.min(H, un(cy + h / 2, lb.py0, region.y)), score, kind: 'face' };
        if (b.x2 - b.x1 >= 2 && b.y2 - b.y1 >= 2) res.push(b);
      }
    }
    return res;
  }
  // the faces of one region (as faceRegions gives it), in picture pixels, each tagged with its pass. A mirrored region
  // is decoded far from the picture's edges (so nothing is clipped while flipped), then flipped back and clipped.
  function decodeFaceRegion(out, S, lb, region, min, W, H) {
    if (!region.mirror) return decodeFaces(out, S, lb, region, min, W, H).map(b => ({ ...b, pass: region.pass }));
    const FAR = 1e6, local = decodeFaces(out, S, lb, { ...region, x: FAR }, min, Infinity, H);
    return local.map(b => unmirror({ ...b, x1: b.x1 - FAR + region.x, x2: b.x2 - FAR + region.x, pass: region.pass }, region, W)).filter(b => b.x2 - b.x1 >= 2);
  }

  // ---------- boxes ----------
  const area = b => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
  function iou(a, b) { const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1); if (w <= 0 || h <= 0) return 0; return w * h / (area(a) + area(b) - w * h); }
  // a box grown by a share of its own size on each side (at least px), kept inside the picture
  function grow(b, g, W, H) {
    const w = b.x2 - b.x1, h = b.y2 - b.y1, px = g.px || 0;
    const left = Math.max(px, w * (g.x ?? 0)), top = Math.max(px, h * (g.top ?? g.y ?? 0)), bottom = Math.max(px, h * (g.bottom ?? g.y ?? 0));
    return { ...b, x1: Math.max(0, b.x1 - left), y1: Math.max(0, b.y1 - top), x2: Math.min(W, b.x2 + left), y2: Math.min(H, b.y2 + bottom) };
  }
  // overlapping boxes become their union, repeatedly, so a cover is never smaller than any box inside it
  function merge(boxes, thr = TUNE.mergeIoU) { // thr: join only above this overlap (IoU); 0 = at any overlap
    let list = boxes.map(b => ({ ...b }));
    for (let changed = true; changed;) {
      changed = false;
      outer: for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (iou(a, b) > thr || inside(a, b) || inside(b, a)) {
          list[i] = { x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2), score: Math.max(a.score || 0, b.score || 0), kind: a.kind === b.kind ? a.kind : 'mixed' };
          list.splice(j, 1); changed = true; break outer;
        }
      }
    }
    return list;
  }
  const inside = (a, b) => a.x1 >= b.x1 && a.y1 >= b.y1 && a.x2 <= b.x2 && a.y2 <= b.y2;
  // is every point of `t` inside the union of `covers`? (cells between all edges, each tested at its centre)
  function fullyCovered(t, covers) {
    const xs = [t.x1, t.x2], ys = [t.y1, t.y2];
    for (const c of covers) { for (const x of [c.x1, c.x2]) if (x > t.x1 && x < t.x2) xs.push(x); for (const y of [c.y1, c.y2]) if (y > t.y1 && y < t.y2) ys.push(y); }
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
      if (xs[i + 1] - xs[i] <= 0 || ys[j + 1] - ys[j] <= 0) continue;
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      if (!covers.some(c => cx >= c.x1 && cx <= c.x2 && cy >= c.y1 && cy <= c.y2)) return false;
    }
    return true;
  }
  // the share of t's area that the covers hide (for reporting how close a miss was)
  function coveredShare(t, covers) {
    const w = t.x2 - t.x1, h = t.y2 - t.y1; if (w <= 0 || h <= 0) return 1;
    const n = 40, sx = w / n, sy = h / n; let hit = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = t.x1 + (i + 0.5) * sx, y = t.y1 + (j + 0.5) * sy; if (covers.some(c => x >= c.x1 && x <= c.x2 && y >= c.y1 && y <= c.y2)) hit++; }
    return hit / (n * n);
  }
  // A box the plate reader gives counts as a plate only when it is one: four finite numbers, at least READ_BOX_MIN
  // pixels each way. In a box under 8 x 4 px a 7-character plate's characters are about 1 px wide, which no reader
  // reads, so such a box, an empty or a NaN one is a fault, and covering it (grown by the margins) would make a cover
  // that the gate then finds "on the plate" by construction. Such a box is dropped: the photo is then not checked.
  // (8 x 4, not more: the frozen cover snapshot, fixtures/redact-covers-before-glass.json, has synthetic reader boxes
  // down to 8.1 x 4.1 px that must keep their covers.)
  const READ_BOX_MIN = { w: 8, h: 4 };
  const readBoxOK = b => !!b && [b.x1, b.y1, b.x2, b.y2].every(v => typeof v === 'number' && Number.isFinite(v)) && b.x2 - b.x1 >= READ_BOX_MIN.w && b.y2 - b.y1 >= READ_BOX_MIN.h;
  // the covers for one picture: detected plates and faces, grown and merged, plus any the rider drew (kept apart:
  // "undo" removes only the rider's). A box the plate reader itself found (readBoxes) is covered too, if readBoxOK.
  function planCovers(found, W, H, o = {}) {
    const t = o.tune || TUNE;
    found = { ...found, readBoxes: (found.readBoxes || []).filter(readBoxOK) };
    const plates = (found.plates || []).filter(b => b.score >= t.plate.min && crediblePlate(b, W, H, t.plate)).map(b => grow(b, t.plate.grow, W, H));
    const low = t.face.low, faceGrow = b => (low && b.score < low.below ? low.grow : t.face.grow);
    // a car's glass (off unless t.face.glass): a lower face floor inside the glass above a real plate
    const gl = t.face.glass, regions = gl ? glassRegions([...(found.plates || []).filter(b => b.score >= gl.plateMin && crediblePlate(b, W, H, t.plate)), ...(found.readBoxes || [])], W, H, gl) : [];
    const counts = b => b.score >= t.face.min || (gl && b.score >= gl.floor && regions.some(r => centreIn(b, r)));
    const faces = (found.faces || []).filter(b => counts(b) && credibleFace(b, W, H, t.face)).map(({ pass, ...b }) => grow(b, faceGrow(b), W, H));
    const read = (found.readBoxes || []).map(b => grow({ ...b, kind: 'plate', score: 1 }, t.plate.grow, W, H));
    const bands = gl && gl.band ? (found.readBoxes || []).map(b => glassBand(b, W, H, gl.band)).filter(Boolean).map(b => ({ ...b, kind: 'glass', score: 1 })) : [];
    const auto = [...merge([...plates, ...read, ...faces], t.mergeIoU ?? TUNE.mergeIoU), ...bands].map(b => ({ ...b, by: 'auto' }));
    const rider = (o.rider || []).map(n => fromNorm(n, W, H)).filter(b => area(b) > 0).map(b => ({ ...b, by: 'rider', kind: 'rider' }));
    return [...auto, ...rider];
  }
  // A cover the rider draws puts a photo the reader could not check back into a record only when it is at least
  // plate-sized: RIDER_MIN of the picture's width wide, and that share of its width tall (2% by 1% is 38 x 19 px on the
  // app's 1920 px photo). Half the smallest plate in the 222 labelled benchmark photos (4.1% by 2.0% of the width), and
  // under the 2.3% a plate takes at the reader's own limit (90 px of a 4K frame, about 9 m away), so any plate the
  // rider can see fits under a cover that counts, and a tap (dragRect's 12 px floor, 0.6%) does not count.
  // b: a cover in picture pixels; W: the picture's width.
  const RIDER_MIN = { w: 0.02, h: 0.01 };
  const plateSizedCover = (b, W) => !!b && W > 0 && [b.x1, b.y1, b.x2, b.y2].every(Number.isFinite) && b.x2 - b.x1 >= RIDER_MIN.w * W - 1e-9 && b.y2 - b.y1 >= RIDER_MIN.h * W - 1e-9;
  // a rider's cover is kept as fractions of the picture, so it can be redrawn at any size
  const toNorm = (b, W, H) => [b.x1 / W, b.y1 / H, b.x2 / W, b.y2 / H].map(v => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4);
  const fromNorm = (n, W, H) => { const [a, b, c, d] = (n || []).map(Number); return { x1: Math.min(a, c) * W, y1: Math.min(b, d) * H, x2: Math.max(a, c) * W, y2: Math.max(b, d) * H }; };
  // a drag on the preview -> a rectangle in picture pixels, at least min px on each side
  function dragRect(x0, y0, x1, y1, W, H, min = 12) {
    let a = Math.max(0, Math.min(x0, x1)), b = Math.max(0, Math.min(y0, y1)), c = Math.min(W, Math.max(x0, x1)), d = Math.min(H, Math.max(y0, y1));
    if (c - a < min) { const m = (a + c) / 2; a = Math.max(0, m - min / 2); c = Math.min(W, a + min); }
    if (d - b < min) { const m = (b + d) / 2; b = Math.max(0, m - min / 2); d = Math.min(H, b + min); }
    return { x1: a, y1: b, x2: c, y2: d };
  }
  // the hold-out rule fixed before tonight's tuning: a photo is held out when the first byte of the SHA-256 of its
  // lower-cased file name without extension is divisible by 3 (the caller supplies the byte)
  const heldOut = firstByte => firstByte % 3 === 0;

  const api = { STRIP, stripRows, imageHeight, TUNE, starts, tiles, faceRegions, unmirror, letterbox, decodePlates, decodeFaces, decodeFaceRegion, STRIDES, credibleFace, crediblePlate, glassRegions, glassBand, faceFloor, glassPasses, glassReadRegions, glassTiles, toneRange, toneLUT, centreIn, area, iou, grow, merge, inside, fullyCovered, coveredShare, READ_BOX_MIN, readBoxOK, RIDER_MIN, plateSizedCover, planCovers, toNorm, fromNorm, dragRect, heldOut };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTRedact = api;
})(typeof self !== 'undefined' ? self : this);
