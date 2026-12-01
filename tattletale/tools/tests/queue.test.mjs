// The photo queue, with synthetic photos: JPEGs built here with EXIF time and GPS and invented TST plates.
// Fixture-proven, not seen live. The browser side (picker, review screen, one text per tap) is in flow.playwright.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { exifJpeg } from './jpeg.mjs';
const require = createRequire(import.meta.url);
const exifr = require('../../lib/exifr.lite.umd.js');
const Q = require('../../lib/queue.js'), R = require('../../lib/report.js');

const SOHO = { lat: 40.72260, lon: -73.99820 };
const north = m => ({ lat: SOHO.lat + m / 111320, lon: SOHO.lon });
// what the app does to one picked file, minus the screen: EXIF -> meta -> a queued draft (the plate comes from a name table, as no reader runs here)
const PLATES = {};
function makeDeps(store, log = {}) {
  let inFlight = 0; log.maxInFlight = 0;
  return {
    async prepare(f) {
      inFlight++; log.maxInFlight = Math.max(log.maxInFlight, inFlight);
      await new Promise(r => setTimeout(r, 2));
      const meta = Q.metaFromExif(await exifr.parse(f.bytes, { reviveValues: false }));
      inFlight--;
      const gps = meta.lat != null;
      return { r: {
        id: 'q-' + f.name, status: 'queued', createdAt: '2026-11-29T20:00:00.000Z', observedAt: meta.when || '2026-11-29T00:00:00', timeSource: meta.when ? 'photo' : 'file',
        plate: PLATES[f.name] || '', lat: meta.lat, lon: meta.lon, locSource: gps ? 'photo' : '', acc: meta.acc, locMatchM: gps ? 8 : null,
        street: gps ? 'CROSBY ST' : '', borough: gps ? 'MANHATTAN' : '', where: 'front', houseNumber: '', fromPhoto: true,
      } };
    },
    list: () => store, add: async c => { store.push(c.r); },
    merge: async (base, c) => { base.rechecks = [...(base.rechecks || []), Q.recheckOf(base, c.r, base.id + '#k1')]; },
  };
}
const photo = (name, plate, when, pos, extra = {}) => { PLATES[name] = plate; return { name, bytes: exifJpeg({ when, lat: pos?.lat, lon: pos?.lon, acc: pos ? 6 : undefined, ...extra }) }; };

test('5 files build 5 drafts, read one at a time', async () => {
  const files = ['A', 'B', 'C', 'D', 'E'].map((c, i) => photo('f' + i, 'TST000' + i, `2026-11-29T08:${10 + i * 4}:00`, north(i * 300)));
  const store = [], log = {};
  const out = await Q.ingest(files, makeDeps(store, log));
  assert.equal(out.added.length, 5); assert.equal(out.merged.length, 0); assert.equal(out.failed.length, 0);
  assert.equal(store.length, 5);
  assert.equal(log.maxInFlight, 1, 'the plate reader is single-threaded: never two photos at once');
  assert.deepEqual(Q.queuedOf(store).map(r => r.plate), ['TST0000', 'TST0001', 'TST0002', 'TST0003', 'TST0004'], 'queue runs in the order the cars were seen');
  assert.ok(store.every(r => Q.stopsFor(r).length === 0), 'each one is ready for one tap');
});

test('two photos of one plate, 3 minutes and a few metres apart, merge into one draft with a re-check', async () => {
  const store = [];
  const out = await Q.ingest([photo('m1', 'TST9999', '2026-11-29T08:10:00', SOHO), photo('m2', 'TST9999', '2026-11-29T08:13:00', north(8))], makeDeps(store));
  assert.equal(out.added.length, 1); assert.equal(out.merged.length, 1); assert.equal(store.length, 1);
  assert.equal(store[0].rechecks.length, 1);
  assert.equal(store[0].rechecks[0].at, new Date(R.fromLocalInput('2026-11-29T08:13:00')).toISOString());
});

test('the same plate does not merge when it is too late, too far, or not the same plate', async () => {
  const cases = [
    ['11 minutes apart', photo('l1', 'TST1111', '2026-11-29T08:00:00', SOHO), photo('l2', 'TST1111', '2026-11-29T08:11:00', SOHO)],
    ['60 m apart', photo('d1', 'TST2222', '2026-11-29T08:00:00', SOHO), photo('d2', 'TST2222', '2026-11-29T08:02:00', north(60))],
    ['different plates', photo('p1', 'TST3333', '2026-11-29T08:00:00', SOHO), photo('p2', 'TST3334', '2026-11-29T08:01:00', SOHO)],
    ['no plate read on either', photo('n1', '', '2026-11-29T08:00:00', SOHO), photo('n2', '', '2026-11-29T08:01:00', SOHO)],
    ['no GPS on the second (distance unknown)', photo('g1', 'TST4444', '2026-11-29T08:00:00', SOHO), photo('g2', 'TST4444', '2026-11-29T08:01:00', null)],
  ];
  for (const [name, a, b] of cases) {
    const store = [], out = await Q.ingest([a, b], makeDeps(store));
    assert.equal(out.merged.length, 0, name); assert.equal(store.length, 2, name);
  }
  assert.equal(Q.sameCar({ plate: 'TST5555', lat: SOHO.lat, lon: SOHO.lon, observedAt: '2026-11-29T08:00:00' }, { plate: 'TST5555', lat: north(49).lat, lon: SOHO.lon, observedAt: '2026-11-29T08:10:00' }), true, '50 m and 10 min are inside the rule');
});

test('a photo with no GPS stops for an address', async () => {
  const store = [];
  await Q.ingest([photo('x1', 'TST7777', '2026-11-29T09:00:00', null)], makeDeps(store));
  const stops = Q.stopsFor(store[0]);
  assert.ok(stops.includes('Needs an address'), stops.join(' | '));
});

test('a draft that is not clear says why: unsure plate, no capture time, GPS ±60 m', () => {
  const base = { id: 'a', street: 'CROSBY ST', plate: 'TST1234', locSource: 'photo', acc: 6, locMatchM: 8, timeSource: 'photo', createdAt: '2026-11-29T20:00:00.000Z' };
  assert.deepEqual(Q.stopsFor(base), []);
  assert.ok(Q.stopsFor({ ...base, plateUnsure: true }).includes('Check the plate'));
  assert.ok(Q.stopsFor({ ...base, plate: '' }).includes('No plate read'));
  assert.ok(Q.stopsFor({ ...base, timeSource: 'file' }).includes('No capture time in the photo'));
  assert.ok(Q.stopsFor({ ...base, acc: 60 }).some(s => /GPS is ±60 m/.test(s)));
});

test('a file that cannot be read is counted, not fatal, and the rest still queue', async () => {
  const store = [], deps = makeDeps(store), prepare = deps.prepare;
  deps.prepare = async f => { if (f.name === 'bad') throw new Error('boom'); return prepare(f); };
  const out = await Q.ingest([photo('ok1', 'TST0001', '2026-11-29T08:00:00', SOHO), { name: 'bad', bytes: Buffer.from('x') }, photo('ok2', 'TST0002', '2026-11-29T08:01:00', north(500))], deps);
  assert.deepEqual(out.failed, [1]); assert.equal(store.length, 2);
});

test('EXIF in another time zone is converted to New York time; blanked GPS is flagged', () => {
  const m = Q.metaFromExif({ DateTimeOriginal: '2026:11:29 14:00:00', OffsetTimeOriginal: '+01:00' }); // 14:00 in Paris = 08:00 in New York
  assert.equal(m.when, '2026-11-29T08:00:00');
  assert.equal(Q.metaFromExif({ DateTimeOriginal: '2026:11:29 08:00:00', GPSLatitude: [0, 0, 0] }).gpsBlanked, true);
  assert.equal(Q.metaFromExif(null).when, '');
});

test('the hand-built JPEG reads back through the app\'s EXIF reader: time, GPS and accuracy', async () => {
  const m = Q.metaFromExif(await exifr.parse(exifJpeg({ when: '2026-11-29T08:15:30', lat: 40.7226, lon: -73.9982, acc: 6.5 }), { reviveValues: false }));
  assert.equal(m.when, '2026-11-29T08:15:30'); assert.ok(Math.abs(m.lat - 40.7226) < 1e-4); assert.ok(Math.abs(m.lon + 73.9982) < 1e-4); assert.ok(Math.abs(m.acc - 6.5) < 0.01);
});
