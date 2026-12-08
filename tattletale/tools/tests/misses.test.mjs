// node --test: lib/misses.js (bad reads kept on the phone) and the one-tap rules in lib/report.js.
// Synthetic data only: invented TST plates, byte patterns standing in for pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { IDBFactory } from 'fake-indexeddb';

const require = createRequire(import.meta.url);
const M = require('../../lib/misses.js');
const B = require('../../lib/backup.js');
const R = require('../../lib/report.js');
const S = require('../../lib/store.js');

const pic = n => new Blob([new Uint8Array(n).fill(7)], { type: 'image/jpeg' });
const rec = (over = {}) => ({ blob: pic(900), w: 1920, h: 1080, read: { plate: 'TST1Z34', score: 4.1, sure: false, via: 'plate' }, shown: 'TST1Z34', truth: '', truthState: 'NY', camera: { video: '3840x2160' }, source: 'camera', ...over });

test('bad reads: kept with the picture and what the reader said, in a database of their own', async () => {
  const idb = new IDBFactory(), m = M.create({ indexedDB: idb });
  assert.equal(await m.count(), 0);
  const id = await m.add(rec());
  assert.match(id, /^m[a-z0-9]+$/);
  const [one] = await m.list();
  assert.equal(one.read.plate, 'TST1Z34'); assert.equal(one.truth, ''); assert.equal(one.blob.size, 900); assert.ok(one.at);
  assert.equal(await m.count(), 1); assert.equal(await m.bytes(), 900);
  // the report log's database is a different one and is not opened, upgraded or touched
  const store = S.create({ indexedDB: idb }); await store.init();
  assert.equal(store.all().length, 0); assert.notEqual(M.DB, S.DB);
});

test('bad reads: the plate the rider types becomes the truth', async () => {
  const m = M.create({ indexedDB: new IDBFactory() }), id = await m.add(rec());
  assert.equal(await m.setTruth(id, 'tst-1234', 'NY'), true);
  assert.equal((await m.list())[0].truth, 'TST1234');
  assert.equal(await m.setTruth('nope', 'TST0000', 'NY'), false);
});

test('bad reads: the .zip is a folder tools/bench can replay (pictures at the top, labels.csv, misses.json)', async () => {
  const m = M.create({ indexedDB: new IDBFactory() });
  assert.equal(await m.exportZip(B.zipStore), null, 'nothing to save');
  const a = await m.add(rec({ truth: 'TST1234' })); await new Promise(r => setTimeout(r, 3)); const b = await m.add(rec({ read: { plate: '', via: 'text' }, shown: '' }));
  const x = await m.exportZip(B.zipStore, new Date('2026-12-08T12:00:00Z'));
  assert.equal(x.name, 'tattletale-bad-reads-2026-12-08.zip'); assert.equal(x.count, 2);
  const entries = await B.readZip(x.blob), names = entries.map(e => e.name);
  assert.deepEqual(names, ['README.txt', 'labels.csv', 'misses.json', `miss-${a}.jpg`, `miss-${b}.jpg`]);
  const text = async n => (await entries.find(e => e.name === n).blob()).text();
  assert.equal(await text('labels.csv'), `file,plate,state,app_plate\nmiss-${a}.jpg,TST1234,NY,TST1Z34\nmiss-${b}.jpg,,,\n`);
  const meta = JSON.parse(await text('misses.json'));
  assert.equal(meta.length, 2); assert.equal(meta[0].read.plate, 'TST1Z34'); assert.equal(meta[0].bytes, 900); assert.equal('blob' in meta[0], false);
  assert.equal((await entries[3].blob()).size, 900);
  await m.clear(); assert.equal(await m.count(), 0);
});

test('bad reads: the list stops at its limit instead of filling the phone', async () => {
  const m = M.create({ indexedDB: new IDBFactory() });
  for (let i = 0; i < M.MAX; i++) assert.ok(await m.add(rec({ blob: pic(3) })));
  assert.equal(await m.add(rec()), '');
  assert.equal(await m.count(), M.MAX);
});

// ---------- when a plate read may go out in one tap (lib/report.js) ----------
const plate = (sure, over = {}) => ({ plate: 'TST1234', score: 5, sure, ...over });
test('one tap, a still photo: the plate models must be sure; the general reader alone keeps its old rule', () => {
  assert.equal(R.plateSureAlone(plate(true)), true);
  assert.equal(R.plateSureAlone(plate(false)), false);
  assert.equal(R.plateSureAlone({ plate: 'TST1234', score: 4, zoomed: false }), true, 'general reader, first pass');
  assert.equal(R.plateSureAlone({ plate: 'TST1234', score: 4, zoomed: true }), false, 'general reader, second look');
  assert.equal(R.plateAccepted({ plate: 'TST1234', score: 3.39 }), ''); assert.equal(R.plateAccepted(plate(true)), 'TST1234');
});
test('one tap, the live camera: a sure read needs a second frame that read the same plate', () => {
  assert.equal(R.plateUnsureLive(plate(true), 1), true, 'sure, but only one frame');
  assert.equal(R.plateUnsureLive(plate(true), 2), false, 'sure, and seen twice');
  assert.equal(R.plateUnsureLive(plate(false), 5), true, 'never sure, however often it repeats');
  // without the plate models: two agreeing frames, or one clear first-pass read
  assert.equal(R.plateUnsureLive({ plate: 'TST1234', score: 4.9 }, 1), false);
  assert.equal(R.plateUnsureLive({ plate: 'TST1234', score: 4.0 }, 1), true);
  assert.equal(R.plateUnsureLive({ plate: 'TST1234', score: 4.0, zoomed: true }, 2), false);
});
