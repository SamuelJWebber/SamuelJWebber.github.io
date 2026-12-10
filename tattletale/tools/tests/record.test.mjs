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
  const order = ['TATTLETALE NYC', 'Possible match: NYPD closed', 'PLACE', 'Broadway, Manhattan', 'COMPLAINT', '311 logged it', 'unique key 61234567', 'CLOSING', 'NYPD closed it', '"The New York City Police', 'PHOTOS', 'First photo', 'Same plate read in both photos', 'STRENGTH: STRONG', 'Shows:', 'Rests on:', 'Does not show:', 'A closing time is when NYPD', 'Not checked by anyone else'];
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
  const r = report(); F.riderClosed(r, '2026-11-20T10:41', '', 'Gone when police came'); r.rechecks = [look()];
  const d = F.recordFacts(r, F.evaluate(r, { now: after(1.2) }), { reads });
  const pd = T.plan(d, { first: { w: 100, h: 100 }, second: { w: 100, h: 100 } }, measure), txt = pd.ops.filter(o => o.t === 'text').map(o => o.text).join(' ');
  assert.ok(txt.indexOf('Draft: the rider says') < txt.indexOf('DRAFT: the closing time was entered by the rider'));
  assert.ok(pd.ops.some(o => o.t === 'rect' && o.fill === '#fde8e6'));
});

test('text for the share sheet: the same facts, the city key to look it up, no plate', () => {
  const t = T.textLines(facts());
  const lines = t.split('\n');
  assert.equal(lines[0], 'Possible match: NYPD closed the complaint as "no violation observed on arrival". 23 minutes later the car was still there.');
  assert.ok(lines.includes('Place: Broadway, Manhattan, between Spring St and Broome St'));
  assert.ok(lines.some(l => /^Look it up: NYC Open Data, 311 Service Requests, unique key 61234567/.test(l)));
  assert.ok(lines.includes('Strength: strong.'));
  assert.ok(lines.some(l => l.startsWith('Does not show: whether or when an officer came')));
  assert.doesNotMatch(t, /TST1234|311-12345678|40\.72/);
  const weak = T.textLines(facts({ clock: null, plate: '' }, { reads: { first: reads.first, second: { plate: '', sure: false } } }));
  assert.match(weak, /Strength: weak \(The plate could not be read in the second photo; The phone's clock was not checked against a server when the photo was taken\)\./);
  assert.equal(T.textLines(null), '');
});

test('file name: the city key and when it was made, never a plate', () => {
  assert.equal(T.fileName(facts(), new Date('2026-12-09T19:02:00Z')), 'tattletale-record-61234567-20261209-1402.jpg');
  assert.equal(T.fileName({ source: '' }, new Date('2026-12-09T19:02:00Z')), 'tattletale-record-draft-20261209-1402.jpg');
});

test('wrap and fit', () => {
  assert.deepEqual(T.wrap('aa bb cc dd', 50, s => s.length * 10), ['aa bb', 'cc dd']);
  assert.deepEqual(T.wrap('averyveryverylongword', 50, s => s.length * 10), ['averyveryverylongword']);
  assert.deepEqual(T.fit(1920, 1080, 492, 640), { w: 492, h: 277 }); assert.deepEqual(T.fit(1080, 1920, 492, 640), { w: 360, h: 640 });
});
