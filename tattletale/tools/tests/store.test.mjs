// node --test: lib/store.js on fake-indexeddb (an in-memory IndexedDB). Synthetic data only.
// fake-indexeddb has no storage quota, so the 500-photo test proves the code path and the record shape,
// not a phone's real quota (the Playwright flow test runs the same load in Chromium).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb';
import { report } from './fixtures.mjs';

const require = createRequire(import.meta.url);
const S = require('../../lib/store.js');
const R = require('../../lib/report.js');

class MemLS { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } }
const fakeStorage = () => { const s = { persistCalls: 0, persist: async () => { s.persistCalls++; return true; }, persisted: async () => false, estimate: async () => ({ usage: 1, quota: 2 }) }; return s; };
const make = (over = {}) => S.create({ indexedDB: new IDBFactory(), IDBKeyRange, localStorage: new MemLS(), storage: fakeStorage(), migrate: R.migrateReport, ...over });
const plate = i => 'TST' + String(i).padStart(4, '0');

test('migration: 300 localStorage reports are all present afterwards, and the old key is gone', async () => {
  const ls = new MemLS();
  const old = Array.from({ length: 300 }, (_, i) => report({ id: 'old' + i, plate: plate(i), status: i % 3 === 0 ? 'texted' : i % 3 === 1 ? 'web' : 'logged', ref: i % 6 === 0 ? `311-6${String(i).padStart(7, '0')}` : '', createdAt: new Date(Date.UTC(2026, 9, 1) + i * 3600e3).toISOString(), thumb: 'data:image/jpeg;base64,' + 'A'.repeat(30000) }));
  ls.setItem(S.OLD_KEY, JSON.stringify(old));
  const idb = new IDBFactory();
  const s = make({ indexedDB: idb, localStorage: ls });
  await s.init();
  assert.equal(s.migrated, 300);
  assert.equal(ls.getItem(S.OLD_KEY), null, 'old key deleted');
  const all = s.all();
  assert.equal(all.length, 300);
  assert.deepEqual(new Set(all.map(r => r.id)), new Set(old.map(r => r.id)));
  assert.equal(all[0].id, 'old299', 'newest first');
  // old "texted" meant Messages opened: only rows with an SR number stay texted
  const byId = Object.fromEntries(all.map(r => [r.id, r]));
  assert.equal(byId.old0.status, 'texted'); assert.equal(byId.old3.status, 'opened'); assert.equal(byId.old1.status, 'web'); assert.equal(byId.old2.status, 'logged');
  assert.equal(byId.old5.thumb.length, old[5].thumb.length, 'thumbnails carried over');
  // a second start reads them back from IndexedDB, not from the (deleted) key
  const s2 = make({ indexedDB: idb, localStorage: ls });
  await s2.init();
  assert.equal(s2.all().length, 300); assert.equal(s2.migrated, 0);
});

test('migration: an unreadable old key is left alone, never deleted', async () => {
  const ls = new MemLS(); ls.setItem(S.OLD_KEY, '{not json');
  const s = make({ localStorage: ls }); await s.init();
  assert.equal(s.all().length, 0); assert.equal(ls.getItem(S.OLD_KEY), '{not json');
});

test('500 synthetic reports, each with a 200 KB photo, save without a quota error', async () => {
  let full = 0;
  const s = make({ onFull: () => full++ });
  await s.init();
  const photo = new Blob([new Uint8Array(200 * 1024).fill(0xd8)], { type: 'image/jpeg' });
  for (let i = 0; i < 500; i++) {
    const r = report({ id: 'p' + i, plate: plate(i), photoKept: true });
    assert.equal(await s.putPhoto(r.id, photo), true);
    assert.equal(await s.save(r), true);
  }
  assert.equal(full, 0);
  assert.equal(s.all().length, 500, 'no 400-report cap any more');
  const back = await s.getPhoto('p499');
  assert.equal(back.size, 200 * 1024);
});

test('photos: remove() deletes the report, its photo and its re-check photos, and nothing else', async () => {
  const s = make(); await s.init();
  const b = new Blob(['x'], { type: 'image/jpeg' });
  for (const id of ['a1', 'a10']) { await s.save(report({ id })); await s.putPhoto(id, b); await s.putPhoto(`${id}#k1`, b); }
  await s.remove('a1');
  assert.equal(s.get('a1'), null);
  assert.equal(await s.getPhoto('a1'), null); assert.equal(await s.getPhoto('a1#k1'), null);
  assert.ok(await s.getPhoto('a10')); assert.ok(await s.getPhoto('a10#k1'));
});

test('photos: a photo with no report (an abandoned draft) is dropped at a start-up a day after one first found it', async () => {
  const ls = new MemLS(), s = make({ localStorage: ls }); await s.init();
  const b = new Blob(['x']), t0 = Date.UTC(2026, 11, 15, 12);
  await s.save(report({ id: 'kept' })); await s.putPhoto('kept', b); await s.putPhoto('draft1', b); await s.putPhoto('draft1#k1', b);
  assert.equal(await s.dropOrphanPhotos(t0), 0, 'the first start-up that finds them only notes them');
  assert.equal(await s.dropOrphanPhotos(t0 + S.GRACE - 1), 0);
  assert.equal(await s.dropOrphanPhotos(t0 + S.GRACE), 2);
  assert.ok(await s.getPhoto('kept')); assert.equal(await s.getPhoto('draft1'), null); assert.equal(await s.getPhoto('draft1#k1'), null);
  assert.equal(ls.getItem(S.ORPHANS), null, 'nothing left to watch');
});

test('photos: the photo of an unsent report that waits on the check screen outlives any clean-up, and goes once the report is discarded', async () => {
  const ls = new MemLS(), s = make({ localStorage: ls }); await s.init();
  await s.putPhoto('w1', new Blob(['x'])); const t0 = Date.UTC(2026, 11, 15, 12);
  for (const days of [0, 1, 5]) assert.equal(await s.dropOrphanPhotos(t0 + days * S.GRACE, 'w1'), 0);
  assert.ok(await s.getPhoto('w1')); await s.dropOrphanPhotos(t0 + 6 * S.GRACE); assert.equal(await s.dropOrphanPhotos(t0 + 7 * S.GRACE), 1);
});

test('photos: a draft open in another tab keeps its photo through this tab\'s start-up, and its report is then saved with it', async () => {
  const idb = new IDBFactory(), ls = new MemLS(), b = new Blob(['photo']);
  const tab1 = make({ indexedDB: idb, localStorage: ls }); await tab1.init();
  await tab1.putPhoto('d1', b); // the check screen: the photo is kept first, the report on Send
  const tab2 = make({ indexedDB: idb, localStorage: ls }); await tab2.init();
  assert.equal(await tab2.dropOrphanPhotos(), 0);
  await tab1.save(report({ id: 'd1', photoKept: true }));
  assert.ok(await tab2.getPhoto('d1'), 'the draft\'s photo was deleted by the other tab');
  // a later start-up, more than a day on, finds it owned and forgets it
  assert.equal(await tab2.dropOrphanPhotos(Date.now() + 2 * S.GRACE), 0); assert.equal(ls.getItem(S.ORPHANS), null);
});

test('photos: the clean-up reads the reports from the database, not from a tab\'s outdated copy', async () => {
  const idb = new IDBFactory(), ls = new MemLS(), b = new Blob(['photo']);
  const tab2 = make({ indexedDB: idb, localStorage: ls }); await tab2.init(); // its copy: no reports
  const tab1 = make({ indexedDB: idb, localStorage: ls }); await tab1.init();
  await tab1.putPhoto('r1', b); await tab1.save(report({ id: 'r1', photoKept: true }));
  await tab2.dropOrphanPhotos(Date.now()); await tab2.dropOrphanPhotos(Date.now() + 2 * S.GRACE);
  assert.ok(await tab2.getPhoto('r1'));
});

test('photos: ids that contain "#" and second looks named in rechecks are never taken for orphans; remove() takes only "#k" photos', async () => {
  const ls = new MemLS(), s = make({ localStorage: ls }); await s.init();
  const b = new Blob(['x']);
  for (const id of ['a', 'a#b', 'x#k2']) { await s.save(report({ id })); await s.putPhoto(id, b); }
  await s.putPhoto('a#b#k1', b); await s.putPhoto('x#k2#k1', b);
  await s.save(report({ id: 'odd', rechecks: [{ at: '2026-12-01T00:00:00Z', photo: 'odd-look' }] })); await s.putPhoto('odd-look', b);
  const t = Date.now(); await s.dropOrphanPhotos(t); assert.equal(await s.dropOrphanPhotos(t + 2 * S.GRACE), 0);
  for (const k of ['a', 'a#b', 'x#k2', 'a#b#k1', 'x#k2#k1', 'odd-look']) assert.ok(await s.getPhoto(k), `${k} was dropped`);
  await s.remove('a');
  assert.equal(await s.getPhoto('a'), null);
  assert.ok(await s.getPhoto('a#b'), 'removing report "a" deleted the photo of report "a#b"');
});

test('store: persist() is asked once, on the first save; all() hands out copies', async () => {
  const st = fakeStorage(); const s = make({ storage: st }); await s.init();
  assert.equal(st.persistCalls, 0);
  await s.save(report({ id: 'x1' })); await s.save(report({ id: 'x2' }));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(st.persistCalls, 1);
  const r = s.all()[0]; r.plate = 'TST9999';
  assert.notEqual(s.get(r.id).plate, 'TST9999', 'editing a copy does not change the saved report');
  const e = await s.estimate(); assert.equal(e.reports, 2); assert.equal(e.backend, 'indexeddb');
});

test('store: without IndexedDB it falls back to the old localStorage key', async () => {
  const ls = new MemLS(); ls.setItem(S.OLD_KEY, JSON.stringify([report({ id: 'l1', status: 'texted' })]));
  const s = make({ indexedDB: null, localStorage: ls }); await s.init();
  assert.equal(s.backend, 'localstorage'); assert.equal(s.all()[0].status, 'opened');
  await s.save(report({ id: 'l2' }));
  assert.equal(JSON.parse(ls.getItem(S.OLD_KEY)).length, 2);
});

test('full phone: a report the phone refuses stays listed, the rider is told, and it is written once a delete makes room', async () => {
  let full = false, told = 0; const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) { if (full) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return put.apply(this, a); };
  try {
    const idb = new IDBFactory(), s = make({ indexedDB: idb, onFull: () => told++ }); await s.init();
    await s.save(report({ id: 'old1' }));
    full = true;
    assert.equal(await s.save(report({ id: 'new1', notes: 'first' })), false);
    assert.equal(await s.save({ ...s.get('new1'), notes: 'edited' }), false);
    assert.equal(told, 2); assert.equal(s.unsaved, 1); assert.equal(s.get('new1').notes, 'edited');
    full = false; assert.equal(await s.remove('old1'), true);
    assert.equal(s.unsaved, 0);
    const again = make({ indexedDB: idb }); await again.init();
    assert.equal(again.get('new1')?.notes, 'edited', 'the refused report was lost at the next start');
    assert.equal(again.get('old1'), null);
  } finally { IDBObjectStore.prototype.put = put; }
});
