// node --test: lib/store.js on fake-indexeddb (an in-memory IndexedDB). Synthetic data only.
// fake-indexeddb has no storage quota, so the 500-photo test proves the code path and the record shape,
// not a phone's real quota (the Playwright flow test runs the same load in Chromium).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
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

test('photos: a photo with no report (an abandoned draft) is dropped on start', async () => {
  const s = make(); await s.init();
  const b = new Blob(['x']);
  await s.save(report({ id: 'kept' })); await s.putPhoto('kept', b); await s.putPhoto('draft1', b); await s.putPhoto('draft1#k1', b);
  assert.equal(await s.dropOrphanPhotos(), 2);
  assert.ok(await s.getPhoto('kept')); assert.equal(await s.getPhoto('draft1'), null);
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
