// node --test: which camera frames are worth reading and what the camera is asked for (lib/capture.js).
// Generated patches and invented TST plates only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../../lib/capture.js');

// a 64 x 64 patch of vertical bars, optionally smeared sideways by n pixels and dimmed
function bars(smear = 0, gain = 1) {
  const w = 64, h = 64, row = Array.from({ length: w }, (_, x) => (Math.floor(x / 4) % 2 ? 230 : 30));
  const blurred = row.map((_, x) => { let s = 0, n = 0; for (let k = -smear; k <= smear; k++) { const v = row[x + k]; if (v != null) { s += v; n++; } } return s / n; });
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = blurred[x] * gain; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; }
  return C.patchStats(px, w, h);
}

test('capture: a smeared patch scores less sharp than a clean one, and brightness is the mean', () => {
  const clean = bars(0), soft = bars(2), smeared = bars(4);
  assert.ok(clean.sharp > soft.sharp && soft.sharp > smeared.sharp, `${clean.sharp} > ${soft.sharp} > ${smeared.sharp}`);
  assert.ok(Math.abs(clean.lum - 130) < 5, `mean brightness ${clean.lum}`);
  assert.equal(C.isDark(bars(0, 0.2).lum), true);
  assert.equal(C.isDim(bars(0, 0.45).lum), true, 'dusk is dim but not dark');
  assert.equal(C.isDark(bars(0, 0.45).lum), false);
  assert.equal(C.isDim(clean.lum), false);
});

test('capture: the live view skips a smeared frame, but never more than four in a row', () => {
  assert.equal(C.skipFrame(30, 100, 0), true, 'far less sharp than the best seen lately');
  assert.equal(C.skipFrame(45, 100, 0), false, 'sharp enough');
  assert.equal(C.skipFrame(30, 100, C.SKIP_MAX), false, 'the scene has changed: read it anyway');
  assert.equal(C.skipFrame(0, 0, 0), false, 'nothing to compare with yet');
  const T = true, F = false;
  assert.equal(C.shaky([T, T, T, T, F, T, T, T, T, F]), true, 'most frames smeared: say so');
  assert.equal(C.shaky([F, F, T, F, F, F, T, F, F, F]), false, 'the odd smeared frame is normal');
  assert.equal(C.shaky([T, T, T, T]), false, 'too few looks to say');
});

test('capture: a tap takes at least three frames, stops early on a sharp one, and waits for a lens still focusing', () => {
  assert.equal(C.burstDone([50, 60], 100), false, 'never fewer than three');
  assert.equal(C.burstDone([50, 60, 95], 100), true, 'as sharp as the scene has lately been');
  assert.equal(C.burstDone([50, 60, 55], 100), false, 'not sharp yet: keep going');
  assert.equal(C.burstDone([50, 60, 55, 58, 52, 57], 100), true, 'six frames and no trend: stop');
  assert.equal(C.burstDone([10, 20, 30, 40, 50, 60], 0), false, 'each frame sharper than the last: the lens is still focusing');
  assert.equal(C.burstDone([10, 20, 30, 40, 50, 60, 70, 80, 90], 0), true, 'never more than nine');
  assert.equal(C.sharpestIndex([50, 60, 95, 40]), 2);
  assert.equal(C.sharpestIndex([7]), 0);
});

test('capture: Light is asked for in the dark, and comes on by itself only when the rider chose that', () => {
  const dark = { dark: true, canTorch: true, torch: false, darkLooks: 5 };
  assert.deepEqual(C.lightAdvice(dark), { prompt: true, auto: false }, 'asked for, not switched on');
  assert.deepEqual(C.lightAdvice({ ...dark, autoLight: true }), { prompt: true, auto: true });
  assert.equal(C.lightAdvice({ ...dark, autoLight: true, darkLooks: 1 }).auto, false, 'one dark frame is not enough');
  assert.equal(C.lightAdvice({ ...dark, autoLight: true, hasPlate: true }).auto, false, 'a plate is being read: leave the light alone');
  assert.equal(C.lightAdvice({ ...dark, autoLight: true, userTurnedOff: true }).auto, false, 'the rider turned it off: it stays off');
  assert.deepEqual(C.lightAdvice({ ...dark, torch: true }), { prompt: false, auto: false }, 'already on');
  assert.deepEqual(C.lightAdvice({ ...dark, canTorch: false }), { prompt: false, auto: false }, 'this camera has no light');
  assert.deepEqual(C.lightAdvice({ dark: false, canTorch: true }), { prompt: false, auto: false });
});

test('capture: exposure is reported in plain units, and the steady limit follows from it', () => {
  assert.equal(C.exposureText({ exposureTime: 333, iso: 800 }), '1/30 s, ISO 800', 'the camera counts in 100 microsecond units');
  assert.equal(C.exposureText({ exposureTime: 20 }), '1/500 s');
  assert.equal(C.exposureText({ exposureTime: 5000 }), '0.5 s');
  assert.equal(C.exposureText({}), '');
  assert.equal(C.exposureText(null), '');
  const slow = C.steadyLimit(5, 1 / 30), fast = C.steadyLimit(5, 1 / 250);
  assert.ok(slow > 2.5 && slow < 4, `at 1/30 s a plate 5 m away allows about 3 degrees a second, got ${slow}`);
  assert.ok(Math.abs(fast / slow - 250 / 30) < 0.01, 'a shorter exposure allows that much more movement');
  assert.ok(C.steadyLimit(2.5, 1 / 30) > 1.9 * slow, 'twice as close, about twice the room');
  assert.equal(C.steadyLimit(5, null), null);
});

test('capture: a short exposure is offered only where the camera lets a page set one', () => {
  assert.equal(C.shutterPlan({}), null);
  assert.equal(C.shutterPlan({ exposureMode: ['continuous'], exposureTime: { min: 1, max: 1000 } }), null, 'no manual mode');
  assert.equal(C.shutterPlan({ exposureMode: ['continuous', 'manual'] }), null, 'no exposure range');
  const p = C.shutterPlan({ exposureMode: ['continuous', 'manual'], exposureTime: { min: 1, max: 5000 }, iso: { min: 50, max: 3200 } });
  assert.deepEqual(p, { steps: [20, 40, 83, 167], iso: 3200, auto: 'continuous' });
  const narrow = C.shutterPlan({ exposureMode: ['manual'], exposureTime: { min: 50, max: 100 } });
  assert.deepEqual(narrow, { steps: [50, 83, 100], iso: null, auto: null }, 'kept inside what the camera allows, no repeats');
  const stepped = C.shutterPlan({ exposureMode: ['manual', 'continuous'], exposureTime: { min: 10, max: 100, step: 5 } });
  assert.deepEqual(stepped.steps, [20, 40, 85, 100], 'on the steps the camera lists (the test camera in Chromium counts in fives)');
  // the loop: stay while the frame can be read, lengthen when it is nearly black, give up at the longest
  assert.equal(C.shutterNext(p, 0, 40), 0);
  assert.equal(C.shutterNext(p, 0, 5), 1);
  assert.equal(C.shutterNext(p, 3, 5), -1);
});

test('capture: of two reads of one scene, the sure one wins, then the agreed one, then the firmer one', () => {
  const r = (plate, o = {}) => ({ plate, ...o });
  const still = r('TST1234', { pmin: 0.6 }), stack = r('TST1284', { sure: true, agree: true, pmin: 0.9 });
  assert.equal(C.betterRead(still, stack), stack);
  assert.equal(C.betterRead(stack, still), stack);
  assert.equal(C.betterRead(r('TST1234', { agree: true, pmin: 0.5 }), r('TST9999', { pmin: 0.99 })).plate, 'TST1234', 'two readers agreeing beats one sure of itself');
  assert.equal(C.betterRead(r('TST1234', { pmin: 0.7 }), r('TST1234', { pmin: 0.7 })).plate, 'TST1234', 'a tie keeps the first (the still photo)');
  assert.equal(C.betterRead(r(''), r('TST1234')).plate, 'TST1234');
  assert.equal(C.betterRead(r('TST1234'), null).plate, 'TST1234');
  assert.equal(C.betterRead(null, null), null);
});
