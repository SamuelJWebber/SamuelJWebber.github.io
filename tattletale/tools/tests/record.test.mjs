// lib/record.js: the record's layout (in the brief's order), its text for the share sheet and its file name.
// Text is measured by a stand-in (half the font size per character), so the plan is checked without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { report, row, look, after } from './fixtures/follow.mjs';
const require = createRequire(import.meta.url);
const F = require('../../lib/followup.js');
const T = require('../../lib/record.js');
const measure = (s, f) => String(s).length * (+String(f).match(/(\d+)px/)[1]) * 0.5;
const reads = { first: { plate: 'TST1234', sure: true }, second: { plate: 'TST1234', sure: true } };
function facts(over = {}, extra = {}) {
  const r = report(); F.applyCheck(r, [row()], after(26)); r.rechecks = [look(over)];
  const ev = F.evaluate(r, { now: after(27) });
  return F.recordFacts(r, ev, { reads, ...extra });
}

test('the plan: 1080 px wide, in the brief\'s order, photos side by side with their times', () => {
  const f = facts(), p = T.plan(f, { first: { w: 1920, h: 1080 }, second: { w: 1920, h: 1080 } }, measure);
  assert.equal(p.width, 1080); assert.ok(p.height > 1200 && p.height < 4000, `${p.height}`);
  const texts = p.ops.filter(o => o.t === 'text').map(o => o.text), all = texts.join(' ');
  const at = s => { const i = all.indexOf(s); assert.ok(i >= 0, s); return i; };
  const order = ['TATTLETALE NYC', 'Possible match: NYPD closed', 'PLACE', 'Broadway, Manhattan', 'COMPLAINT', '311 logged it', 'unique key 61234567', 'CLOSING', 'NYPD closed it', '"The New York City Police', 'PHOTOS', 'First photo', 'Same plate read in both photos', 'STRENGTH: FAIR', 'Shows:', 'Rests on:', 'Does not show:', 'A closing time is when NYPD', 'Made on the rider\'s phone'];
  for (let i = 1; i < order.length; i++) assert.ok(at(order[i - 1]) < at(order[i]), `${order[i - 1]} before ${order[i]}`);
  const imgs = p.ops.filter(o => o.t === 'img');
  assert.equal(imgs.length, 2); assert.equal(imgs[0].y, imgs[1].y, 'side by side'); assert.ok(imgs[1].x > imgs[0].x + imgs[0].w);
  assert.deepEqual(p.photos.second, { x: imgs[1].x, y: imgs[1].y, w: imgs[1].w, h: imgs[1].h });
  assert.equal(Math.round(imgs[0].w / imgs[0].h * 100), Math.round(1920 / 1080 * 100), 'aspect kept');
  for (const o of p.ops.filter(o => o.t === 'text')) assert.ok(o.x >= 0 && measure(o.text, o.font) <= 1080 - o.x + 1, o.text);
  assert.doesNotMatch(all, /TST1234|311-12345678|40\.722|-73\.998/);
});

test('the plan: a photo left out (not covered) is said in its place; a draft gets its band first', () => {
  const f = facts({}, { covers: { first: false, second: true } });
  const p = T.plan(f, { first: null, second: { w: 1080, h: 1920 } }, measure, { missing: { first: 'Left out: plates and faces could not be covered.' } });
  assert.equal(p.ops.filter(o => o.t === 'img').length, 1); assert.equal(p.photos.first, undefined);
  const all = p.ops.filter(o => o.t === 'text').map(o => o.text).join(' ');
  assert.match(all, /Left out: plates and faces could not be covered\./); assert.match(all, /A photo is left out/);
  const r = report(); F.riderClosed(r, '2026-11-20T10:41', '', 'Police saw no criminal violation'); r.rechecks = [look()];
  const d = F.recordFacts(r, F.evaluate(r, { now: after(1.2) }), { reads });
  const pd = T.plan(d, { first: { w: 100, h: 100 }, second: { w: 100, h: 100 } }, measure), txt = pd.ops.filter(o => o.t === 'text').map(o => o.text).join(' ');
  assert.ok(txt.indexOf('Draft: the rider says') < txt.indexOf('DRAFT: the closing time was entered by the rider'));
  assert.ok(pd.ops.some(o => o.t === 'rect' && o.fill === '#fde8e6'));
});

test('text for the share sheet: the same facts, the city key to look it up, no plate', () => {
  const t = T.textLines(facts());
  const lines = t.split('\n');
  assert.equal(lines[0], 'Possible match: NYPD closed the complaint as "observed no criminal violation upon their arrival". The closing does not say the car had gone; a photo 23 minutes later shows the car still parked at the spot.');
  assert.match(t, /^NYPD's words: "The New York City Police Department responded to the complaint and observed no criminal violation upon their arrival\./m, 'the whole text, word for word');
  assert.doesNotMatch(t, /at odds|gone when police came|moved along/i);
  assert.ok(lines.includes('Place: Broadway, Manhattan, between Spring St and Broome St'));
  assert.ok(lines.some(l => /^Look it up: NYC Open Data, 311 Service Requests, unique key 61234567/.test(l)));
  assert.ok(lines.some(l => l.startsWith('Strength: fair (The only illegal-parking complaint') && /tap "This one is mine"\)\.$/.test(l)), 'a possible match: fair, and what would settle it');
  assert.ok(lines.some(l => l.startsWith('Does not show: whether or when an officer came')));
  assert.doesNotMatch(t, /TST1234|311-12345678|40\.72/);
  const weak = T.textLines(facts({ clock: null, plate: '' }, { reads: { first: reads.first, second: { plate: '', sure: false } } }));
  assert.match(weak, /Strength: weak \(The only illegal-parking complaint .+ tap "This one is mine"; The plate could not be read in the second photo; The phone's clock was not checked against a server when the photo was taken\)\./);
  assert.equal(T.textLines(null), '');
});

test('file name: the city key and when it was made, never a plate', () => {
  assert.equal(T.fileName(facts(), new Date('2026-12-09T19:02:00Z')), 'tattletale-record-61234567-20261209-1402.jpg');
  assert.equal(T.fileName({ source: '' }, new Date('2026-12-09T19:02:00Z')), 'tattletale-record-draft-20261209-1402.jpg');
});

test('a draft record says so in the top band, in its own colour', () => {
  const r = report(); F.riderClosed(r, '2026-11-20T10:41', '', 'Police saw no criminal violation'); r.rechecks = [look()];
  const d = F.recordFacts(r, F.evaluate(r, { now: after(1.2) }), { reads });
  const pd = T.plan(d, { first: null, second: null }, measure), pf = T.plan(facts(), { first: null, second: null }, measure);
  assert.equal(pd.ops[1].text, 'TATTLETALE NYC  ·  DRAFT RECORD'); assert.equal(pd.ops[0].fill, '#b42318');
  assert.equal(pf.ops[1].text, 'TATTLETALE NYC  ·  RECORD'); assert.equal(pf.ops[0].fill, '#0c6b3e');
});

test('text only (the detectors could not load): both photos are said in their place, no image op at all', () => {
  const f = facts({}, { covers: { first: false, second: false } }), why = 'Left out: plates and faces could not be covered on this phone.';
  const p = T.plan(f, { first: null, second: null }, measure, { missing: { first: why, second: why } });
  assert.equal(p.ops.filter(o => o.t === 'img').length, 0); assert.deepEqual(p.photos, {});
  const all = p.ops.filter(o => o.t === 'text').map(o => o.text).join(' ');
  assert.equal(all.split('Left out: plates and faces could not be').length - 1, 2);
  assert.match(all, /A photo is left out: plates and faces could not be covered on this phone\./);
  assert.match(f.footer, /Not checked by anyone else\. It holds no photo\.$/); assert.match(facts().footer, /covered by the app; the person who made it has not checked the covers/);
  assert.match(facts({}, { checked: true }).footer, /covered by the app and checked by the person who made it/);
});

test('the exported file: no EXIF, XMP, IPTC or comment before the image data; anything else is refused', async () => {
  const { exifJpeg } = await import('./jpeg.mjs');
  const plain = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xFF, 0xDB, 0, 4, 0, 0, 0xFF, 0xDA, 0, 2, 0xFF, 0xD9]);
  assert.equal(T.exifFree(plain), true, 'JFIF header and tables only, as a canvas export writes');
  assert.equal(T.exifFree(exifJpeg({ when: '2026-11-20T10:41:00', lat: 40.7, lon: -74 }, plain)), false, 'EXIF with GPS');
  const com = Buffer.concat([plain.subarray(0, 2), Buffer.from([0xFF, 0xFE, 0, 5, 0x68, 0x69, 0x21]), plain.subarray(2)]);
  assert.equal(T.exifFree(com), false, 'a comment segment');
  const iptc = Buffer.concat([plain.subarray(0, 2), Buffer.from([0xFF, 0xED, 0, 4, 0, 0]), plain.subarray(2)]);
  assert.equal(T.exifFree(iptc), false, 'IPTC');
  assert.equal(T.exifFree(Buffer.from('not a jpeg')), false); assert.equal(T.exifFree(new Uint8Array(0)), false);
});

test('SHA-256 of the picture, as hex (the pooled row\'s commitment)', async () => {
  assert.equal(await T.sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(await T.sha256Hex(new Blob(['abc'])), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('share or save: the phone\'s share sheet with the file and its text, else a download; closing the sheet saves nothing', async () => {
  const blob = new Blob(['x'], { type: 'image/jpeg' }), got = [];
  const download = (b, n) => got.push(['download', n]);
  const nav = ok => ({ canShare: () => ok, share: async o => { got.push(['share', o.files[0].name, o.text]); } });
  assert.equal(await T.shareOrSave(blob, 'a.jpg', 'lines', { navigator: nav(true), File, download }), 'shared');
  assert.equal(await T.shareOrSave(blob, 'b.jpg', 'lines', { navigator: nav(false), File, download }), 'downloaded');
  assert.equal(await T.shareOrSave(blob, 'c.jpg', 'lines', { navigator: {}, File, download }), 'downloaded');
  const cancel = { canShare: () => true, share: async () => { const e = new Error('no'); e.name = 'AbortError'; throw e; } };
  assert.equal(await T.shareOrSave(blob, 'd.jpg', 'lines', { navigator: cancel, File, download }), 'cancelled');
  const broken = { canShare: () => true, share: async () => { throw new Error('not allowed'); } };
  assert.equal(await T.shareOrSave(blob, 'e.jpg', 'lines', { navigator: broken, File, download }), 'downloaded');
  assert.deepEqual(got, [['share', 'a.jpg', 'lines'], ['download', 'b.jpg'], ['download', 'c.jpg'], ['download', 'e.jpg']]);
});

test('wrap and fit', () => {
  assert.deepEqual(T.wrap('aa bb cc dd', 50, s => s.length * 10), ['aa bb', 'cc dd']);
  assert.deepEqual(T.wrap('averyveryverylongword', 50, s => s.length * 10), ['averyveryverylongword']);
  assert.deepEqual(T.fit(1920, 1080, 492, 640), { w: 492, h: 277 }); assert.deepEqual(T.fit(1080, 1920, 492, 640), { w: 360, h: 640 });
});
