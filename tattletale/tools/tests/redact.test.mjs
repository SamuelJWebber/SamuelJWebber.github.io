// lib/redact.js: the caption strip, tiles, the two detectors' decoders, growing, merging and the coverage check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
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

test('merge: overlapping covers become their union, so a cover never shrinks', () => {
  const m = T.merge([{ x1: 0, y1: 0, x2: 10, y2: 10, score: 0.5, kind: 'plate' }, { x1: 8, y1: 8, x2: 20, y2: 20, score: 0.9, kind: 'plate' }, { x1: 100, y1: 100, x2: 110, y2: 110, kind: 'face' }, { x1: 102, y1: 102, x2: 104, y2: 104, kind: 'face' }]);
  assert.equal(m.length, 2);
  assert.deepEqual([m[0].x1, m[0].y1, m[0].x2, m[0].y2, m[0].score], [0, 0, 20, 20, 0.9]);
  assert.deepEqual([m[1].x1, m[1].x2], [100, 110]);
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

test('a drag on the preview: any direction, inside the picture, never thinner than 12 px', () => {
  assert.deepEqual(T.dragRect(50, 60, 10, 20, 100, 100), { x1: 10, y1: 20, x2: 50, y2: 60 });
  const tap = T.dragRect(5, 5, 6, 6, 100, 100); assert.ok(tap.x2 - tap.x1 >= 12 && tap.y2 - tap.y1 >= 12 && tap.x1 >= 0);
  assert.deepEqual(T.dragRect(-20, -20, 300, 300, 100, 80), { x1: 0, y1: 0, x2: 100, y2: 80 });
});

test('the hold-out rule fixed before tuning', () => {
  assert.equal(T.heldOut(0), true); assert.equal(T.heldOut(3), true); assert.equal(T.heldOut(255), true); assert.equal(T.heldOut(4), false);
});
