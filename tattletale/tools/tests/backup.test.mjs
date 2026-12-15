// node --test: lib/backup.js (a copy of every report and photo as one .zip, and the way back in) on fake-indexeddb.
// Synthetic data only: invented TST plates, byte patterns standing in for photos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { report } from './fixtures.mjs';

const require = createRequire(import.meta.url);
const S = require('../../lib/store.js');
const R = require('../../lib/report.js');
const B = require('../../lib/backup.js');

const make = async () => { const s = S.create({ indexedDB: new IDBFactory(), IDBKeyRange, migrate: R.migrateReport }); await s.init(); return s; };
const photo = (n, fill) => new Blob([new Uint8Array(n).fill(fill)], { type: 'image/jpeg' });
const bytes = async b => new Uint8Array(await b.arrayBuffer());
const THUMB = 'data:image/jpeg;base64,AAAA';
async function seeded() {
  const s = await make();
  await s.save(report({ id: 'a1', plate: 'TST1111', photoKept: true, thumb: THUMB, status: 'texted', ref: '311-61234567', rechecks: [{ at: '2026-11-20T16:00:00.000Z', plate: 'TST1111', thumb: THUMB, photo: 'a1#k1' }] }));
  await s.save(report({ id: 'b2', plate: 'TST2222', photoKept: true, observedAt: '2026-11-21T09:30:00' }));
  await s.save(report({ id: 'c3', plate: '', photoKept: false, status: 'logged' }));
  await s.putPhoto('a1', photo(5000, 1)); await s.putPhoto('a1#k1', photo(3000, 2)); await s.putPhoto('b2', photo(4000, 3));
  await s.putPhoto('gone9', photo(10, 9)); // a photo with no report is not part of a copy
  return s;
}

test('zip: CRC-32 matches the standard check value', () => {
  assert.equal(B.crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
  assert.equal(B.crc32(new Uint8Array(0)), 0);
});

test('zip: what is written reads back byte for byte, with names in UTF-8', async () => {
  const z = await B.zipStore([{ name: 'a.txt', data: 'héllo' }, { name: 'photos/x.jpg', data: photo(70000, 7) }, { name: 'empty', data: new Uint8Array(0) }]);
  const e = await B.readZip(z);
  assert.deepEqual(e.map(x => [x.name, x.size]), [['a.txt', 6], ['photos/x.jpg', 70000], ['empty', 0]]);
  assert.equal(await (await e[0].blob()).text(), 'héllo');
  assert.deepEqual(await bytes(await e[1].blob()), new Uint8Array(70000).fill(7));
  assert.equal(e[1].crc, B.crc32(new Uint8Array(70000).fill(7)));
});

test('copy: every report and its photos go in; settings, keys and stray photos do not', async () => {
  const s = await seeded();
  const x = await B.buildExport(s, { toCSV: R.toCSV, from: 'https://old.example', now: new Date('2026-12-07T12:00:00Z') });
  assert.deepEqual([x.name, x.reports, x.photos, x.missing], ['tattletale-copy-2026-12-07.zip', 3, 3, 0]);
  const names = (await B.readZip(x.blob)).map(e => e.name);
  assert.deepEqual(names, ['tattletale-export.json', 'reports.csv', 'README.txt', 'photos/TST1111-202611201000-a1.jpg', 'photos/TST1111-202611201000-a1-recheck1.jpg', 'photos/TST2222-202611210930-b2.jpg']);
  const text = await x.blob.text();
  assert.ok(!/aiKey|localToken|curb\.settings/.test(text), 'no settings or keys');
  const m = JSON.parse(await (await (await B.readZip(x.blob))[0].blob()).text());
  assert.deepEqual([m.format, m.version, m.from, m.reports.length], ['tattletale-export', 1, 'https://old.example', 3]);
  assert.deepEqual(Object.keys(m.photos), ['a1', 'a1#k1', 'b2']);
});

test('move: a copy brought into an empty store gives the same reports and the same photo bytes', async () => {
  const from = await seeded(), x = await B.buildExport(from, { toCSV: R.toCSV });
  const to = await make();
  const o = await B.importZip(to, x.blob);
  assert.deepEqual(o, { added: 3, updated: 0, kept: 0, photos: 3, lostPhotos: 0, skipped: 0, notSaved: 0 });
  assert.deepEqual(to.all().map(r => r.id).sort(), ['a1', 'b2', 'c3']);
  for (const id of ['a1', 'b2', 'c3']) assert.deepEqual(to.get(id), from.get(id), `report ${id} is unchanged, updatedAt included`);
  for (const k of ['a1', 'a1#k1', 'b2']) assert.deepEqual(await bytes(await to.getPhoto(k)), await bytes(await from.getPhoto(k)), `photo ${k}`);
  assert.equal((await to.getPhoto('a1')).type, 'image/jpeg');
  assert.equal(await to.getPhoto('gone9'), null);
  // and it survives a restart of the store
  assert.equal(B.summary(o), '3 reports added, 3 photos.');
});

test('twice: bringing the same copy in again adds nothing and deletes nothing', async () => {
  const from = await seeded(), x = await B.buildExport(from), to = await make();
  await B.importZip(to, x.blob);
  await to.save(report({ id: 'local1', plate: 'TST9999' }));
  const again = await B.importZip(to, x.blob);
  assert.deepEqual(again, { added: 0, updated: 0, kept: 3, photos: 0, lostPhotos: 0, skipped: 0, notSaved: 0 });
  assert.equal(to.all().length, 4, 'the report made here is still here');
  assert.equal(B.summary(again), '3 already here.');
});

test('merge: the copy of a report that was saved last wins, either way', async () => {
  const from = await seeded(), old = await B.buildExport(from);
  const to = await make(); await B.importZip(to, old.blob);
  // edited here after the copy was made: the copy must not undo it
  const mine = to.get('b2'); mine.ref = '311-69999999'; await new Promise(r => setTimeout(r, 5)); await to.save(mine);
  assert.equal((await B.importZip(to, old.blob)).kept, 3);
  assert.equal(to.get('b2').ref, '311-69999999');
  // edited on the other phone after that: its newer copy does come in
  const theirs = from.get('b2'); theirs.outcome = 'Ticketed'; await new Promise(r => setTimeout(r, 5)); await from.save(theirs);
  const o = await B.importZip(to, (await B.buildExport(from)).blob);
  assert.deepEqual([o.updated, o.kept], [1, 2]);
  assert.equal(to.get('b2').outcome, 'Ticketed');
  assert.equal(B.mergeDecision(null, {}), 'add');
  assert.equal(B.mergeDecision({ updatedAt: '' }, { updatedAt: '' }), 'keep');
});

test('honest: a report whose photo is missing from the copy no longer says a photo is kept', async () => {
  const from = await seeded();
  const m = { format: 'tattletale-export', version: 1, reports: from.all(), photos: { a1: 'photos/not-there.jpg', 'a1#k1': 'photos/k.jpg' } };
  const z = await B.zipStore([{ name: 'tattletale-export.json', data: JSON.stringify(m) }, { name: 'photos/k.jpg', data: photo(9, 4) }]);
  const to = await make(), o = await B.importZip(to, z);
  assert.deepEqual([o.added, o.photos, o.lostPhotos], [3, 1, 1]);
  assert.equal(to.get('a1').photoKept, false, 'the main photo did not arrive');
  assert.equal(to.get('a1').rechecks[0].photo, 'a1#k1', 'the re-check photo did');
  assert.equal(to.get('b2').photoKept, false, 'b2 had no photo in this copy at all');
  assert.match(R.smsBody(to.get('a1')), /Photo not kept\.$/);
});

test('hostile file: markup in a thumbnail, odd ids and stray keys are dropped', async () => {
  const evil = { ...report({ id: 'e1' }), thumb: '"><img src=x onerror=alert(1)>', _reading: true, rechecks: [{ at: 'x', thumb: 'javascript:alert(1)', photo: 5 }, null] };
  const m = { format: 'tattletale-export', version: 1, reports: [evil, { id: '../../x' }, { id: 'ok2', plate: 'TST0002', thumb: THUMB }, 'nope', null], photos: { '../../x': 'tattletale-export.json', e1: 'tattletale-export.json' } };
  const to = await make(), o = await B.importZip(to, await B.zipStore([{ name: 'tattletale-export.json', data: JSON.stringify(m) }]));
  assert.deepEqual([o.added, o.skipped], [2, 3]);
  const e = to.get('e1');
  assert.equal(e.thumb, ''); assert.equal('_reading' in e, false);
  assert.deepEqual(e.rechecks, [{ at: 'x', thumb: '', photo: '' }]);
  assert.equal(to.get('ok2').thumb, THUMB);
});

test('refused: not a zip, someone else\'s zip, a newer format, and a re-compressed copy; nothing is written', async () => {
  const to = await make();
  await assert.rejects(B.importZip(to, new Blob(['hello'])), /not a TattleTale copy/);
  await assert.rejects(B.importZip(to, await B.zipStore([{ name: 'notes.txt', data: 'x' }])), /no tattletale-export\.json/);
  await assert.rejects(B.importZip(to, await B.zipStore([{ name: 'tattletale-export.json', data: '{"format":"other","reports":[]}' }])), /not a TattleTale copy/);
  await assert.rejects(B.importZip(to, await B.zipStore([{ name: 'tattletale-export.json', data: '{"format":"tattletale-export","version":2,"reports":[]}' }])), /newer TattleTale/);
  await assert.rejects(B.importZip(to, await B.zipStore([{ name: 'tattletale-export.json', data: '{broken' }])), /damaged/);
  // a zip whose manifest entry is marked as deflated (method 8), as a re-zip would leave it
  const z = new Uint8Array(await (await B.zipStore([{ name: 'tattletale-export.json', data: '{}' }])).arrayBuffer());
  const cd = z.length - 22 - 46 - 'tattletale-export.json'.length; z[cd + 10] = 8;
  await assert.rejects(B.importZip(to, new Blob([z])), /re-zipped/);
  assert.equal(to.all().length, 0);
});

test('full phone: a report or photo the store refuses is counted and said, not called added', async () => {
  const from = await seeded(), x = await B.buildExport(from), real = await make();
  const full = { get: id => real.get(id), getPhoto: k => real.getPhoto(k), putPhoto: async () => false, put: async () => false };
  const o = await B.importZip(full, x.blob);
  assert.deepEqual([o.added, o.notSaved, o.photos, o.lostPhotos], [0, 3, 0, 3]);
  assert.equal(B.summary(o), "The copy held no reports. 3 reports could not be saved (is the phone's storage full?); 3 photos could not be brought in.");
  assert.equal(real.all().length, 0);
});

test('store.put keeps the report\'s own updatedAt; photoKeys lists what is stored', async () => {
  const s = await make();
  await s.put({ ...report({ id: 'p1' }), updatedAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(s.get('p1').updatedAt, '2026-01-01T00:00:00.000Z');
  await s.putPhoto('p1', photo(3, 1)); await s.putPhoto('p1#k1', photo(3, 1));
  assert.deepEqual((await s.photoKeys()).sort(), ['p1', 'p1#k1']);
});

// ---------- today's fields, and damaged copies (2026-12-15) ----------
const hex = n => n.toString(16).padStart(2, '0');
const sha = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(hex).join('');
async function today() {
  const s = await make();
  const look = (h, extra) => ({ at: `2026-12-0${h}T16:00:00.000Z`, phoneAt: `2026-12-0${h}T16:00:06.000Z`, exifAt: `2026-12-0${h}T16:00:00.000Z`, timeSource: 'exif', lat: 40.7227, lon: -73.9982, acc: 6, locSource: 'exif', plate: 'TST1111', plateSure: true, seen: 'there', clock: { ok: true, skewS: 2 }, thumb: THUMB, ...extra });
  await s.save(report({ id: 'f1', plate: 'TST1111', photoKept: true, thumb: THUMB, status: 'texted', ref: '311-61234567',
    city: { key: '61239001', match: 'rider', created: '2026-12-01T08:15:00', closed: '2026-12-01T08:21:00', result: 'Gone when police came' },
    follow: { v: 1, cands: [{ key: '61239001', created: '2026-12-01T08:15:00' }, { key: '61239002', created: '2026-12-01T09:15:00' }], pick: '61239001', note: { text: 'NYPD says gone', at: '2026-12-01T08:30:00.000Z' }, grade: 'closed-still-there',
      record: { madeAt: '2026-12-02T10:00:00.000Z', look: '2026-12-02T16:00:00.000Z', withRef: true, covers: { first: [[1, 2, 30, 40]], second: [] }, hashes: { record: 'a'.repeat(64), first: 'b'.repeat(64), second: 'c'.repeat(64) } } },
    rechecks: [look(2, { photo: 'f1#k1' }), look(3, { photo: 'f1#k2', seen: 'gone' }), look(4, { photo: '', seen: 'unsure', thumb: '' })] }));
  await s.putPhoto('f1', photo(6000, 1)); await s.putPhoto('f1#k1', photo(3000, 2)); await s.putPhoto('f1#k2', photo(3500, 4));
  return s;
}

test('today\'s fields: a copy carries follow (candidates, pick, note, record with covers and hashes), every second look and its photo, and brings them back the same', async () => {
  const from = await today(), x = await B.buildExport(from, { toCSV: R.toCSV });
  assert.equal(x.photos, 3);
  const to = await make(), o = await B.importZip(to, x.blob);
  assert.deepEqual([o.added, o.photos, o.lostPhotos, o.notSaved], [1, 3, 0, 0]);
  assert.deepEqual(to.get('f1'), from.get('f1'));
  for (const k of ['f1', 'f1#k1', 'f1#k2']) assert.equal(await sha(await to.getPhoto(k)), await sha(await from.getPhoto(k)), k);
});

test('damaged copy: one changed byte in a photo, or in the report list, or a file cut short, brings in nothing', async () => {
  const x = await B.buildExport(await today()), z = new Uint8Array(await x.blob.arrayBuffer());
  const at = (pat, from = 0) => { for (let i = from; i < z.length - pat.length; i++) if (pat.every((v, j) => z[i + j] === v)) return i; return -1; };
  const flipped = (i, v) => { const c = z.slice(); c[i] = v; return new Blob([c]); };
  const inPhoto = at(new Array(64).fill(2)); assert.ok(inPhoto > 0);
  const inPlate = at([...new TextEncoder().encode('TST1111')]) + 6; assert.ok(inPlate > 6);
  for (const [what, blob, msg] of [['a photo byte', flipped(inPhoto + 10, 3), /1 photo in it was changed/], ['a plate digit in the list', flipped(inPlate, '2'.charCodeAt(0)), /report list was changed/],
    ['the end cut off', new Blob([z.slice(0, z.length - 30)]), /not a TattleTale copy/], ['cut in half', new Blob([z.slice(0, z.length >> 1)]), /not a TattleTale copy/]]) {
    const to = await make();
    await assert.rejects(B.importZip(to, blob), msg, what);
    assert.equal(to.all().length, 0, what); assert.deepEqual(await to.photoKeys(), [], what);
  }
});
