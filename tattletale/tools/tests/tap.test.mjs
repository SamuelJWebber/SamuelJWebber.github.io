// node --test: the one-tap glue in app.js, run on its own source with fake clocks and a fake reader worker.
// app.js is a page script, so the functions under test are cut out of it by name and run in a small sandbox.
// Synthetic data only: TST plates, made-up times.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const app = fs.readFileSync(path.join(APP, 'app.js'), 'utf8');
const R = createRequire(import.meta.url)('../../lib/report.js');

// the text of `start` up to the brace that closes the first one after it (template literals here are balanced)
function cut(start) {
  const i = app.indexOf(start); assert.ok(i >= 0, `app.js has ${start}`);
  let d = 0;
  for (let j = app.indexOf('{', i); j < app.length; j++) { if (app[j] === '{') d++; else if (app[j] === '}' && --d === 0) return app.slice(i, j + 1); }
  throw new Error(`unbalanced ${start}`);
}
const line = start => { const i = app.indexOf(start); assert.ok(i >= 0, `app.js has ${start}`); return app.slice(i, app.indexOf('\n', i)); };

// a wall clock (Date.now) and a monotonic one (performance.now) that the test moves by hand
function clocks() {
  const c = { wall: Date.parse('2026-11-20T15:00:00Z'), mono: 5000 };
  c.tick = ms => { c.wall += ms; c.mono += ms; };
  c.Date = class extends Date { static now() { return c.wall; } };
  c.performance = { now: () => c.mono };
  return c;
}
function liveSandbox(c) {
  const ctx = { cam: { votes: [], live: null, facts: {} }, TTReport: R, drawGuide() {}, Date: c.Date, performance: c.performance };
  vm.createContext(ctx);
  vm.runInContext([line('const mono = '), cut('function noteLive('), cut('function livePlate('), 'this.mono = mono; this.noteLive = noteLive; this.livePlate = livePlate;'].join('\n'), ctx);
  return ctx;
}
const SURE = { plate: 'TST1234', state: 'NY', score: 5, sure: true, rivals: 0 };
const REGION = { x: 0, y: 0, w: 640, h: 480 };

test('one tap, clock: a read from before the photo does not count as after it when the phone\'s clock steps back 2 s during the burst', () => {
  const c = clocks(), s = liveSandbox(c);
  let at = s.mono(); c.tick(300); s.noteLive(SURE, REGION, at); // a frame read sure
  c.tick(200); at = s.mono(); c.tick(300); s.noteLive(SURE, REGION, at); // a second frame agrees, both before the tap
  const lp0 = s.livePlate(); assert.ok(lp0 && !lp0.unsure, 'sure before the tap');
  c.tick(100); c.wall -= 2000; // the tap, then a network time fix sets the clock back 2 s while the burst runs
  c.tick(400); const shotAt = s.mono(); // the burst ends
  c.tick(80);
  assert.equal(R.readAfterShot(s.livePlate(), lp0.plate, shotAt), false, 'no frame captured after the photo was read');
  // a frame captured after the photo, read sure: that one counts
  at = s.mono(); c.tick(300); s.noteLive(SURE, REGION, at);
  assert.equal(R.readAfterShot(s.livePlate(), lp0.plate, shotAt), true);
});

test('one tap, clock: a 60 s step back neither keeps an old read on screen nor old votes, and a 60 s step forward does not drop a fresh one', () => {
  const c = clocks(), s = liveSandbox(c);
  let at = s.mono(); c.tick(300); s.noteLive(SURE, REGION, at);
  c.wall -= 60000; c.tick(3100);
  assert.equal(s.livePlate(), null, 'a read 3.1 s old is gone, whatever the wall clock did');
  c.tick(1000); at = s.mono(); c.tick(300); s.noteLive({ ...SURE, plate: 'TST5678' }, REGION, at);
  assert.equal(s.cam.votes.length, 1, 'the vote from 4.4 s ago is dropped');
  assert.equal(s.livePlate().unsure, true, 'one frame alone is not sure');
  c.wall += 60000; c.tick(500);
  assert.equal(s.livePlate()?.plate, 'TST5678', 'a step forward does not age a read 0.5 s old');
});

test('one tap, clock: the tap, the photo and every frame time use the monotonic clock; the stored times stay wall-clock', () => {
  assert.match(line('const mono = '), /performance\.now\(\)/);
  const tap = cut('async function tapReport('), scan = cut('async function scanLoop(');
  assert.match(tap, /const t0 = mono\(\);/); assert.match(tap, /const shotAt = mono\(\);/); assert.match(tap, /while \(mono\(\) - t0 < TAP_WAIT_MS/);
  assert.match(scan, /const frameAt = mono\(\),/);
  for (const [name, src] of [['tapReport', tap], ['scanLoop', scan], ['noteLive', cut('function noteLive(')], ['livePlate', cut('function livePlate(')]]) {
    const times = src.split('\n').filter(l => /Date\.now\(\)/.test(l) && !/sendGate|sentAt|toISOString/.test(l));
    assert.deepEqual(times, [], `${name} compares wall-clock times`);
  }
  assert.match(tap, /r\.sentAt = new Date\(\)\.toISOString\(\)/, 'the time stored is the wall clock');
});
