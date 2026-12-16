// node --test: lib/sms311.js, reading the 311 number out of 311's reply and filing it on the right report.
// Synthetic data only: invented texts (sms311-cases.json), invented TST plates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { report } from './fixtures.mjs';

const req = createRequire(import.meta.url);
const S = req('../../lib/sms311.js');
const R = req('../../lib/report.js');
const CASES = JSON.parse(readFileSync(new URL('./sms311-cases.json', import.meta.url), 'utf8'));
const helpers = { srDigits: R.srDigits, confirmSent: R.confirmSent };
const T0 = Date.parse('2026-11-20T15:00:05Z'); // fixtures' sentAt

test('every shared case: the numbers read, and whether the text says closed', () => {
  for (const c of CASES.cases) {
    assert.deepEqual(S.useful({ from: c.from, text: c.text }), c.numbers, c.text);
    assert.equal(S.saysClosed(c.text), c.closed, c.text);
  }
  for (const s of CASES.senders) assert.equal(S.from311(s.from), s.is311, s.from);
});

test('a number read from a text is the same number srDigits reads from a paste', () => {
  for (const c of CASES.cases) for (const d of c.numbers) assert.equal(R.srDigits(S.display(d)), d);
});

test('the link: what the helper writes comes back unchanged, and junk is refused', () => {
  const p = { v: 1, m: [{ at: T0 + 60e3, from: '311692', text: 'Your Service Request number is 311-12345678 & thanks #1' }] };
  const back = S.decode(S.encode(p));
  assert.equal(back.test, false);
  assert.deepEqual(back.msgs, p.m);
  assert.equal(S.decode('#sms=%7Bnot json'), null);
  assert.equal(S.decode('#report'), null);
  assert.equal(S.decode(S.encode({ v: 1, test: true })).test, true);
  // a helper build that used java.net.URLEncoder writes spaces as %20, which decodes the same
  assert.equal(S.decode('#sms=%7B%22m%22%3A%5B%7B%22at%22%3A1%2C%22text%22%3A%22a%20b%22%7D%5D%7D').msgs[0].text, 'a b');
});

test('the Android helper\'s link (HandoffTest.VECTOR in tattletale-android-test) reads back exactly', () => {
  const VECTOR = '#sms=%7B%22v%22%3A1%2C%22m%22%3A%5B%7B%22at%22%3A1765900000000%2C%22from%22%3A%22311692%22%2C%22text%22%3A%22Your%20Service%20Request%20number%20is%20311-12345678.%20%E2%80%93%20%5C%22ok%5C%22%5Cnthanks%22%7D%5D%7D';
  const p = S.decode(VECTOR);
  assert.deepEqual(p.msgs, [{ at: 1765900000000, from: '311692', text: 'Your Service Request number is 311-12345678. – "ok"\nthanks' }]);
  assert.deepEqual(S.useful(p.msgs[0]), ['12345678']);
  assert.equal(S.decode('#sms=%7B%22v%22%3A1%2C%22test%22%3Atrue%7D').test, true);
});

test('one report waiting: the number goes on it, and it counts as sent', () => {
  const r = report({ status: 'opened' }), other = report({ channel: 'web', status: 'opened' });
  const out = S.apply([r, other], [{ at: T0 + 3 * 60e3, from: '311692', text: 'Your Service Request number is 311-12345678.' }], helpers);
  assert.equal(out.filed.length, 1);
  assert.equal(out.filed[0].how, 'only');
  assert.equal(r.ref, '311-12345678'); assert.equal(r.refFrom, 'text'); assert.equal(r.status, 'texted');
  assert.equal(other.ref, '');
});

test('a reply from before the text went, or a day after, finds nothing waiting', () => {
  const r = report();
  assert.equal(S.apply([r], [{ at: T0 - 10 * 60e3, from: '311692', text: 'SR 311-12345678' }], helpers).unplaced.length, 1);
  assert.equal(S.apply([r], [{ at: T0 + 25 * 3600e3, from: '311692', text: 'SR 311-12345678' }], helpers).unplaced.length, 1);
  assert.equal(r.ref, '');
  // the phone's clock a minute behind the text's time is fine
  assert.equal(S.apply([r], [{ at: T0 - 60e3, from: '311692', text: 'SR 311-12345678' }], helpers).filed.length, 1);
});

test('the same number twice is filed once; a later "closed" text is kept as an update', () => {
  const r = report();
  const msg = { at: T0 + 60e3, from: '311692', text: 'Your Service Request number is 311-12345678.' };
  S.apply([r], [msg], helpers);
  const again = S.apply([r], [msg], helpers);
  assert.equal(again.filed.length, 0); assert.equal(again.changed.length, 0);
  const closed = { at: T0 + 40 * 60e3, from: '311692', text: 'NYC311: Service Request 311-12345678 has been closed.' };
  const up = S.apply([r], [closed], helpers);
  assert.equal(up.updates.length, 1);
  assert.equal(r.smsUpdates[0].at, new Date(closed.at).toISOString());
  assert.equal(S.apply([r], [closed], helpers).updates.length, 0, 'the same update is not kept twice');
});

test('several waiting: the plate in the reply decides, then the address, then the oldest', () => {
  const a = report({ plate: 'TST1111', sentAt: new Date(T0).toISOString(), street: 'BROADWAY', houseNumber: '520' });
  const b = report({ plate: 'TST2222', sentAt: new Date(T0 + 60e3).toISOString(), street: 'GRAND ST', houseNumber: '88' });
  const at = T0 + 5 * 60e3;
  assert.equal(S.pick([a, b], '12345678', { at, text: 'Complaint for plate TST 2222 is 311-12345678' }, R.srDigits).report, b);
  const byStreet = S.pick([a, b], '12345678', { at, text: 'Illegal parking at 88 Grand Street: SR 311-12345678' }, R.srDigits);
  assert.equal(byStreet.report, b); assert.equal(byStreet.how, 'street');
  const oldest = S.pick([a, b], '12345678', { at, text: 'Your Service Request number is 311-12345678' }, R.srDigits);
  assert.equal(oldest.report, a); assert.equal(oldest.how, 'oldest'); assert.deepEqual(oldest.others, [b]);
});

test('two replies in a row go on two texts in the order they were sent', () => {
  const a = report({ sentAt: new Date(T0).toISOString() }), b = report({ sentAt: new Date(T0 + 60e3).toISOString() });
  const out = S.apply([b, a], [
    { at: T0 + 9 * 60e3, from: '311692', text: 'Your Service Request number is 311-22222222.' },
    { at: T0 + 4 * 60e3, from: '311692', text: 'Your Service Request number is 311-11111111.' },
  ], helpers);
  assert.equal(out.filed.length, 2);
  assert.equal(a.ref, '311-11111111'); assert.equal(b.ref, '311-22222222');
});

test('reports that already have a number, idling reports and saved-only reports are never given one', () => {
  const numbered = report({ ref: '311-99999999', status: 'texted' }), idle = report({ kind: 'idling' }), saved = report({ status: 'logged' });
  const out = S.apply([numbered, idle, saved], [{ at: T0 + 60e3, from: '311692', text: 'SR 311-12345678' }], helpers);
  assert.equal(out.unplaced.length, 1);
  assert.equal(numbered.ref, '311-99999999'); assert.equal(idle.ref, ''); assert.equal(saved.ref, '');
});

test('a text from a friend quoting a number changes nothing', () => {
  const r = report();
  const out = S.apply([r], [{ at: T0 + 60e3, from: '+12125550123', text: 'my number was 311-12345678 lol' }], helpers);
  assert.equal(out.ignored.length, 1); assert.equal(r.ref, '');
});

test('a possible (nearest) city match is dropped when the real number arrives; an SR match is kept', () => {
  const r = report({ city: { match: 'nearest', key: '1' }, cityCheckedAt: 'x' });
  S.apply([r], [{ at: T0 + 60e3, from: '311692', text: 'SR 311-12345678' }], helpers);
  assert.equal(r.city, undefined); assert.equal(r.cityCheckedAt, undefined);
});
