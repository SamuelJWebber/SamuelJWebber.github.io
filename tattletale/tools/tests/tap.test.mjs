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

test('one report\'s slow answers: the code that reads, looks up and opens works on its own report, never on "whatever is on the screen"', () => {
  for (const name of ['async function readShot(', 'async function locateLater(', 'async function sharedAssist(', 'async function applyAI(']) {
    const bare = cut(name).split('\n').filter(l => !/^\s*\/\//.test(l)).filter(l => /\bdraft\.|\bObject\.assign\(draft\b|\blastShot\b/.test(l)); // "draft === d" only asks
    assert.deepEqual(bare, [], `${name}: writes on the report on the screen`);
  }
});

// ---------- the reader worker: dies or hangs, restarts once, then stops and says so ----------
function readerSandbox() {
  const workers = [], timers = [], note = { textContent: '' }, bar = { hidden: false, firstElementChild: { style: {} } };
  class Worker { constructor(url) { this.url = url; this.sent = []; this.ended = false; workers.push(this); } postMessage(m) { this.sent.push(m); } terminate() { this.ended = true; } }
  const ctx = {
    Worker, workers, timers, note, bar, updateChips() {},
    setTimeout: (fn, ms) => { const t = { fn, ms, on: true }; timers.push(t); return t; }, clearTimeout: t => { if (t) t.on = false; },
    $: q => (q === '#ocr-note' ? note : bar),
  };
  vm.createContext(ctx);
  vm.runInContext([line('const READ_TIMEOUT_MS = '), line('const READER_STOPPED = '), cut('const ocr = {') + ';', line('const READER_MB = '), line('const ocrPct = '), cut('function updateOcrProgress('),
    'this.ocr = ocr; this.READER_STOPPED = READER_STOPPED; this.READ_TIMEOUT_MS = READ_TIMEOUT_MS;'].join('\n'), ctx);
  ctx.ready = w => w.onmessage({ data: { type: 'ready', part: 2, textReader: true } });
  return ctx;
}
const bitmap = () => ({ closed: false, close() { this.closed = true; } });
const settle = p => p.then(v => ['ok', v], e => ['no', e.message]);

test('reader worker: a worker that dies fails the reads on their way and starts a new one, once; a second death stops the reader and says so', async () => {
  const s = readerSandbox(), { ocr } = s;
  ocr.init(); s.ready(s.workers[0]);
  assert.equal(ocr.running(), true);
  const a = settle(ocr.read(bitmap(), { live: true }));
  s.workers[0].onerror(new Event('error'));
  assert.deepEqual(await a, ['no', s.READER_STOPPED], 'the read on its way fails, never hangs');
  assert.equal(s.workers.length, 2, 'a new worker'); assert.equal(s.workers[0].ended, true);
  assert.equal(ocr.running(), false, 'no tap opens a text until the new worker is in');
  s.ready(s.workers[1]); assert.equal(ocr.running(), true);
  const b = settle(ocr.read(bitmap(), { live: true }));
  s.workers[1].onerror(new Event('error'));
  assert.deepEqual(await b, ['no', s.READER_STOPPED]);
  assert.equal(s.workers.length, 2, 'no third worker'); assert.equal(ocr.stopped, true); assert.equal(ocr.running(), false);
  s.ocr.init(); assert.equal(s.workers.length, 2, 'init does not start one either');
  assert.equal(s.note.textContent, 'The plate reader stopped. Reload the app.');
  const bm = bitmap();
  assert.deepEqual(await settle(ocr.read(bm, { live: true })), ['no', s.READER_STOPPED], 'a read after that fails at once');
  assert.equal(bm.closed, true, 'and frees its frame');
});

test('reader worker: a read that never comes back times out (live 10 s), which counts as a death; a read that answers clears its timer', async () => {
  const s = readerSandbox(), { ocr } = s;
  // before the reader is in, a read waits for the download with no timer
  ocr.init(); const early = ocr.read(bitmap(), {}); assert.equal(s.timers.length, 0);
  s.ready(s.workers[0]);
  const first = s.workers[0].sent.find(m => m.type === 'read'); s.workers[0].onmessage({ data: { type: 'result', id: first.id, plate: 'TST1234' } });
  assert.equal((await early).plate, 'TST1234');
  const ok = ocr.read(bitmap(), { live: true }), t = s.timers.at(-1);
  assert.equal(t.ms, 10000, 'live reads wait 10 s');
  const m = s.workers[0].sent.filter(x => x.type === 'read').at(-1); s.workers[0].onmessage({ data: { type: 'result', id: m.id, plate: 'TST1234' } });
  assert.equal((await ok).plate, 'TST1234'); assert.equal(t.on, false, 'timer cleared');
  const hung = settle(ocr.read(bitmap(), { live: true })), photo = settle(ocr.read(bitmap(), { maxSide: 1600 }));
  assert.equal(s.timers.at(-1).ms, 60000, 'other reads wait 60 s');
  s.timers.at(-2).fn(); // 10 s pass with no answer
  assert.deepEqual(await hung, ['no', s.READER_STOPPED]); assert.deepEqual(await photo, ['no', s.READER_STOPPED], 'every read on its way fails');
  assert.equal(s.workers.length, 2, 'restarted once');
  s.timers.at(-1).fn(); assert.equal(s.workers.length, 2, 'the old read\'s timer does nothing more');
  s.ready(s.workers[1]); const again = settle(ocr.read(bitmap(), { live: true })); s.timers.at(-1).fn();
  assert.deepEqual(await again, ['no', s.READER_STOPPED]); assert.equal(ocr.stopped, true, 'a second time out stops it');
});

test('reader worker: one tap opens a text only while the reader is running; the plate chip says it stopped', () => {
  assert.match(cut('async function tapReport('), /const ready = ocr\.running\(\) && /);
  assert.match(cut('function updateChips('), /ocr\.stopped \? READER_STOPPED/);
});
