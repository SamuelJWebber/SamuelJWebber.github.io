// node --test: the rules in lib/report.js. Synthetic data only (see fixtures.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { report, SODA_ROWS, BROADWAY } from './fixtures.mjs';

const R = createRequire(import.meta.url)('../../lib/report.js');
const NOW = Date.parse('2026-11-20T15:00:00Z');
const good = { acc: 8, ts: NOW - 2000, matchM: 6, source: 'live' };

test('gate: an accurate, fresh, on-street fix may send in one tap', () => {
  const g = R.sendGate(report(), good, NOW);
  assert.equal(g.ok, true); assert.deepEqual(g.warn, []);
});

test('gate: a fix with acc=60 never one-tap sends', () => {
  const g = R.sendGate(report(), { ...good, acc: 60 }, NOW);
  assert.equal(g.ok, false);
  assert.ok(g.warn.includes('GPS is ±60 m: check the block.'), g.warn.join(' | '));
});

test('gate: a 20-second-old fix never one-tap sends', () => {
  const g = R.sendGate(report(), { ...good, ts: NOW - 20000 }, NOW);
  assert.equal(g.ok, false);
  assert.match(g.warn.join(' '), /20 s old/);
});

test('gate: the edges are inclusive (25 m, 15 s, 40 m pass; just past them fails)', () => {
  assert.equal(R.sendGate(report(), { acc: 25, ts: NOW - 15000, matchM: 40, source: 'live' }, NOW).ok, true);
  assert.equal(R.sendGate(report(), { ...good, acc: 25.1 }, NOW).ok, false);
  assert.equal(R.sendGate(report(), { ...good, ts: NOW - 15001 }, NOW).ok, false);
  assert.equal(R.sendGate(report(), { ...good, matchM: 41 }, NOW).ok, false);
});

test('gate: unknown accuracy, unknown time, no map match or no fix all stop on review', () => {
  assert.equal(R.sendGate(report(), { ...good, acc: null }, NOW).ok, false);
  assert.equal(R.sendGate(report(), { ...good, ts: 0 }, NOW).ok, false);
  assert.equal(R.sendGate(report(), { ...good, matchM: null }, NOW).ok, false);
  assert.equal(R.sendGate(report(), null, NOW).ok, false);
  assert.equal(R.sendGate(report({ street: '' }), good, NOW).ok, false);
});

test("gate: a photo's own EXIF fix is judged on accuracy and map match, not on age", () => {
  assert.equal(R.sendGate(report(), { acc: 10, ts: 0, matchM: 12, source: 'photo' }, NOW).ok, true);
  const g = R.sendGate(report(), { acc: null, ts: 0, matchM: 12, source: 'photo' }, NOW);
  assert.equal(g.ok, false); assert.match(g.warn[0], /doesn't record how accurate/);
});

test('gate: fixOf rebuilds the fix from what the report stored', () => {
  const r = report({ acc: 9, locAt: new Date(NOW - 3000).toISOString(), locMatchM: 5, locSource: 'current' });
  assert.equal(R.sendGate(r, R.fixOf(r), NOW).ok, true);
  assert.equal(R.sendGate({ ...r, acc: 60 }, R.fixOf({ ...r, acc: 60 }), NOW).ok, false);
  assert.equal(R.fixOf(report({ locSource: '' })), null);
});

test('message: with a saved photo the text says "I have a photo."', () => {
  const r = report({ photoKept: true });
  assert.match(R.smsBody(r), /Please file this with NYPD\. I have a photo\.$/);
  assert.match(R.webDescription(r), /I have a photo\.$/);
});

test('message: a report with no saved photo never contains "I have a photo"', () => {
  for (const r of [report({ photoKept: false }), report({ photoKept: undefined }), report({ photoKept: false, plate: '' })]) {
    assert.doesNotMatch(R.smsBody(r), /I have a photo/);
    assert.doesNotMatch(R.webDescription(r), /I have a photo/);
    assert.match(R.smsBody(r), /Photo not kept\.$/);
  }
  // a message the user edited by hand still loses a claim that is not true
  assert.equal(R.fixPhotoClaim('Car in lane. I have a photo.', report()), 'Car in lane. Photo not kept.');
  assert.equal(R.fixPhotoClaim('Car in lane. I have a photo.', report({ photoKept: true })), 'Car in lane. I have a photo.');
});

test('message: the text names the descriptor, block, plate and New York time', () => {
  const t = R.smsBody(report({ photoKept: true }));
  assert.equal(t, [
    '311 complaint: Illegal Parking - Blocked Bike Lane',
    'Where: 520 Broadway, Manhattan, between Spring St and Broome St',
    'Vehicle: plate TST1234 (NY), parked in the bike lane',
    'Seen: Fri, 11/20, 10:00 AM',
    'Please file this with NYPD. I have a photo.',
  ].join('\n'));
});

test('status: old "texted" rows become "opened" unless they carry an SR number', () => {
  assert.equal(R.migrateReport(report({ status: 'texted', ref: '' })).status, 'opened');
  assert.equal(R.migrateReport(report({ status: 'texted', ref: '311-61234567' })).status, 'texted');
  assert.equal(R.migrateReport(report({ status: 'web' })).status, 'web');
  assert.equal(R.migrateReport(report({ status: 'logged' })).status, 'logged');
  assert.equal(R.isSent(report({ status: 'opened' })), false);
  assert.equal(R.isSent(report({ status: 'texted' })), true);
  assert.equal(R.isSent(report({ status: 'web' })), true);
  assert.equal(R.confirmSent(report({ status: 'opened', channel: 'sms' })).status, 'texted');
  assert.equal(R.confirmSent(report({ status: 'opened', channel: 'web' })).status, 'web');
});

test('SR number: "311-12345678", spaces and bare digits all give the 8 digits', () => {
  assert.equal(R.srDigits('311-61234567'), '61234567');
  assert.equal(R.srDigits(' 311 - 61234567 '), '61234567');
  assert.equal(R.srDigits('31161234567'), '61234567');
  assert.equal(R.srDigits('61234567'), '61234567');
  assert.equal(R.srDigits(''), '');
  assert.equal(R.srDigits('none yet'), '');
});

test('city: an SR lookup asks for that one row, with no descriptor, radius or time filter', () => {
  const u = new URL(R.srQueryUrl('61234567'));
  assert.equal(u.searchParams.get('unique_key'), '61234567');
  assert.equal(u.searchParams.get('$where'), null);
  assert.match(u.searchParams.get('$select'), /descriptor/);
  assert.match(u.searchParams.get('$select'), /incident_address/);
  assert.doesNotMatch(u.href, /within_circle|created_date%20between/);
});

test('city: an SR match whose descriptor is "Posted Parking Sign Violation" against a sent "Blocked Bike Lane" produces the mismatch line', () => {
  const r = report({ violation: 'bike_lane', ref: '311-61234568' });
  const c = R.cityRecord(SODA_ROWS.filedDifferently, 'sr');
  assert.equal(c.match, 'sr'); assert.equal(c.descriptor, 'Posted Parking Sign Violation'); assert.equal(c.address, '80 CENTRE STREET');
  const lines = R.cityMismatch(r, c);
  assert.equal(lines[0], '311 filed this as Posted Parking Sign Violation at 80 Centre Street, between Worth Street and Pearl Street.');
  assert.ok(lines.includes('You sent "Blocked Bike Lane".'));
  assert.ok(lines.some(l => /m from where you reported it/.test(l)), 'the city point is ~1 km away, past 150 m');
});

test('city: an SR match that agrees with what was sent gives no warning', () => {
  const c = R.cityRecord(SODA_ROWS.sameAsSent, 'sr');
  assert.deepEqual(R.cityMismatch(report(), c), []);
  assert.equal(c.closed, '2026-11-20T10:04:40');
});

test('city: right descriptor, wrong place (more than 150 m) still warns', () => {
  const c = R.cityRecord({ ...SODA_ROWS.sameAsSent, latitude: String(BROADWAY.lat + 0.002) }, 'sr'); // ~220 m north
  const lines = R.cityMismatch(report(), c);
  assert.equal(lines.length, 2); assert.match(lines[1], /^The city's point is 2\d\d m from where you reported it\.$/);
});

test('city: without an SR number, the nearest-in-time row is picked and kept as "nearest"', () => {
  const rows = [{ ...SODA_ROWS.sameAsSent, unique_key: 'a', created_date: '2026-11-20T13:00:00.000' }, { ...SODA_ROWS.sameAsSent, unique_key: 'b', created_date: '2026-11-20T10:02:00.000' }];
  const best = R.pickNearest(rows, report());
  assert.equal(best.unique_key, 'b');
  assert.equal(R.cityRecord(best, 'nearest').match, 'nearest');
  const u = new URL(R.nearestQueryUrl(report()));
  assert.match(u.searchParams.get('$where'), /descriptor='Blocked Bike Lane'/);
});

test('CSV: acc, photo, city_descriptor, city_address and match columns', () => {
  const r = report({ acc: 7.6, photoKept: true, status: 'texted', ref: '311-61234568', city: R.cityRecord(SODA_ROWS.filedDifferently, 'sr') });
  const [head, row] = R.toCSV([r]).split('\n');
  const cols = head.split(','), vals = row.split(','), get = k => vals[cols.indexOf(k)];
  for (const k of ['acc', 'photo', 'city_descriptor', 'city_address', 'match']) assert.ok(cols.includes(k), k);
  assert.equal(get('acc'), '8'); assert.equal(get('photo'), 'yes'); assert.equal(get('match'), 'sr');
  assert.equal(get('city_descriptor'), 'Posted Parking Sign Violation'); assert.equal(get('city_address'), '80 CENTRE STREET');
  assert.equal(get('minutes_to_close'), '149');
});
