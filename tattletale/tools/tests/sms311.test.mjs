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

test('one report waiting and its plate named: the number goes on it, and it counts as sent', () => {
  const r = report({ status: 'opened' }), other = report({ channel: 'web', status: 'opened' });
  const out = S.apply([r, other], [{ at: T0 + 3 * 60e3, from: '311692', text: 'Plate TST1234: your Service Request number is 311-12345678.' }], helpers);
  assert.equal(out.filed.length, 1);
  assert.equal(out.filed[0].how, 'plate');
  assert.equal(r.ref, '311-12345678'); assert.equal(r.refFrom, 'text'); assert.equal(r.status, 'texted');
  assert.equal(other.ref, '');
});

test('a reply from before the text went, or a day after, finds nothing waiting', () => {
  const r = report();
  assert.equal(S.apply([r], [{ at: T0 - 10 * 60e3, from: '311692', text: 'SR 311-12345678' }], helpers).unplaced.length, 1);
  assert.equal(S.apply([r], [{ at: T0 + 25 * 3600e3, from: '311692', text: 'SR 311-12345678' }], helpers).unplaced.length, 1);
  assert.equal(r.ref, '');
  // the phone's clock a minute behind the text's time is fine
  assert.equal(S.apply([r], [{ at: T0 - 60e3, from: '311692', text: 'Plate TST1234: SR 311-12345678' }], helpers).filed.length, 1);
});

test('the same number twice is filed once; a later "closed" text is kept as an update', () => {
  const r = report();
  const msg = { at: T0 + 60e3, from: '311692', text: 'Plate TST1234: your Service Request number is 311-12345678.' };
  S.apply([r], [msg], helpers);
  const again = S.apply([r], [msg], helpers);
  assert.equal(again.filed.length, 0); assert.equal(again.changed.length, 0);
  const closed = { at: T0 + 40 * 60e3, from: '311692', text: 'NYC311: Service Request 311-12345678 has been closed.' };
  const up = S.apply([r], [closed], helpers);
  assert.equal(up.updates.length, 1);
  assert.equal(r.smsUpdates[0].at, new Date(closed.at).toISOString());
  assert.equal(S.apply([r], [closed], helpers).updates.length, 0, 'the same update is not kept twice');
});

test('several waiting: the plate in the reply decides, then the address; with neither, none is picked', () => {
  const a = report({ plate: 'TST1111', sentAt: new Date(T0).toISOString(), street: 'BROADWAY', houseNumber: '520' });
  const b = report({ plate: 'TST2222', sentAt: new Date(T0 + 60e3).toISOString(), street: 'GRAND ST', houseNumber: '88' });
  const at = T0 + 5 * 60e3;
  assert.equal(S.pick([a, b], '12345678', { at, text: 'Complaint for plate TST 2222 is 311-12345678' }, R.srDigits).report, b);
  const byStreet = S.pick([a, b], '12345678', { at, text: 'Illegal parking at 88 Grand Street: SR 311-12345678' }, R.srDigits);
  assert.equal(byStreet.report, b); assert.equal(byStreet.how, 'street');
  const none = S.pick([a, b], '12345678', { at, text: 'Your Service Request number is 311-12345678' }, R.srDigits);
  assert.equal(none.how, 'several'); assert.deepEqual([none.report, ...none.others], [a, b], 'only the order they are shown in');
});

test('several reports waiting and a reply that names no plate and no address: put on none of them, the app asks', () => {
  const a = report({ sentAt: new Date(T0).toISOString() }), b = report({ sentAt: new Date(T0 + 60e3).toISOString() });
  const out = S.apply([b, a], [
    { at: T0 + 9 * 60e3, from: '311692', text: 'Your Service Request number is 311-22222222.' },
    { at: T0 + 4 * 60e3, from: '311692', text: 'Your Service Request number is 311-11111111.' },
  ], helpers);
  assert.equal(out.filed.length, 0); assert.equal(out.changed.length, 0);
  assert.deepEqual(out.ask.map(x => [x.digits, x.why]), [['11111111', 'several'], ['22222222', 'several']]);
  for (const r of [a, b]) { assert.equal(r.ref, ''); assert.equal(r.status, 'opened'); assert.equal(r.confirmedAt, undefined); }
});

test('one report waiting, never confirmed as sent, and a genuine reply that names no plate: put on no report, the app asks', () => {
  for (const text of ['Your Service Request number is 311-12345678.', 'NYC-311: SR 311-12345678, Precinct 5', 'SR 311-12345678 at 88 Grand Street', 'SR 311-12345678 at 520 West Broadway', 'SR 311-12345678 at 1520 Broadway', 'SR 311-12345678 at 17-520 Broadway']) {
    const r = report({ status: 'opened' }), out = S.apply([r], [say(text)], helpers);
    assert.equal(r.ref, '', text); putNowhere(r, out, 'only'); assert.equal(out.ask[0].guess, r);
  }
});

test('an address counts as named by its house number and whole street, or its street and a cross street', () => {
  const at = (houseNumber, street, over = {}) => report({ houseNumber, street, ...over }), hit = (r, t) => S.streetHit(r, t);
  assert.ok(hit(at('37-12', '74 ST'), 'at 37-12 74th Street')); assert.ok(hit(at('5', '5 AVENUE'), '5 5th Ave.')); assert.ok(hit(at('88', 'W GRAND ST'), '88 West Grand Street'));
  assert.ok(!hit(at('12', '74 ST'), 'at 37-12 74th Street')); assert.ok(!hit(at('88', 'GRAND ST'), '88 Grand Avenue')); assert.ok(!hit(at('', ''), 'any text'));
  assert.ok(hit(at('', 'BROADWAY'), 'Broadway and Spring St')); assert.ok(!hit(at('', 'BROADWAY'), 'somewhere on Broadway'));
});

test('a report with no house number: a reply that names only its corner is put on no report, the app asks; its plate still files it', () => {
  const corner = (over = {}) => report({ status: 'opened', houseNumber: '', street: 'BROADWAY', crossFrom: 'SPRING ST', crossTo: 'PRINCE ST', ...over });
  const text = 'Noise at Broadway and Spring St: SR 311-12345678';
  const r = corner(), out = S.apply([r], [say(text)], helpers);
  putNowhere(r, out, 'corner'); assert.equal(out.ask[0].guess, r);
  // several wait: the corner only decides which is shown first
  const a = report({ status: 'opened', street: 'GRAND ST', houseNumber: '88' }), b = corner({ plate: 'TST2222' }), two = S.apply([a, b], [say(text)], helpers);
  putNowhere(b, two, 'corner'); assert.equal(a.ref, ''); assert.equal(two.ask[0].guess, b);
  // two reports of one car, told apart by the corner alone
  const c = report({ status: 'opened', street: 'GRAND ST', houseNumber: '88' }), d = corner();
  putNowhere(d, S.apply([c, d], [say('Plate TST1234, Broadway and Spring St: SR 311-12345678')], helpers), 'corner'); assert.equal(c.ref, '');
  const e = corner(); assert.equal(S.apply([e], [say('Plate TST1234, Broadway and Spring St: SR 311-12345678')], helpers).filed[0].how, 'plate'); assert.equal(e.ref, '311-12345678');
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

test('a number from a text leaves the city\'s row alone: rows are matched by time and place, picked or not', () => {
  for (const match of ['time-place', 'rider', 'nearest', 'sr']) {
    const r = report({ city: { match, key: '1' }, cityCheckedAt: 'x' });
    S.apply([r], [{ at: T0 + 60e3, from: '311692', text: 'Plate TST1234: SR 311-12345678' }], helpers);
    assert.equal(r.ref, '311-12345678'); assert.deepEqual(r.city, { match, key: '1' }); assert.equal(r.cityCheckedAt, 'x');
  }
});

// ---------- when a number may not go on a report by itself: the app asks ----------
const say = (text, from = '311692', at = T0 + 3 * 60e3) => ({ at, from, text });
const putNowhere = (r, out, why) => {
  assert.equal(out.filed.length, 0); assert.equal(out.changed.length, 0);
  assert.equal(r.ref, ''); assert.equal(r.status, 'opened'); assert.equal(r.confirmedAt, undefined);
  assert.ok(out.ask?.length, 'the app asks'); for (const a of out.ask) assert.equal(a.why, why);
};

test('one report waiting, and the reply names another plate: nothing is filed, the app asks', () => {
  for (const text of ['Complaint for plate TST9999: your Service Request number is 311-12345678.', 'Vehicle TST 9999, SR 311-12345678', 'License plate no. TST 9999 is on SR 311-12345678', 'Plate TST12345, SR 311-12345678']) {
    const r = report({ status: 'opened' }), out = S.apply([r], [say(text)], helpers);
    putNowhere(r, out, 'plate'); assert.equal(out.ask[0].guess, r, text);
  }
  // two waiting and neither has the plate: no guess by address or age either
  const a = report({ street: 'GRAND ST', houseNumber: '88' }), b = report();
  putNowhere(a, S.apply([a, b], [say('Plate TST9999 at 88 Grand Street: SR 311-12345678')], helpers), 'plate');
  // a report without a plate cannot be the car the reply names
  const c = report({ plate: '' }); putNowhere(c, S.apply([c], [say('Plate TST9999: SR 311-12345678')], helpers), 'plate');
});

test('a reply that names this plate or this address files itself', () => {
  for (const text of ['Plate TST 1234 (NY): SR 311-12345678', 'plate NY TST1234 at 520 Broadway, SR 311-12345678', 'NYC311: Service Request 311-12345678 was made in ' + 'DEC' + ' 2026 for 520 Broadway, NY 10012. The plate is noted.', 'tst1234 parked in the bike lane, SR 311-12345678', '520 broadway: SR 311-12345678']) {
    const r = report({ status: 'opened' }), out = S.apply([r], [say(text)], helpers);
    assert.equal(out.filed.length, 1, text); assert.equal(r.ref, '311-12345678'); assert.equal(r.status, 'texted');
  }
});

test('a text without a sender, or from another number, files nothing by itself: the app asks', () => {
  for (const from of ['', '+12125550123']) {
    const r = report({ status: 'opened' });
    putNowhere(r, S.apply([r], [say('NYC311: Your Service Request number is 311-12345678.', from)], helpers), 'sender');
  }
  const r = report({ status: 'opened' });
  putNowhere(r, S.apply([r], S.decode(S.encode({ m: [{ at: T0 + 60e3, text: 'confirmation 20261223' }] })).msgs, helpers), 'sender');
});

test('two numbers in one reply, or a duplicate: neither is filed, both are asked about', () => {
  for (const text of ['311-11111111 is a duplicate of 311-22222222.', 'Two requests: 311-11111111 and 311-22222222.']) {
    const a = report({ status: 'opened' }), b = report({ status: 'opened' }), out = S.apply([a, b], [say(text)], helpers);
    putNowhere(a, out, 'numbers'); assert.equal(b.ref, ''); assert.deepEqual(out.ask.map(x => x.digits), ['11111111', '22222222']);
  }
  const r = report({ status: 'opened' });
  putNowhere(r, S.apply([r], [say('Your complaint is a duplicate of 311-22222222.')], helpers), 'numbers');
  // the first number is on a report already: the second does not go on the next one that waits
  const had = report({ ref: '311-11111111', status: 'texted' }), waits = report({ status: 'opened' });
  putNowhere(waits, S.apply([had, waits], [say('311-11111111 is a duplicate of 311-22222222.')], helpers), 'numbers');
  assert.equal(had.ref, '311-11111111');
});

// ---------- off again: "Move it" and "Clear it here" ----------
const FU = req('../../lib/followup.js');
const withSaid = { srDigits: R.srDigits, confirmSent: r => { const was = r.status; R.confirmSent(r); return FU.noteSaidSent(r, was, Date.parse(r.refAt)); } };
const copy = x => JSON.parse(JSON.stringify(x)); // as saved and loaded again
const STATES = [{ status: 'opened' }, { status: 'opened', follow: { v: 1, pick: '61230001' }, city: { match: 'rider', key: '61230001' } },
  { status: 'texted', confirmedAt: '2026-11-20T15:01:00.000Z', follow: { v: 1, saidSentAt: '2026-11-20T15:01:00.000Z' } }, { status: 'opened', ref: 'asked by phone' }];

test('a number taken off, by either way and after a reload, leaves the report as it was, 311\'s "closed" text gone with it', () => {
  for (const state of STATES) {
    const was = report(state), closed = say('NYC311: Service Request 311-12345678 has been closed.', '311692', T0 + 40 * 60e3);
    const filed = copy(was); S.apply([filed], [say('Plate TST1234: SR 311-12345678'), closed], withSaid);
    assert.equal(filed.ref, '311-12345678'); assert.equal(filed.status, 'texted'); assert.equal(filed.smsUpdates.length, 1);
    const cleared = copy(filed), moved = copy(filed), to = report({ id: 'other' });
    S.detach(cleared); assert.equal(S.move(moved, to, '12345678', withSaid), '');
    assert.deepEqual(cleared, was); assert.deepEqual(moved, was);
    assert.equal(to.ref, '311-12345678'); assert.equal(to.refAt, filed.refAt); assert.equal(to.smsUpdates.length, 1);
    S.detach(to); assert.equal(to.status, 'opened'); assert.equal(to.confirmedAt, undefined);
  }
});

test('"Move it" touches nothing when the other report has a number by now, or this one lost it', () => {
  const from = report(); S.apply([from], [say('Plate TST1234: SR 311-12345678')], withSaid);
  const to = report({ ref: '311-22222222', status: 'texted' }), a = copy(from), b = copy(to);
  assert.equal(S.move(from, to, '12345678', withSaid), 'taken'); assert.deepEqual([from, to], [a, b]);
  assert.equal(S.move(to, report(), '12345678', withSaid), 'gone'); assert.deepEqual(to, b);
});

test('the rider\'s own "I sent it", and a resend, outlive the number', () => {
  const r = report(); S.apply([r], [say('Plate TST1234: SR 311-12345678')], withSaid); S.riderSaidSent(r, T0 + 9 * 60e3); S.detach(r);
  assert.equal(r.status, 'texted'); assert.equal(r.follow.saidSentAt, new Date(T0 + 9 * 60e3).toISOString());
  const again = report({ status: 'texted' }); S.apply([again], [say('Plate TST1234: SR 311-12345678')], withSaid); again.status = 'opened'; S.detach(again);
  assert.equal(again.status, 'opened', 'opened again and not confirmed: never back to texted');
});

test('a plate of digits only inside the 311 number, or of letters only that is a word in the reply, is not named', () => {
  for (const [plate, text] of [['123456', 'SR 311-12345678'], ['5678', 'Your Service Request number is 311-12345678.'], ['SENT', 'Your request was sent. SR 311-12345678']]) {
    const r = report({ status: 'opened', plate }), out = S.apply([r], [say(text)], helpers);
    putNowhere(r, out, 'only');
    assert.equal(S.apply([r], [say(`Plate ${plate}: SR 311-12345678`)], helpers).filed.length, 1, 'after the word plate it is');
  }
});
