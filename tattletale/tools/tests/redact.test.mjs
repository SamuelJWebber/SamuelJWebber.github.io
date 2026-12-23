// lib/redact.js: the caption strip, tiles, the two detectors' decoders, growing, merging and the coverage check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as S from '../bench/hiding-score.mjs';
const require = createRequire(import.meta.url);
const T = require('../../lib/redact.js');

test('the caption strip: every picture height from 200 to 4000 is recovered exactly from the stored height', () => {
  for (let h = 200; h <= 4000; h++) {
    const H = h + Math.max(28, Math.round(h * 0.045)); // app.js captioned()
    assert.equal(T.imageHeight(H), h, `stored ${H}`);
  }
  assert.equal(T.stripRows(200), 28); assert.equal(T.stripRows(1080), 49); assert.equal(T.stripRows(1920), 86);
});

test('the caption strip: a height no captioned photo can have gives null (the photo is then left out)', () => {
  const made = new Set(); for (let h = 1; h <= 4100; h++) made.add(h + T.stripRows(h));
  let gaps = 0; for (let H = 229; H <= 4180; H++) if (!made.has(H)) { gaps++; assert.equal(T.imageHeight(H), null, `H ${H}`); }
  assert.ok(gaps > 100, `${gaps} heights cannot come from captioned()`);
  assert.equal(T.imageHeight(10), null); assert.equal(T.imageHeight(NaN), null);
});

test('tiles: the whole picture first, then overlapping squares that reach every edge', () => {
  const t = T.tiles(1920, 1080, 768, 0.25);
  assert.deepEqual(t[0], { x: 0, y: 0, w: 1920, h: 1080, whole: true });
  assert.equal(t.length, 1 + 3 * 2);
  assert.deepEqual(T.starts(1920, 768, 0.25), [0, 576, 1152]); assert.deepEqual(T.starts(1080, 768, 0.25), [0, 312]);
  for (let x = 0; x < 1920; x += 7) for (let y = 0; y < 1080; y += 7) assert.ok(t.slice(1).some(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h), `${x},${y}`);
  // neighbours overlap by at least a quarter of a tile
  const xs = T.starts(1920, 640, 0.25); for (let i = 1; i < xs.length; i++) assert.ok(640 - (xs[i] - xs[i - 1]) >= 160);
  assert.equal(T.tiles(800, 600, 768).length, 1, 'small enough: the whole picture only');
});

test('letterbox: aspect kept and centred, as both detectors are fed', () => {
  assert.deepEqual(T.letterbox(1920, 1080, 384), { k: 0.2, nw: 384, nh: 216, px0: 0, py0: 84 });
  const lb = T.letterbox(500, 1000, 640); assert.equal(lb.nh, 640); assert.equal(lb.nw, 320); assert.equal(lb.px0, 160);
});

test('plate decoder: rows of [batch, x1, y1, x2, y2, class, score] back into picture pixels, low scores dropped', () => {
  const lb = T.letterbox(768, 768, 384), region = { x: 576, y: 312, w: 768, h: 768 };
  const data = new Float32Array([0, 100, 50, 140, 70, 0, 0.9, 0, 10, 10, 30, 20, 0, 0.02, 0, 380, 380, 390, 384, 0, 0.5]);
  const b = T.decodePlates(data, 3, lb, region, 0.05, 1920, 1080);
  assert.equal(b.length, 2);
  assert.deepEqual([b[0].x1, b[0].y1, b[0].x2, b[0].y2], [776, 412, 856, 452]);
  assert.equal(b[0].kind, 'plate');
  assert.equal(b[1].y2, 1080, 'clipped to the picture');
});

test('face decoder (YuNet): score = sqrt(cls * obj); box from the cell, offsets and log sizes; per stride', () => {
  const S = 640, out = {};
  for (const st of T.STRIDES) { const n = (S / st) ** 2; out['cls_' + st] = new Float32Array(n); out['obj_' + st] = new Float32Array(n); out['bbox_' + st] = new Float32Array(n * 4); out['kps_' + st] = new Float32Array(n * 10); }
  // stride 16, cell row 10 col 20: centre ((20 + 0.5) * 16, (10 + 0.25) * 16) = (328, 164), size e^1 * 16 = 43.49
  const i = 10 * 40 + 20; out.cls_16[i] = 0.81; out.obj_16[i] = 1.2; out.bbox_16.set([0.5, 0.25, 1, 1], i * 4);
  out.cls_8[5] = 0.04; out.obj_8[5] = 0.04; // score 0.04: below the floor
  const lb = T.letterbox(1280, 1280, S), region = { x: 0, y: 0, w: 1280, h: 1280 };
  const f = T.decodeFaces(out, S, lb, region, 0.3, 1280, 1280);
  assert.equal(f.length, 1); assert.ok(Math.abs(f[0].score - 0.9) < 1e-6, 'obj clamped to 1');
  const half = Math.exp(1) * 16 / 2;
  assert.ok(Math.abs(f[0].x1 - (328 - half) * 2) < 1e-3 && Math.abs(f[0].y2 - (164 + half) * 2) < 1e-3, JSON.stringify(f[0]));
  assert.throws(() => T.decodeFaces({ cls_8: new Float32Array(3) }, S, lb, region, 0.3, 1280, 1280), /missing|cells/);
});

test('grow: a share of the box on each side, at least px, inside the picture', () => {
  const g = T.grow({ x1: 100, y1: 100, x2: 200, y2: 140 }, { x: 0.25, y: 0.45, px: 6 }, 1000, 1000);
  assert.deepEqual([g.x1, g.y1, g.x2, g.y2], [75, 82, 225, 158]);
  const tiny = T.grow({ x1: 10, y1: 10, x2: 14, y2: 12 }, { x: 0.25, y: 0.45, px: 6 }, 1000, 1000);
  assert.deepEqual([tiny.x1, tiny.y1, tiny.x2, tiny.y2], [4, 4, 20, 18]);
  const edge = T.grow({ x1: 0, y1: 990, x2: 50, y2: 1000 }, { x: 0.3, top: 0.5, bottom: 0.25, px: 6 }, 1000, 1000);
  assert.equal(edge.x1, 0); assert.equal(edge.y2, 1000); assert.equal(edge.y1, 984);
});

test('merge: covers joined at any overlap (threshold 0) become their union, so a cover never shrinks', () => {
  const m = T.merge([{ x1: 0, y1: 0, x2: 10, y2: 10, score: 0.5, kind: 'plate' }, { x1: 8, y1: 8, x2: 20, y2: 20, score: 0.9, kind: 'plate' }, { x1: 100, y1: 100, x2: 110, y2: 110, kind: 'face' }, { x1: 102, y1: 102, x2: 104, y2: 104, kind: 'face' }], 0);
  assert.equal(m.length, 2);
  assert.deepEqual([m[0].x1, m[0].y1, m[0].x2, m[0].y2, m[0].score], [0, 0, 20, 20, 0.9]);
  assert.deepEqual([m[1].x1, m[1].x2], [100, 110]);
});

test('merge as the app does it now: joined only above an overlap of 0.3, or when one lies inside the other', () => {
  assert.equal(T.TUNE.mergeIoU, 0.3);
  const corner = [{ x1: 0, y1: 0, x2: 10, y2: 10, kind: 'face' }, { x1: 8, y1: 8, x2: 20, y2: 20, kind: 'face' }];
  assert.equal(T.merge(corner).length, 2, 'boxes that only touch at a corner stay two (their bounding rectangle would cover far more)');
  for (const b of corner) assert.ok(T.fullyCovered(b, T.merge(corner)), 'each is still covered');
  const twins = [{ x1: 0, y1: 0, x2: 10, y2: 10, kind: 'face' }, { x1: 2, y1: 1, x2: 12, y2: 11, kind: 'face' }];
  assert.equal(T.merge(twins).length, 1, 'two boxes on the same face become one');
  assert.equal(T.merge([{ x1: 100, y1: 100, x2: 110, y2: 110, kind: 'face' }, { x1: 102, y1: 102, x2: 104, y2: 104, kind: 'face' }]).length, 1, 'one inside the other');
});

test('fully covered: every point of the target inside the union of covers, even split across two', () => {
  const t = { x1: 10, y1: 10, x2: 50, y2: 30 };
  assert.equal(T.fullyCovered(t, [{ x1: 0, y1: 0, x2: 60, y2: 40 }]), true);
  assert.equal(T.fullyCovered(t, [{ x1: 0, y1: 0, x2: 30, y2: 40 }, { x1: 30, y1: 0, x2: 60, y2: 40 }]), true);
  assert.equal(T.fullyCovered(t, [{ x1: 0, y1: 0, x2: 29, y2: 40 }, { x1: 31, y1: 0, x2: 60, y2: 40 }]), false, 'a 2 px gap');
  assert.equal(T.fullyCovered(t, [{ x1: 11, y1: 0, x2: 60, y2: 40 }]), false);
  assert.equal(T.fullyCovered(t, []), false);
  assert.ok(Math.abs(T.coveredShare(t, [{ x1: 0, y1: 0, x2: 30, y2: 40 }]) - 0.5) < 0.03);
});

test('planCovers: plates and faces over their floors, grown and merged; the reader\'s own box too; the rider\'s apart', () => {
  const found = {
    plates: [{ x1: 900, y1: 500, x2: 1000, y2: 540, score: 0.6 }, { x1: 10, y1: 10, x2: 40, y2: 20, score: 0.01 }],
    faces: [{ x1: 200, y1: 100, x2: 240, y2: 150, score: 0.8 }, { x1: 300, y1: 100, x2: 320, y2: 125, score: 0.1 }],
    readBoxes: [{ x1: 905, y1: 502, x2: 998, y2: 538 }],
  };
  const c = T.planCovers(found, 1920, 1080, { rider: [[0.5, 0.5, 0.6, 0.6]] });
  const auto = c.filter(x => x.by === 'auto'), rider = c.filter(x => x.by === 'rider');
  assert.equal(auto.length, 2, 'the plate (merged with the reader\'s box) and one face over the floor');
  assert.equal(rider.length, 1); assert.deepEqual([rider[0].x1, rider[0].y1, rider[0].x2, rider[0].y2].map(Math.round), [960, 540, 1152, 648]);
  assert.ok(T.fullyCovered({ x1: 900, y1: 500, x2: 1000, y2: 540 }, auto));
  assert.ok(T.fullyCovered({ x1: 200, y1: 100, x2: 240, y2: 150 }, auto));
  assert.deepEqual(T.toNorm({ x1: 960, y1: 540, x2: 1152, y2: 648 }, 1920, 1080), [0.5, 0.5, 0.6, 0.6]);
});

test('planCovers: a reader box that is no box (zero size, tiny, NaN, inverted) is not covered, so the photo is not checked by it', () => {
  const W = 1920, H = 1080, at = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
  for (const [why, b] of [['zero size', at(900, 500, 900, 500)], ['zero width', at(900, 500, 900, 540)], ['tiny', at(900, 500, 906, 503)], ['thin', at(900, 500, 1000, 503)],
    ['NaN', at(NaN, 500, 1000, 540)], ['inverted', at(1000, 540, 900, 500)], ['strings', at('900', '500', '1000', '540')], ['missing', null]]) {
    const c = T.planCovers({ plates: [], faces: [], readBoxes: [b] }, W, H);
    assert.equal(c.length, 0, `${why}: no cover is made for it`);
    assert.equal(T.readBoxOK(b), false, why);
  }
  // the gate's own test: with nothing covering, a zero-size box must not be found "inside" a cover made from itself
  assert.equal(T.fullyCovered(at(900, 500, 900, 500), T.planCovers({ readBoxes: [at(900, 500, 900, 500)] }, W, H).filter(x => x.by === 'auto')), true, 'vacuous: why the box is dropped before it is covered');
  const real = at(905, 502, 998, 538), c = T.planCovers({ plates: [], faces: [], readBoxes: [real] }, W, H);
  assert.equal(c.length, 1, 'a plate-sized reader box is still covered'); assert.ok(T.fullyCovered(real, c));
  assert.equal(T.readBoxOK(at(0, 0, T.READ_BOX_MIN.w, T.READ_BOX_MIN.h)), true, 'the smallest box that counts');
});

test('a rider\'s cover counts for a photo the reader could not check only when it is plate-sized (2% by 1% of the width)', () => {
  const W = 1920, H = 1080;
  assert.equal(T.plateSizedCover(T.dragRect(1900, 1060, 1900, 1060, W, H), W), false, 'a tap in a corner: the 12 px floor of a drag');
  assert.equal(T.plateSizedCover({ x1: 0, y1: 0, x2: 37, y2: 40 }, W), false, '37 px wide on 1920');
  assert.equal(T.plateSizedCover({ x1: 0, y1: 0, x2: 80, y2: 18 }, W), false, '18 px tall on 1920');
  assert.equal(T.plateSizedCover({ x1: 100, y1: 100, x2: 138.4, y2: 119.2 }, W), true, '38.4 x 19.2 px: the smallest that counts');
  assert.equal(T.plateSizedCover(T.fromNorm([0.4, 0.5, 0.5, 0.56], W, H), W), true, 'a plate-sized drag, kept as fractions');
  assert.equal(T.plateSizedCover({ x1: NaN, y1: 0, x2: 500, y2: 500 }, W), false); assert.equal(T.plateSizedCover(null, W), false);
  // the smallest plate in the 222 labelled benchmark photos, 4.06% by 2.03% of its photo's width, fits a cover twice that floor
  assert.ok(0.0406 >= 2 * T.RIDER_MIN.w && 0.0203 >= 2 * T.RIDER_MIN.h - 1e-9);
});

test('a drag on the preview: any direction, inside the picture, never thinner than 12 px', () => {
  assert.deepEqual(T.dragRect(50, 60, 10, 20, 100, 100), { x1: 10, y1: 20, x2: 50, y2: 60 });
  const tap = T.dragRect(5, 5, 6, 6, 100, 100); assert.ok(tap.x2 - tap.x1 >= 12 && tap.y2 - tap.y1 >= 12 && tap.x1 >= 0);
  assert.deepEqual(T.dragRect(-20, -20, 300, 300, 100, 80), { x1: 0, y1: 0, x2: 100, y2: 80 });
});

test('face passes: today\'s setting reads the whole picture and 640 px tiles only, as before', () => {
  const f = { tile: 640, overlap: 0.25, small: 0, mirror: false };
  assert.deepEqual(T.faceRegions(1920, 1280, f).map(({ pass, ...r }) => r), T.tiles(1920, 1280, 640, 0.25));
  assert.ok(T.faceRegions(1920, 1280, f).every(r => r.pass === 'base' && !r.mirror));
  const old = { S: 640, tile: 640, overlap: 0.25, min: 0.3 }; // a tune without the new fields still works
  assert.equal(T.faceRegions(1920, 1280, old).length, T.tiles(1920, 1280, 640, 0.25).length);
});

test('face passes: the enlarged pass\'s 320 px tiles cover every pixel of the picture, and only it is mirrored when asked', () => {
  for (const [W, H] of [[1920, 1280], [1280, 853], [1280, 1920], [500, 300], [3000, 4000]]) {
    const all = T.faceRegions(W, H, { tile: 640, overlap: 0.25, small: 320, smallOverlap: 0.25, mirror: false }), small = all.filter(r => r.pass === 'small');
    if (Math.max(W, H) <= 320 * 1.15) { assert.equal(small.length, 0); continue; }
    assert.ok(small.every(r => r.w <= 320 && r.h <= 320 && !r.whole), `${W}x${H}`);
    for (let x = 0; x < W; x += 5) for (let y = 0; y < H; y += 5) assert.ok(small.some(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h), `${W}x${H} ${x},${y}`);
  }
  const m = T.faceRegions(1920, 1280, { tile: 640, overlap: 0.25, small: 320, mirror: true });
  assert.equal(m.filter(r => r.mirror).length, m.length / 2);
  assert.deepEqual([...new Set(m.map(r => r.pass))].sort(), ['base', 'base-m', 'small', 'small-m']);
  assert.equal(T.faceRegions(1920, 1080, { tile: 640, overlap: 0.25, small: 320, mirror: false }).length, 9 + 40, 'runs at 1920 x 1080: 9 base + 40 enlarged');
});

test('a box found in a mirrored region maps back to the same place in the picture', () => {
  const region = { x: 600, y: 200, w: 320, h: 320 };
  assert.deepEqual(T.unmirror({ x1: 610, y1: 250, x2: 650, y2: 300 }, region, 1920), { x1: 870, y1: 250, x2: 910, y2: 300 });
  // through the decoder: a face at local x 10..50 of the flipped tile is at local x 270..310 of the tile itself
  const S = 640, out = {};
  for (const st of T.STRIDES) { const n = (S / st) ** 2; out['cls_' + st] = new Float32Array(n); out['obj_' + st] = new Float32Array(n); out['bbox_' + st] = new Float32Array(n * 4); }
  // stride 8, cell row 10 col 7, offsets 0.5: centre (60, 84) in the 640 input, size e^ln(10) * 8 = 80 -> local x 10..50 at k = 2
  const i = 10 * 80 + 7; out.cls_8[i] = 1; out.obj_8[i] = 1; out.bbox_8.set([0.5, 0.5, Math.log(10), Math.log(10)], i * 4);
  const lb = T.letterbox(320, 320, S);
  const plain = T.decodeFaceRegion(out, S, lb, { ...region, pass: 'small' }, 0.3, 1920, 1280)[0];
  const flip = T.decodeFaceRegion(out, S, lb, { ...region, pass: 'small-m', mirror: true }, 0.3, 1920, 1280)[0];
  assert.deepEqual([plain.x1, plain.x2].map(Math.round), [610, 650]); assert.equal(plain.pass, 'small');
  assert.deepEqual([flip.x1, flip.x2].map(Math.round), [870, 910]); assert.equal(flip.pass, 'small-m');
  assert.equal(flip.y1, plain.y1); assert.equal(flip.y2, plain.y2);
  // at the picture's edge the flipped box is clipped after flipping, not before
  const edge = T.unmirror({ x1: 1990, y1: 0, x2: 2030, y2: 10 }, { x: 1700, y: 0, w: 320, h: 320 }, 1920);
  assert.ok(edge.x1 >= 0 && edge.x2 <= 1920 && edge.x2 - edge.x1 === 40, JSON.stringify(edge));
});

test('planCovers: a low-score face gets the wider margins; the output shape is unchanged (no pass field)', () => {
  const tune = JSON.parse(JSON.stringify(T.TUNE));
  tune.face.low = { below: 0.5, grow: { x: 0.45, top: 0.7, bottom: 0.35, px: 8 } };
  const found = { faces: [{ x1: 100, y1: 100, x2: 140, y2: 150, score: 0.4, kind: 'face', pass: 'small' }, { x1: 500, y1: 100, x2: 540, y2: 150, score: 0.9, kind: 'face', pass: 'base' }] };
  const c = T.planCovers(found, 1000, 1000, { tune });
  assert.equal(c.length, 2);
  for (const b of c) assert.deepEqual(Object.keys(b).sort(), ['by', 'kind', 'score', 'x1', 'x2', 'y1', 'y2']);
  const low = c.find(b => b.x1 < 300), high = c.find(b => b.x1 > 300);
  assert.deepEqual([low.x1, low.y1, low.x2, low.y2], [82, 65, 158, 167.5]);
  assert.deepEqual([high.x1, high.y1, high.x2, high.y2], [488, 75, 552, 162.5]);
  // without the rule (today's tune before 2026-12-15) the low-score face gets the ordinary margins
  const plain = T.planCovers(found, 1000, 1000, { tune: { ...tune, face: { ...tune.face, low: null } } }).find(b => b.x1 < 300);
  assert.deepEqual([plain.x1, plain.y1, plain.x2, plain.y2], [88, 75, 152, 162.5]);
  // the call the record screen makes, unchanged: planCovers(found, W, H, { rider })
  const r = T.planCovers({ plates: [], faces: [] }, 100, 100, { rider: [[0, 0, 0.5, 0.5]] });
  assert.deepEqual(r, [{ x1: 0, y1: 0, x2: 50, y2: 50, by: 'rider', kind: 'rider' }]);
});

test('the face values in TUNE are the ones the second face measurement chose (HIDING-SPEC.md, 2026-12-15)', () => {
  const f = T.TUNE.face;
  assert.equal(f.min, 0.3); assert.equal(f.tile, 640); assert.equal(f.small, 320); assert.equal(f.mirror, false);
  assert.deepEqual(f.low, { below: 0.5, grow: { x: 0.45, top: 0.7, bottom: 0.35, px: 8 } });
  const { limit, ...plate } = T.TUNE.plate;
  assert.deepEqual(plate, { S: 384, tile: 768, overlap: 0.25, min: 0.05, grow: { x: 0.25, y: 0.45, px: 6 } }, 'nothing about plates changed in the second measurement');
});

test('the limits in TUNE are the ones the third measurement chose (HIDING-SPEC.md, boxes of impossible size)', () => {
  assert.deepEqual(T.TUNE.face.limit, { smallShare: 0.4, bigShare: 0.25, bigScore: 0.8 });
  assert.deepEqual(T.TUNE.plate.limit, { area: 0.06, tall: 0.9 });
  assert.equal(T.TUNE.mergeIoU, 0.3);
});

test('face scoring: the middle of a labelled face, the Wilson interval, the exact covered area', () => {
  assert.deepEqual(S.middle({ x1: 100, y1: 200, x2: 150, y2: 300 }), { x1: 110, x2: 140, y1: 220, y2: 285 });
  const [lo, hi] = S.wilson(0, 67); assert.equal(lo, 0); assert.ok(Math.abs(hi - 0.0542) < 0.001, String(hi));
  const [a, b] = S.wilson(5, 83); assert.ok(a > 0.02 && a < 0.03 && b > 0.13 && b < 0.14, `${a} ${b}`);
  assert.equal(S.unionArea([{ x1: 0, y1: 0, x2: 10, y2: 10 }, { x1: 5, y1: 5, x2: 15, y2: 15 }, { x1: 50, y1: 50, x2: 60, y2: 60 }], 100, 100), 100 + 100 - 25 + 100);
  assert.equal(S.unionArea([{ x1: -10, y1: -10, x2: 200, y2: 200 }], 100, 100), 10000, 'clipped to the picture');
  assert.equal(S.unionArea([], 100, 100), 0);
  assert.deepEqual([...S.passesOf({ small: 0, mirror: false })], ['base']);
  assert.deepEqual([...S.passesOf({ small: 320, mirror: true })].sort(), ['base', 'base-m', 'small', 'small-m']);
  assert.equal(S.SPEC_GRID.length, 40);
});

test('face scoring: a face is hidden only when its whole middle is under the covers; misses carry the share covered', () => {
  const label = { file: 'a.jpg', W: 1000, H: 800, faces: [{ x1: 100, y1: 100, x2: 140, y2: 150, marks: ['profile'] }, { x1: 600, y1: 100, x2: 640, y2: 150, marks: [] }] };
  // a face box of score 0.9 over the first face (grown, it covers it); the second face has only a box of 0.2
  const row = { file: 'a.jpg', W: 1000, H: 800, tune: 'wide', plates: [], faces: [{ x1: 100, y1: 100, x2: 140, y2: 150, s: 0.9, p: 'base' }, { x1: 600, y1: 100, x2: 640, y2: 150, s: 0.2, p: 'small' }], plateMs: 100, faceMs: 700, faceRuns: 7 };
  const today = S.score([label], [row], T.TUNE);
  assert.equal(today.n, 2); assert.equal(today.hidden, 1); assert.equal(today.misses[0].share, 0); assert.deepEqual(today.byMark, { profile: { n: 1, left: 0 }, '(none)': { n: 1, left: 1 } });
  const low = S.score([label], [row], S.setting({ min: 0.15, small: 1, mirror: 0, low: 0 }));
  assert.equal(low.hidden, 2, 'a lower floor with the enlarged pass hides the second');
  assert.equal(S.score([label], [row], S.setting({ min: 0.15, small: 0, mirror: 0, low: 0 })).hidden, 1, 'the box came from the enlarged pass: without it, it is not there');
  assert.throws(() => S.score([{ ...label, W: 999 }], [row], T.TUNE), /labelled at/);
  assert.ok(Math.abs(today.medianArea - S.unionArea(T.planCovers({ faces: [{ x1: 100, y1: 100, x2: 140, y2: 150, score: 0.9 }] }, 1000, 800), 1000, 800) / 8e5) < 1e-9);
});

test('face scoring: the choice takes the most hidden within both caps, and keeps today\'s values unless beaten', () => {
  const r = (hidden, area, sec) => ({ v: {}, s: { hidden, medianArea: area, medianSec: sec } });
  assert.equal(S.choose([r(96, 0.09, 2), r(95, 0.07, 9), r(94, 0.05, 3), r(94, 0.04, 4)], { hidden: 93 }).s.medianArea, 0.04, 'over the area cap, over the time cap, then the least area');
  assert.equal(S.choose([r(93, 0.01, 1)], { hidden: 93 }), null, 'a tie with today\'s values keeps them');
});

test('the hold-out rule fixed before tuning', () => {
  assert.equal(T.heldOut(0), true); assert.equal(T.heldOut(3), true); assert.equal(T.heldOut(255), true); assert.equal(T.heldOut(4), false);
});

// ---------- boxes of impossible size (HIDING-SPEC.md, third measurement) ----------
import * as L from '../bench/hiding-limits.mjs';
const clone = o => JSON.parse(JSON.stringify(o));
const withLimits = (face, plate, m = 0) => { const t = clone(T.TUNE); t.face.limit = face; t.plate.limit = plate; t.mergeIoU = m; return t; };

test('impossible sizes: a "face" that fills its enlarged tile is dropped, a small face in that pass is kept', () => {
  const f = { ...clone(T.TUNE.face), limit: { smallShare: 0.5, bigShare: 0, bigScore: 2 } };
  assert.equal(T.credibleFace({ x1: 10, y1: 10, x2: 300, y2: 360, score: 0.35, pass: 'small' }, 1280, 867, f), false);
  assert.equal(T.credibleFace({ x1: 10, y1: 10, x2: 70, y2: 82, score: 0.35, pass: 'small' }, 1280, 867, f), true);
  assert.equal(T.credibleFace({ x1: 10, y1: 10, x2: 170, y2: 170, score: 0.35, pass: 'small-m' }, 1280, 867, f), true, 'exactly the limit stays (160 px of a 320 px tile)');
  assert.equal(T.credibleFace({ x1: 10, y1: 10, x2: 300, y2: 360, score: 0.35, pass: 'base' }, 1280, 867, f), true, 'the rule is for the enlarged pass only');
  assert.equal(T.credibleFace({ x1: 10, y1: 10, x2: 300, y2: 360, score: 0.35, pass: 'small' }, 1280, 867, { ...f, limit: null }), true, 'no limit object, no rule');
});

test('impossible sizes: a very large face box from the other passes needs a high score', () => {
  const f = { ...clone(T.TUNE.face), limit: { smallShare: 0, bigShare: 0.35, bigScore: 0.8 } };
  const huge = s => ({ x1: 100, y1: 300, x2: 1020, y2: 1100, score: s, pass: 'base' });
  assert.equal(T.credibleFace(huge(0.62), 1280, 1877, f), false);
  assert.equal(T.credibleFace(huge(0.93), 1280, 1877, f), true, 'a real face this large scores high and stays');
  assert.equal(T.credibleFace({ x1: 0, y1: 0, x2: 300, y2: 400, score: 0.31 }, 1280, 1877, f), true, '400 px is under 35% of 1280; a box with no pass counts as base');
  assert.equal(T.credibleFace(huge(0.99), 1280, 1877, { ...f, limit: { smallShare: 0, bigShare: 0.35, bigScore: 2 } }), false, 'bigScore 2: never kept');
});

test('impossible sizes: a plate box that is large and too tall for a plate is dropped; a real plate close up is kept', () => {
  const p = { ...clone(T.TUNE.plate), limit: { area: 0.03, tall: 0.8 } };
  assert.equal(T.crediblePlate({ x1: 100, y1: 400, x2: 852, y2: 1133, score: 0.78 }, 1280, 1707, p), false, 'square and a third of the picture');
  assert.equal(T.crediblePlate({ x1: 400, y1: 500, x2: 830, y2: 715, score: 0.9 }, 1280, 960, p), true, 'two to one, large: a plate close up');
  assert.equal(T.crediblePlate({ x1: 400, y1: 500, x2: 440, y2: 560, score: 0.3 }, 1280, 960, p), true, 'tall but small: a plate seen from the side');
  assert.equal(T.crediblePlate({ x1: 100, y1: 400, x2: 852, y2: 1133, score: 0.78 }, 1280, 1707, { ...p, limit: null }), true);
});

test('impossible sizes in planCovers: dropped boxes draw nothing, the reader\'s own box is never dropped, the output shape is unchanged', () => {
  const tune = withLimits({ smallShare: 0.5, bigShare: 0.35, bigScore: 0.8 }, { area: 0.03, tall: 0.8 });
  const found = { faces: [{ x1: 10, y1: 10, x2: 300, y2: 360, score: 0.35, pass: 'small' }, { x1: 900, y1: 100, x2: 940, y2: 150, score: 0.9, pass: 'base' }],
    plates: [{ x1: 100, y1: 400, x2: 852, y2: 1133, score: 0.78 }], readBoxes: [{ x1: 100, y1: 400, x2: 852, y2: 1100 }] };
  const covers = T.planCovers(found, 1280, 1707, { tune });
  assert.ok(covers.every(c => c.by === 'auto' && typeof c.x1 === 'number' && !('pass' in c)));
  assert.ok(T.fullyCovered({ x1: 900, y1: 100, x2: 940, y2: 150 }, covers), 'the real face is covered');
  assert.ok(!T.fullyCovered({ x1: 20, y1: 20, x2: 280, y2: 70 }, covers), 'the tile-filling box drew nothing (above the grown reader box)');
  assert.ok(T.fullyCovered({ x1: 20, y1: 20, x2: 280, y2: 70 }, T.planCovers(found, 1280, 1707, { tune: withLimits(null, null) })), 'and it is drawn when there is no rule');
  assert.ok(T.fullyCovered({ x1: 100, y1: 400, x2: 852, y2: 1100 }, covers), 'what the plate reader read is covered whatever its shape');
  const without = T.planCovers({ ...found, readBoxes: [] }, 1280, 1707, { tune });
  assert.ok(!T.fullyCovered({ x1: 200, y1: 500, x2: 700, y2: 800 }, without), 'the square "plate" alone is dropped');
  assert.ok(T.fullyCovered({ x1: 200, y1: 500, x2: 700, y2: 800 }, T.planCovers({ ...found, readBoxes: [] }, 1280, 1707, { tune: withLimits(null, null) })), 'and drawn when there is no rule');
});

test('impossible sizes: joining covers only above an overlap keeps every box covered and stops the chain', () => {
  const faces = [0, 1, 2, 3].map(i => ({ x1: 100 + i * 60, y1: 100 + i * 60, x2: 170 + i * 60, y2: 170 + i * 60, score: 0.9, pass: 'base' }));
  const chained = T.planCovers({ faces }, 1000, 1000, { tune: withLimits(null, null, 0) }), apart = T.planCovers({ faces }, 1000, 1000, { tune: withLimits(null, null, 0.3) });
  assert.equal(chained.length, 1, 'boxes that touch in a chain become one rectangle');
  assert.ok(apart.length > 1);
  for (const f of faces) assert.ok(T.fullyCovered(f, apart), 'each box is still covered');
  assert.ok(S.unionArea(apart, 1000, 1000) < S.unionArea(chained, 1000, 1000));
});

test('impossible sizes: the grid is the spec\'s 288 settings, and a setting becomes a tune', () => {
  assert.equal(L.GRID.length, 288);
  const t = L.tuneOf(T.TUNE, { s: 0.5, g: 0.35, q: 0.8, a: 0.03, t: 0.8, m: 0.3 });
  assert.deepEqual(t.face.limit, { smallShare: 0.5, bigShare: 0.35, bigScore: 0.8 }); assert.deepEqual(t.plate.limit, { area: 0.03, tall: 0.8 }); assert.equal(t.mergeIoU, 0.3);
  const none = L.tuneOf(T.TUNE, null);
  assert.equal(none.face.limit, undefined); assert.equal(none.plate.limit, undefined); assert.equal(none.mergeIoU, 0);
  assert.equal(none.face.small, T.TUNE.face.small, 'everything else stays');
});

// ---------- a car's glass (HIDING-SPEC.md, fourth measurement): off unless TUNE.face.glass is set ----------
const GLASS = { floor: 0.15, plateMin: 0.5, wide: 7, up: [1, 6], band: null };
const withGlass = g => { const t = clone(T.TUNE); t.face.glass = g; return t; };

test('glass: off by default, so nothing changes until a measurement says so', () => {
  assert.equal(T.TUNE.face.glass, undefined);
});

test('glass: the region above a plate, in plate widths, kept inside the picture', () => {
  const [r] = T.glassRegions([{ x1: 500, y1: 600, x2: 600, y2: 650 }], 1280, 960, GLASS);
  assert.deepEqual(r, { x1: 200, x2: 900, y1: 0, y2: 500 }, '7 plate widths across, from 1 to 6 widths above the plate, clipped at the top');
  assert.deepEqual(T.glassRegions([{ x1: 500, y1: 40, x2: 600, y2: 90 }], 1280, 960, GLASS), [], 'a plate at the top edge has no glass above it');
});

test('glass: a low-score face counts inside the glass above a real plate, and nowhere else', () => {
  const plate = { x1: 500, y1: 600, x2: 600, y2: 650, score: 0.9 };
  const dim = { x1: 520, y1: 300, x2: 560, y2: 350, score: 0.2, pass: 'base' };     // behind the windshield
  const elsewhere = { x1: 1100, y1: 300, x2: 1140, y2: 350, score: 0.2, pass: 'base' }; // on the sidewalk
  const off = T.planCovers({ plates: [plate], faces: [dim, elsewhere] }, 1280, 960, { tune: withGlass(undefined) });
  assert.ok(!T.fullyCovered(dim, off), 'without the rule a 0.2 face is under the floor');
  const on = T.planCovers({ plates: [plate], faces: [dim, elsewhere] }, 1280, 960, { tune: withGlass(GLASS) });
  assert.ok(T.fullyCovered(dim, on), 'inside the glass it is covered');
  assert.ok(!T.fullyCovered(elsewhere, on), 'outside the glass the floor stays 0.3');
  const weakPlate = T.planCovers({ plates: [{ ...plate, score: 0.2 }], faces: [dim] }, 1280, 960, { tune: withGlass(GLASS) });
  assert.ok(!T.fullyCovered(dim, weakPlate), 'a doubtful plate makes no glass region');
  const byReader = T.planCovers({ plates: [], readBoxes: [{ x1: 500, y1: 600, x2: 600, y2: 650 }], faces: [dim] }, 1280, 960, { tune: withGlass(GLASS) });
  assert.ok(T.fullyCovered(dim, byReader), "the reader's own plate box always makes one");
  assert.ok(!T.fullyCovered({ ...dim, score: 0.1 }, T.planCovers({ plates: [plate], faces: [{ ...dim, score: 0.1 }] }, 1280, 960, { tune: withGlass(GLASS) })), 'under the glass floor it still does not count');
});

test('glass: the band that needs no detector is drawn only for the plate the reader read, as its own kind', () => {
  const g = { ...GLASS, band: [2.5, 4.5, 5] }, read = { x1: 500, y1: 600, x2: 600, y2: 650 };
  assert.deepEqual(T.glassBand(read, 1280, 960, g.band), { x1: 300, x2: 800, y1: 150, y2: 350 });
  const covers = T.planCovers({ plates: [{ ...read, score: 0.9 }], readBoxes: [read], faces: [] }, 1280, 960, { tune: withGlass(g) });
  const band = covers.filter(c => c.kind === 'glass');
  assert.equal(band.length, 1); assert.equal(band[0].by, 'auto');
  assert.ok(T.fullyCovered({ x1: 520, y1: 200, x2: 560, y2: 250 }, covers), 'a head behind the glass is under it whether or not a detector saw it');
  assert.equal(T.planCovers({ plates: [{ ...read, score: 0.9 }], faces: [] }, 1280, 960, { tune: withGlass(g) }).filter(c => c.kind === 'glass').length, 0, 'no reader box, no band');
});

// ---------- rules 2 and 3 of the fourth measurement (the glass read again, enlarged and toned): off by default ----------
import fs from 'node:fs';
test('glass rules 2 and 3 off: tiles, face regions and covers are exactly what they were before the rules existed', () => {
  const snap = JSON.parse(fs.readFileSync(new URL('./fixtures/redact-covers-before-glass.json', import.meta.url), 'utf8'));
  assert.deepEqual(clone(T.TUNE), snap.tune, 'the shipped TUNE is the one of before: no glass, no zoom, no tone');
  assert.deepEqual(T.glassPasses(T.TUNE.face.glass, T.TUNE.face), [], 'so the worker reads nothing more');
  assert.equal(snap.cases.length, 40);
  for (const [i, c] of snap.cases.entries()) {
    assert.deepEqual(clone(T.planCovers(c.found, c.W, c.H, { rider: c.rider })), c.covers, `covers of case ${i}`);
    assert.deepEqual(clone(T.faceRegions(c.W, c.H, T.TUNE.face)), c.faceRegions, `face regions of case ${i}`);
    assert.deepEqual(clone(T.tiles(c.W, c.H, T.TUNE.plate.tile, T.TUNE.plate.overlap)), c.plateTiles, `plate tiles of case ${i}`);
  }
  // rule 1 and the band alone (as last run left them) ask for no extra read either
  assert.deepEqual(T.glassPasses({ ...GLASS, band: [2.5, 4.5, 5] }, T.TUNE.face), []);
});

test('glass rule 2: the enlarged pass reads the glass again in tiles of zoom px, and names its boxes', () => {
  assert.deepEqual(T.glassPasses({ ...GLASS, zoom: 200 }, T.TUNE.face), [{ tile: 200, gamma: null, stretch: null, name: 'glass200' }]);
  assert.deepEqual(T.glassPasses({ ...GLASS, zoom: 320 }, T.TUNE.face).map(p => p.name), ['glass320']);
  const regions = T.glassReadRegions(T.glassRegions([{ x1: 500, y1: 600, x2: 600, y2: 650 }], 1280, 960, GLASS)); // 200..900 x 0..500
  const tiles = T.glassTiles(regions, T.glassPasses({ ...GLASS, zoom: 200 }, T.TUNE.face)[0], 0.25);
  assert.ok(tiles.length >= 12, `${tiles.length} tiles`);
  for (const t of tiles) { assert.ok(t.x >= 200 && t.y >= 0 && t.x + t.w <= 900 && t.y + t.h <= 500, 'inside the glass'); assert.ok(t.w <= 200 && t.h <= 200); assert.equal(t.pass, 'glass200'); assert.equal(t.glass, 0); }
  // every point of the region is in some tile, and neighbours overlap
  assert.ok(T.fullyCovered(regions[0], tiles.map(t => ({ x1: t.x, y1: t.y, x2: t.x + t.w, y2: t.y + t.h }))));
  assert.ok(tiles.some(t => t.x > 200 && t.x < 400), 'tiles overlap their neighbours');
  // the detector then sees a 200 px tile at 640: a 20 px face is read at 64 px
  assert.equal(T.letterbox(200, 200, T.TUNE.face.S).k, 3.2);
  // a region smaller than a tile is read whole; the same plate found twice gives one region to read
  assert.equal(T.glassTiles([{ x1: 10, y1: 10, x2: 150, y2: 110 }], { tile: 200, name: 'glass200' }).length, 1);
  const twice = T.glassRegions([{ x1: 500, y1: 600, x2: 600, y2: 650 }, { x1: 501, y1: 601, x2: 601, y2: 650 }, { x1: 1000, y1: 700, x2: 1080, y2: 740 }], 1280, 960, GLASS);
  assert.equal(twice.length, 3); assert.equal(T.glassReadRegions(twice).length, 2);
});

test('glass rule 3: the tone change (shadow lifted, the range stretched), alone and with rule 2', () => {
  const tone = { gamma: 0.5, stretch: [2, 98] };
  assert.deepEqual(T.glassPasses({ ...GLASS, tone }, T.TUNE.face), [{ tile: 320, gamma: 0.5, stretch: [2, 98], name: 'glass320gs' }], 'alone: the size of the enlarged pass the picture already gets');
  assert.deepEqual(T.glassPasses({ ...GLASS, zoom: 200, tone }, T.TUNE.face).map(p => p.name), ['glass200', 'glass200gs'], "with rule 2: rule 2's tiles, plain and toned");
  assert.deepEqual(T.glassPasses({ ...GLASS, tone: { gamma: 0.5 } }, T.TUNE.face).map(p => p.name), ['glass320g']);
  assert.deepEqual(T.glassPasses({ ...GLASS, tone: { stretch: [2, 98] } }, T.TUNE.face).map(p => p.name), ['glass320s']);
  // gamma 0.5 lifts shadow and keeps black and white where they are
  const g = T.toneLUT({ gamma: 0.5 });
  assert.equal(g[0], 0); assert.equal(g[255], 255); assert.equal(g[64], 128); assert.equal(g[16], 64);
  for (let i = 1; i < 256; i++) assert.ok(g[i] >= g[i - 1] && g[i] >= i, 'never darker, order kept');
  // no change asked, no change made
  assert.deepEqual([...T.toneLUT({})], Array.from({ length: 256 }, (_, i) => i));
  // a dim region: 2% of pixels under 20, 2% over 90 -> stretched so 20 is black and 90 is white
  const hist = new Array(256).fill(0); hist[5] = 10; hist[20] = 300; hist[50] = 400; hist[90] = 285; hist[200] = 5;
  assert.deepEqual(T.toneRange(hist, [2, 98]), { lo: 20, hi: 90 });
  const s = T.toneLUT({ ...T.toneRange(hist, [2, 98]) });
  assert.equal(s[20], 0); assert.equal(s[90], 255); assert.equal(s[55], 128); assert.equal(s[5], 0); assert.equal(s[200], 255);
  // both: stretched first, then lifted
  assert.equal(T.toneLUT({ lo: 20, hi: 90, gamma: 0.5 })[37.5 | 0], Math.round(255 * Math.sqrt(17 / 70)));
  // a flat region (one level) is left alone rather than divided by zero
  const flat = new Array(256).fill(0); flat[77] = 100; assert.deepEqual(T.toneRange(flat, [2, 98]), { lo: 0, hi: 255 });
});

test('glass rules 2 and 3: a box from the glass reads is a face box like any other, and the score script reads those passes', () => {
  const plate = { x1: 500, y1: 600, x2: 600, y2: 650, score: 0.9 };
  const seen = { x1: 520, y1: 300, x2: 560, y2: 350, score: 0.45, pass: 'glass200gs' }, dim = { x1: 620, y1: 300, x2: 660, y2: 350, score: 0.2, pass: 'glass200' };
  const g = { ...GLASS, floor: undefined, zoom: 200, tone: { gamma: 0.5, stretch: [2, 98] } };
  const covers = T.planCovers({ plates: [plate], faces: [seen, dim] }, 1280, 960, { tune: withGlass(g) });
  assert.ok(T.fullyCovered(seen, covers), 'over the usual floor: covered'); assert.ok(!T.fullyCovered(dim, covers), 'without rule 1 the floor stays 0.3 in the glass too');
  assert.ok(T.fullyCovered(dim, T.planCovers({ plates: [plate], faces: [seen, dim] }, 1280, 960, { tune: withGlass({ ...g, floor: 0.15 }) })), 'with rule 1 its floor applies to them');
  assert.deepEqual([...S.passesOf(withGlass(g).face)], ['base', 'small', 'glass200', 'glass200gs']);
  assert.deepEqual([...S.passesOf(T.TUNE.face)], ['base', 'small'], 'and none when it is off');
  // scored from a run that recorded every pass: only the passes the setting reads count
  const row = { tune: 'wide', W: 1280, H: 960, plates: [{ x1: 500, y1: 600, x2: 600, y2: 650, s: 0.9 }], faces: [{ x1: 520, y1: 300, x2: 560, y2: 350, s: 0.45, p: 'glass200gs' }] };
  const label = { faces: [{ x1: 522, y1: 302, x2: 558, y2: 348, marks: ['behind-glass'] }] };
  assert.equal(S.scorePhoto(label, row, withGlass(g)).faces[0].hidden, true);
  assert.equal(S.scorePhoto(label, row, clone(T.TUNE)).faces[0].hidden, false, 'the shipped covers do not read that pass');
});

test('glass rule 1: the worker decodes down to the glass floor only when the rule is on (else nothing under 0.3 exists to keep)', () => {
  assert.equal(T.faceFloor(T.TUNE.face), 0.3, 'off: the floor the app has');
  assert.equal(T.faceFloor(withGlass({ ...GLASS, floor: 0.2 }).face), 0.2);
  assert.equal(T.faceFloor(withGlass({ ...GLASS, floor: undefined, zoom: 200 }).face), 0.3, 'rules 2 and 3 alone do not lower it');
  assert.equal(T.faceFloor(withGlass({ ...GLASS, floor: 0.6 }).face), 0.3, 'and it is never raised');
  // decoded at that floor, a 0.2 box outside any glass region is still dropped by planCovers
  const far = { x1: 100, y1: 100, x2: 140, y2: 150, score: 0.22, pass: 'base' };
  assert.equal(T.planCovers({ plates: [], faces: [far] }, 1280, 960, { tune: withGlass({ ...GLASS, floor: 0.2 }) }).length, 0);
});
