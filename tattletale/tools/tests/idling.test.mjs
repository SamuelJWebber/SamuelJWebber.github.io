// node --test: the idling report for DEP (lib/idling.js). The rider swears to it, so the app answers nothing for them.
// Made-up vehicles only; the city's words are from DEP's page and form instructions, read on 2026-12-25.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const I = createRequire(import.meta.url)('../../lib/idling.js');

const read = { plate: 'TST4567', plateState: 'NY', company: 'TEST HAULING CO', houseNumber: '10', street: 'CROSBY ST', borough: 'MANHATTAN', crossFrom: 'HOWARD ST', crossTo: 'GRAND ST', where: 'front', locFrom: 'video',
  dateFrom: '2026-12-20T10:15:00', dateTo: '2026-12-20T10:18:10', timeFrom: 'stamp', stamp: '12/20/2026 10:15:00', duration: 190 };
const NOW = Date.parse('2026-12-24T17:00:00Z');
const start = (more = {}) => ({ ...I.blank(), ...read, ...more });
const answers = { vehicleType: 'TRUCK', process: 'no', private: 'no', beside: 'no', unbroken: true, exhaust: true };
const field = (f, k) => I.fields(f).find(x => x.k.startsWith(k));

test('idling: a new report answers nothing: every sworn field is empty until the rider taps or types', () => {
  const b = I.blank();
  for (const [k, v] of Object.entries(b)) assert.ok(v === '' || v === false, `${k} starts as ${JSON.stringify(v)}`);
  // with everything read from the video and nothing answered
  const f = start();
  for (const k of ['Bus or van for 15', 'Bus or van loading', 'Truck or van in a "process"', 'Private vehicle', 'Vehicle type', 'In front of school']) {
    const x = field(f, k); assert.equal(x.v, '', `${k} is answered "${x.v}" for the rider`); assert.match(x.note, /You answer this/);
  }
  assert.doesNotMatch(I.description(f), /truck|equipment|school|park\b|without a cut|exhaust|audible/i);
  assert.equal(field({ ...f, plateState: '' }, 'License state').v, '', 'New York is not assumed'); assert.equal(field(I.blank(), 'Location type').v, '');
});

test('idling: each answer goes on the form as it was given, and only the questions about that vehicle are asked', () => {
  assert.deepEqual(I.open(start()).map(q => q.key), ['vehicleType'], 'first, what it is');
  assert.deepEqual(I.open(start({ vehicleType: 'TRUCK' })).map(q => q.key), ['process', 'private', 'beside']);
  assert.deepEqual(I.open(start({ vehicleType: 'BUS' })).map(q => q.key), ['small', 'boarding', 'private', 'beside']);
  assert.deepEqual(I.open(start({ vehicleType: 'VAN' })).map(q => q.key), ['small', 'boarding', 'process', 'private', 'beside']);
  const truck = start(answers); assert.deepEqual(I.open(truck), []);
  assert.equal(field(truck, 'Truck or van in a "process"').v, 'No'); assert.equal(field(truck, 'Private vehicle').v, 'No'); assert.equal(field(truck, 'Vehicle type').v, 'TRUCK');
  // the two bus questions are not answered for a truck either
  for (const k of ['Bus or van for 15', 'Bus or van loading']) { assert.equal(field(truck, k).v, ''); assert.match(field(truck, k).note, /Not asked here: you said it is a truck\. Answer it on DEP's form\./); }
  // an answer to a question that is no longer asked is not used
  const turned = start({ ...answers, vehicleType: 'BUS' }); assert.equal(field(turned, 'Truck or van in a "process"').v, ''); assert.doesNotMatch(I.description(turned), /work equipment/);
  assert.equal(I.answerOf({ private: 'maybe' }, 'private'), '', 'only an answer the question has');
});

test('idling: a Yes to a qualifying question says that DEP does not take the complaint, and why', () => {
  for (const [f, says] of [[{ ...answers, process: 'yes' }, /such work/], [{ ...answers, private: 'yes' }, /private vehicles/], [{ ...answers, vehicleType: 'BUS', small: 'yes', boarding: 'no' }, /15 or more seats/], [{ ...answers, vehicleType: 'BUS', small: 'no', boarding: 'yes' }, /get on or off/]]) {
    assert.ok(I.stopped(start(f))); const [level, text] = I.checks(start(f), { now: NOW })[0]; assert.equal(level, 'bad'); assert.match(text, says);
  }
  assert.equal(I.stopped(start(answers)), null); assert.equal(I.stopped(start({ ...answers, small: 'yes' })), null, 'a bus question does not stop a truck');
});

test('idling: school and park: one minute for both, "In front of school" only for a school, the sign only when it is seen', () => {
  const at = (beside, more = {}) => start({ ...answers, beside, ...more });
  assert.equal(I.needSec(at('no')), 184); assert.equal(I.needSec(at('school')), 64); assert.equal(I.needSec(at('park')), 64); assert.equal(I.needSec(start()), 184, 'not answered: the longer time');
  assert.equal(field(at('school'), 'In front of school').v, 'Yes'); assert.equal(field(at('park'), 'In front of school').v, 'No'); assert.equal(field(at('no'), 'In front of school').v, 'No');
  assert.match(I.description(at('park')), /It stood next to a park\.$/); assert.match(I.description(at('school', { signShown: true })), /next to a school, shown in the video with its sign\.$/);
  assert.doesNotMatch(I.description(at('no', { signShown: true })), /sign/, 'a tick left from before');
  assert.ok(I.checks(at('park'), { now: NOW }).some(([l, t]) => l === 'warn' && /show the park and its sign/.test(t)));
});

test('idling: the description says only what was read or answered', () => {
  assert.equal(I.description(start(answers)), 'TEST HAULING CO truck, plate TST4567 (NY), idled at 10 Crosby St, Manhattan, between Howard St and Grand St from 10:15:00 AM to 10:18:10 AM on 12/20/2026, recorded on video. The video shows it idling the whole time, without a cut. In the video exhaust is visible. It was not running work equipment such as a refrigeration unit, a lift gate or a mixer.');
  assert.match(I.description(start({ ...answers, where: 'between' })), /idled at Crosby St, Manhattan, between Howard St and Grand St from/);
  assert.equal(field(start({ where: 'between' }), 'House number').v, ''); assert.equal(field(start({ where: 'intersection' }), 'Location type').v, 'Intersection');
});

test('idling: a slow read never overwrites what the rider typed, and a new street drops the old one\'s corners', () => {
  const f = I.blank(), t = new Set();
  I.typed(f, t, 'plate', 'tst 8899'); I.fill(f, t, { plate: 'TST4567', company: 'NO PARKING' });
  assert.equal(f.plate, 'TST8899'); assert.equal(f.company, 'NO PARKING');
  const g = start(), u = new Set(); I.typed(g, u, 'street', 'BROADWAY'); I.fill(g, u, { street: 'CROSBY ST', houseNumber: '10', crossFrom: 'HOWARD ST', crossTo: 'GRAND ST' });
  assert.equal(I.placeOf(g), '10 Broadway, Manhattan'); assert.equal(g.locFrom, 'typed');
  // cross streets the rider typed stay, whichever is typed first
  const h = I.blank(), w = new Set(); I.typed(h, w, 'where', 'between'); I.typed(h, w, 'crossFrom', 'HOWARD ST'); I.typed(h, w, 'crossTo', 'GRAND ST'); I.typed(h, w, 'street', 'CROSBY ST'); assert.equal(I.placeOf(h), 'Crosby St, between Howard St and Grand St');
});

// ---------- where it stood: offered, never answered for the rider ----------
const mid = { street: 'PRINCE ST', houseNumber: '76', borough: 'MANHATTAN', zip: '10012', crossFrom: 'CROSBY ST', crossTo: 'LAFAYETTE ST', nearestCross: 'CROSBY ST', atIntersection: false };
const PLACE = ['where', 'houseNumber', 'street', 'borough', 'zip', 'crossFrom', 'crossTo', 'locFrom'];
test('idling: the place in the video or of the phone fills in nothing: not "In front of", no house number, no street', () => {
  const f = I.blank(), t = new Set(); I.fill(f, t, { ...mid, where: 'front', locFrom: 'video', plate: 'TST4567' });
  assert.equal(f.plate, 'TST4567'); for (const k of PLACE) assert.equal(f[k], '', `${k} is answered "${f[k]}" for the rider`);
  for (const k of ['Location type', 'House number', 'Street name', 'Borough']) assert.equal(field(f, k).v, '', k);
});
test('idling: it is offered in the rider\'s words; one tap makes it their answer, whole and as shown', () => {
  const o = I.offers(mid, 'CROSBY ST'); assert.deepEqual(o.map(x => x.text), ['In front of 76 Prince St, Manhattan, between Crosby St and Lafayette St', 'On Prince St, Manhattan, between Crosby St and Lafayette St']);
  const f = I.accept(I.blank(), o[0], 'video'); assert.deepEqual([f.where, f.houseNumber, f.street, f.borough, f.locFrom], ['front', '76', 'PRINCE ST', 'MANHATTAN', 'video']);
  const g = I.accept(I.blank(), o[1], 'here'); assert.deepEqual([g.where, g.houseNumber, field(g, 'Location type').v, field(g, 'House number').v], ['between', '', 'Between', '']);
  // at a corner the map gives no house number, so none is offered; a ramp or a dead end is no cross street
  assert.deepEqual(I.offers({ ...mid, houseNumber: '', atIntersection: true }, 'CROSBY ST').map(x => x.text), ['At the corner of Prince St & Crosby St, Manhattan', 'On Prince St, Manhattan, between Crosby St and Lafayette St']);
  assert.deepEqual(I.offers({ ...mid, crossTo: 'DEAD END' }).map(x => x.where), ['front']); assert.deepEqual(I.offers(null), []);
});
test('idling: "Meets DEP\'s requirements" (a list that is all ok) needs the whole place and two real times', () => {
  const list = more => I.checks(start({ ...answers, ...more }), { now: NOW, dur: s => `${s} s` }), bad = more => list(more).filter(x => x[0] === 'bad').map(x => x[1]);
  assert.ok(list({}).every(x => x[0] === 'ok'), JSON.stringify(list({})));
  for (const [more, says] of [[{ borough: '' }, /needs the borough/], [{ houseNumber: '' }, /needs the house number/], [{ houseNumber: 'corner' }, /needs the house number/], [{ where: '' }, /needs where on the street it stood/], [{ street: '' }, /No location yet/],
    [{ where: 'between', crossTo: '' }, /needs both cross streets/], [{ where: 'intersection', crossFrom: '', crossTo: '' }, /needs the cross street/], [{ where: '', borough: '' }, /needs where on the street it stood and the borough/],
    [{ dateFrom: '' }, /"Idling from" has no time/], [{ dateTo: '' }, /"Idling to" has no time/], [{ dateFrom: 'yesterday' }, /"Idling from" has no time/], [{ dateFrom: '2026-12-25T10:15:00', dateTo: '2026-12-25T10:18:10' }, /"Idling from" is in the future/], [{ dateTo: '2027-12-20T10:18:10' }, /"Idling to" is in the future/],
    [{ dateTo: '2026-12-20T10:14:00' }, /wrong order/], [{ dateTo: '2026-12-20T10:15:00' }, /wrong order/], [{ dateTo: '2026-12-20T10:18:00', duration: 184 }, /must idle for more than 180 s/]]) assert.ok(bad(more).some(t => says.test(t)), `${JSON.stringify(more)}: ${JSON.stringify(bad(more))}`);
  for (const more of [{ where: 'between', houseNumber: '' }, { where: 'intersection', houseNumber: '', crossTo: '' }]) assert.deepEqual(bad(more), []);
  assert.ok(!list({ dateFrom: '2027-01-20T10:15:00', dateTo: '2027-01-20T10:18:10' }).some(x => /^Recorded/.test(x[1])), 'a video from the future was not "recorded 0 days ago"');
});

test('idling: what is only read or assumed is marked, and the times are held against the video', () => {
  const says = (more, now = NOW) => I.checks(start({ ...answers, ...more }), { now, dur: s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` });
  assert.ok(says({}).every(([l]) => l === 'ok'), JSON.stringify(says({}).filter(x => x[0] !== 'ok')));
  const has = (list, l, rx) => assert.ok(list.some(x => x[0] === l && rx.test(x[1])), `${rx} in ${JSON.stringify(list)}`);
  has(says({ locFrom: 'here' }), 'warn', /where your phone was when you chose the video, not from the video/);
  has(says({ stamp: '', timeFrom: 'file' }), 'warn', /come from the file: check them/);
  has(says({ dateTo: '2026-12-20T10:18:30' }), 'warn', /3:30 apart, and the video is 3:10 long/); has(says({ dateTo: '2026-12-20T10:16:00' }), 'bad', /1:00 apart, and the video is 3:10 long\. It must idle for more than 3:00/);
  has(says({ plateState: '' }), 'bad', /state was not read/); has(says({ duration: 180 }), 'bad', /Video is 3:00; DEP needs at least 3:04/);
  has(says({ unbroken: false }), 'bad', /whole time/); has(says({ exhaust: false }), 'bad', /exhaust, or the engine/); has(says({ descTouched: true }), 'warn', /by hand/);
  has(says({}, Date.parse('2027-04-01T12:00:00Z')), 'bad', /Older than 90 days/);
});
