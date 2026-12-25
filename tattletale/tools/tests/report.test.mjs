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
  // a 311 number put on a saved-only report ("The one you tap counts as sent to 311"): it went, whatever was said before
  assert.equal(R.confirmSent(report({ status: 'logged', channel: 'sms' })).status, 'texted');
  assert.equal(R.confirmSent(report({ status: 'logged', channel: undefined })).status, 'texted');
  assert.equal(R.confirmSent(report({ status: 'logged', channel: 'web' })).status, 'web');
});

test('a text the rider changed by hand: a corrected plate or address reaches the lines they left alone, their own words stay', () => {
  const was = report({ plate: 'TST4444', plateState: 'NY' }), now = { ...was, plate: 'TST9999' }, body = R.smsBody(was);
  const typed = `${body}\nThe driver is sitting in it.`;
  assert.equal(R.followEdit(typed, body, R.smsBody(now)), `${R.smsBody(now)}\nThe driver is sitting in it.`);
  const moved = { ...now, street: 'MERCER ST', violation: 'hydrant' };
  assert.equal(R.followEdit(typed, body, R.smsBody(moved)), `${R.smsBody(moved)}\nThe driver is sitting in it.`);
  // a line they wrote themselves is theirs, also when the app's line under it changes
  const own = body.replace(/^Vehicle:.*$/m, 'A white van, TST4444, on the bike lane'), kept = R.followEdit(own, body, R.smsBody(moved));
  assert.match(kept, /^A white van, TST4444, on the bike lane$/m); assert.match(kept, /^Where: .*Mercer St/m); assert.doesNotMatch(kept, /TST9999/);
  assert.equal(R.followEdit('Only my words', body, R.smsBody(moved)), 'Only my words');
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

// ---------- checked against NYC Open Data (erm2-nwe9) on 2026-12-09; rows below are hand-written in the same shape ----------

// Every complaint_type 'Illegal Parking' descriptor with a complaint from 2026-09-10 to 2026-12-08 (the same 14 as a
// year earlier). Copied from the grouped counts, not from any one complaint.
const LIVE_DESCRIPTORS = ['Blocked Hydrant', 'Posted Parking Sign Violation', 'Blocked Sidewalk', 'Commercial Overnight Parking', 'Blocked Crosswalk',
  'Double Parked Blocking Traffic', 'Blocked Bike Lane', 'Double Parked Blocking Vehicle', 'License Plate Obscured', 'Parking Permit Improper Use',
  'Paper License Plates', 'Unauthorized Bus Layover', 'Overnight Commercial Storage', 'Detached Trailer'];

test('descriptors: every button files under a descriptor the city uses today, and the keys saved reports carry are unchanged', () => {
  for (const v of R.VIOLATIONS) assert.ok(LIVE_DESCRIPTORS.includes(v.detail), `${v.key}: "${v.detail}" is not a live descriptor`);
  assert.deepEqual(R.VIOLATIONS.map(v => v.key), ['bike_lane', 'double_traffic', 'hydrant', 'crosswalk', 'sidewalk', 'bus', 'double_vehicle', 'permit', 'posted_sign']);
  // 311's own page sends a blocked bus stop to "Posted Parking Sign Violation" (KA-01986); there is no bus descriptor
  assert.equal(R.VMAP.bus.detail, 'Posted Parking Sign Violation');
});

test('place: the street map\'s own short forms are spelled out the way 311 writes them; St, Ave and E stay', () => {
  const at = o => R.where(report({ crossFrom: '', crossTo: '', ...o }));
  assert.equal(at({ houseNumber: '2470', street: 'GRAND CONC', borough: 'BRONX', crossFrom: 'E 188 ST', crossTo: 'E FORDHAM RD' }), '2470 Grand Concourse, Bronx, between E 188 St and E Fordham Rd');
  assert.equal(at({ houseNumber: '110-20', street: 'BCH 116 ST', borough: 'QUEENS', crossFrom: 'ROCKAWAY BEACH BLVD', crossTo: 'NEWPORT AVE' }), '110-20 Beach 116 St, Queens, between Rockaway Beach Blvd and Newport Ave');
  assert.equal(at({ houseNumber: '1700', street: 'KINGS HWY', borough: 'BROOKLYN', crossFrom: 'E 17 ST', crossTo: 'E 18 ST' }), '1700 Kings Highway, Brooklyn, between E 17 St and E 18 St');
  assert.equal(at({ where: 'intersection', street: 'HORACE HARDING EXPY', borough: 'QUEENS', crossFrom: '217 ST' }), 'Horace Harding Expressway & 217 St, Queens');
  assert.equal(R.streetName('CADMAN PLZ E'), 'Cadman Plaza E');
  assert.equal(R.streetName('ST NICHOLAS AVE'), 'St Nicholas Ave');
});

test('place: "Connector", ramps, footpaths and unnamed ends are never given as a cross street', () => {
  const at = o => R.where(report({ houseNumber: '', crossFrom: '', crossTo: '', ...o }));
  // seen on the data: the map named both ends of a Grand Concourse block "CONNECTOR"
  assert.equal(at({ houseNumber: '1920', street: 'GRAND CONC', borough: 'BRONX', crossFrom: 'CONNECTOR', crossTo: 'CONNECTOR' }), '1920 Grand Concourse, Bronx');
  assert.equal(at({ houseNumber: '2250', street: 'GRAND CONC', borough: 'BRONX', crossFrom: 'CONNECTOR', crossTo: 'E 183 ST' }), '2250 Grand Concourse, Bronx, near E 183 St');
  assert.equal(at({ where: 'intersection', street: 'GRAND CONC', borough: 'BRONX', crossFrom: 'CONNECTOR' }), 'Grand Concourse, Bronx');
  assert.equal(at({ where: 'intersection', street: 'W 17 ST', borough: 'MANHATTAN', crossFrom: '' }), 'W 17 St, Manhattan', 'no "W 17 St & , Manhattan"');
  assert.equal(at({ houseNumber: '230', street: 'BETTS AVE', borough: 'BRONX', crossFrom: 'GILDERSLEEVE AVE', crossTo: 'DEAD END' }), '230 Betts Ave, Bronx, near Gildersleeve Ave');
  assert.equal(at({ houseNumber: '1040', street: '5 AVE', borough: 'MANHATTAN', crossFrom: '86 ST TRANSVERSE', crossTo: '86 ST TRANSVERSE' }), '1040 5 Ave, Manhattan, near 86 St Transverse');
  assert.equal(at({ street: 'HAVEMEYER AVE', borough: 'BRONX', crossFrom: 'BRUCKNER EP EB EN PELHAM PY WB', crossTo: 'WATSON AVE' }), 'Havemeyer Ave, Bronx, near Watson Ave');
  assert.equal(at({ street: 'BROADWAY', borough: '' , houseNumber: '520' }), '520 Broadway', 'no dangling comma without a borough');
});

test('place: a text that names only a street carries the GPS point; one with a number or a cross street does not', () => {
  const weak = report({ where: 'front', houseNumber: '', street: 'W 17 ST', borough: 'MANHATTAN', crossFrom: '', crossTo: '', lat: 40.7448, lon: -74.0083 });
  assert.equal(R.weakPlace(weak), true);
  assert.equal(R.smsBody(weak).split('\n')[1], 'Where: W 17 St, Manhattan (GPS 40.74480, -74.00830)');
  assert.match(R.webDescription(weak), / at W 17 St, Manhattan \(GPS 40\.74480, -74\.00830\) on /);
  assert.equal(R.weakPlace(report()), false);
  assert.doesNotMatch(R.smsBody(report()), /GPS/);
  assert.doesNotMatch(R.smsBody({ ...weak, lat: null }), /GPS/, 'no point, no GPS note');
  assert.equal(R.weakPlace(report({ where: 'intersection', crossFrom: 'SPRING ST', crossTo: '' })), false);
});

test('message: a vehicle description, when the report has one, goes before the plate (311 asks for colour, make and model)', () => {
  const r = report({ vehicleDesc: 'white Ford van', photoKept: true });
  assert.equal(R.smsBody(r).split('\n')[2], 'Vehicle: white Ford van, plate TST1234 (NY), parked in the bike lane');
  assert.match(R.webDescription(r), /^A vehicle \(white Ford van\) with plate TST1234 \(NY\) was parked in the bike lane at /);
  assert.equal(R.smsBody(report()).split('\n')[2], 'Vehicle: plate TST1234 (NY), parked in the bike lane', 'unchanged without one');
});

// NYPD's closing texts for illegal parking, 2026-09-10 to 2026-12-08, as the dataset gives them, with the bucket each
// belongs in. These are the department's standard wording, the same for every complaint, not anyone's report.
const POLITE = ' We count on New Yorkers like yourself to maintain a safe City, so please let us know if you see other conditions that require our attention.';
const AGAIN = ' If the problem persists, please contact 311 to create another complaint. If possible, provide contact information so responding officers may reach out to you for more details.';
const CLOSINGS = [
  ['The New York City Police Department responded to the complaint and observed no criminal violation upon their arrival.' + AGAIN + POLITE, 'Police saw no criminal violation'],
  ['The New York City Police Department responded to the complaint and their investigation determined that a violation of law occurred. Police issued a summons in response to the complaint. Thank you for attention to this matter.' + POLITE, 'Ticketed'],
  ['The New York City Police Department responded to the complaint and their investigation determined that no criminal violation existed. The condition was corrected without the need to issue a summons or effect an arrest.' + AGAIN + " If necessary, your complaint may be referred to your local precinct's special operations units (Quality of Life, etc.). Thank you for your attention to this matter." + POLITE, 'Corrected, no ticket'],
  ['The New York City Police Department responded to the complaint and their investigation determined that police action was not necessary.' + AGAIN + POLITE, 'Police said no action needed'],
  ['The New York City Police Department responded to the complaint and with the information available observed no evidence of a criminal violation at that time.' + AGAIN + " If necessary, your complaint may be referred to your local precinct's special operations units (Quality of Life, etc.)." + POLITE, 'Police saw no criminal violation'],
  ['Your complaint has been received but does not fall under the jurisdiction of the New York City Police Department.  Please contact your local precinct for more information, including which City agency your request was referred to.' + POLITE, 'Sent to another agency'],
  ['The Police Department reviewed your complaint and provided additional information below.', 'Reviewed, no details'],
  ['The New York City Police Department responded to the complaint and a report was prepared as part of their investigation. Thank you for attention to this matter.' + POLITE, 'Report prepared'],
  ['The New York City Police Department responded to the complaint but officers were unable to gain entry into the premises. If the problem persists, please contact 311 to create another complaint and ensure that contact information (e.g., buzzer number, phone number, etc.) is available to assist the responding officers in gaining entry to properly investigate the complaint. ' + POLITE, 'Could not get in'],
  ['The New York City Police Department responded to the complaint and their investigation determined that a violation of law occurred. Police made an arrest in response to the complaint. Thank you for attention to this matter.' + POLITE, 'Arrest'],
];

test('outcomes: every closing text NYPD gave illegal-parking complaints in 90 days lands in a named bucket, none in "Other"', () => {
  for (const [text, want] of CLOSINGS) assert.equal(R.bucket(text, 'Closed'), want, text.slice(0, 90));
  // the one left in Other: a single complaint closed with the homeless-encampment text
  assert.equal(R.bucket('The New York City Police Department responded to the complaint and observed no encampment at the noted location.' + AGAIN + POLITE, 'Closed'), 'Other');
  assert.equal(R.bucket('', 'Closed'), 'Closed, no detail');
  assert.equal(R.bucket('', 'In Progress'), 'Still open');
});

test('labels claim no more than the words: never "gone", never "moved along"; older stored labels read as today\'s', () => {
  const labels = new Set(CLOSINGS.map(([text]) => R.bucket(text, 'Closed')));
  for (const l of labels) assert.doesNotMatch(l, /gone|moved along|when police came/i, l);
  assert.equal(R.NO_CRIME, 'Police saw no criminal violation'); assert.equal(R.CORRECTED, 'Corrected, no ticket');
  // a report saved before 2026-12-15 holds the old strings: shown as today's, never rewritten in place
  assert.equal(R.labelOf('Gone when police came'), 'Police saw no criminal violation');
  assert.equal(R.labelOf('Moved along, no ticket'), 'Corrected, no ticket');
  for (const same of ['Police saw no criminal violation', 'Corrected, no ticket', 'Ticketed', 'Police said no action needed', 'Waiting', 'Other', '', undefined, 'toString', 'constructor']) assert.equal(R.labelOf(same), same, String(same));
  // the CSV writes today's labels for an old report, and leaves the report as it was
  const old = report({ outcome: 'Gone when police came', city: { key: '61234567', match: 'sr', created: '2026-11-20T10:03:12', closed: '2026-11-20T10:41:00', result: 'Moved along, no ticket' } });
  const csv = R.toCSV([old]), [head, line] = csv.split('\n'), cols = head.split(',');
  const cells = l => { const out = []; let cur = '', q = false; for (const ch of l) { if (q) { if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  const cell = c => cells(line)[cols.indexOf(c)];
  assert.equal(cell('outcome'), 'Police saw no criminal violation'); assert.equal(cell('nypd_result'), 'Corrected, no ticket');
  assert.doesNotMatch(csv, /Gone when police came|Moved along/);
  assert.equal(old.outcome, 'Gone when police came'); assert.equal(old.city.result, 'Moved along, no ticket');
});

test('the city\'s words quoted by the app are a word-for-word excerpt of every closing text of these 90 days', () => {
  const F = createRequire(import.meta.url)('../../lib/followup.js');
  const flat = s => String(s).replace(/\s+/g, ' ').trim().toLowerCase();
  for (const [text] of CLOSINGS) {
    const q = F.closingPhrase(R.bucket(text, 'Closed'), text), cut = q.endsWith('…');
    assert.ok(q, text.slice(0, 60)); assert.ok(flat(text).includes(flat(cut ? q.slice(0, -1) : q)), `"${q}" is not in: ${text.slice(0, 120)}`);
  }
  // "criminal" is never dropped from the city's "no criminal violation"
  for (const [text] of CLOSINGS) if (/no (evidence of a )?criminal violation (upon|at)/i.test(text)) assert.match(F.closingPhrase('', text), /criminal violation/);
});

test('city: cityRecord keeps the closing text, the status, the update time and the second-level descriptor', () => {
  const row = { ...SODA_ROWS.filedDifferently, descriptor: 'Parking Permit Improper Use', descriptor_2: 'Parked In Bike Lane', resolution_action_updated_date: '2026-11-20T12:30:05.000', incident_address: '80 CENTRE   STREET' };
  const c = R.cityRecord(row, 'sr');
  assert.equal(c.resolution, SODA_ROWS.filedDifferently.resolution_description);
  assert.equal(c.status, 'Closed');
  assert.equal(c.updated, '2026-11-20T12:30:05');
  assert.equal(c.descriptor2, 'Parked In Bike Lane');
  assert.equal(c.address, '80 CENTRE STREET', 'runs of spaces in older rows are collapsed');
  const open = R.cityRecord({ ...SODA_ROWS.sameAsSent, closed_date: undefined, status: 'In Progress', resolution_description: undefined }, 'nearest');
  assert.equal(open.resolution, ''); assert.equal(open.status, 'In Progress'); assert.equal(open.updated, ''); assert.equal(open.result, 'Still open');
  // the existing fields are all still there
  for (const k of ['key', 'match', 'created', 'closed', 'result', 'precinct', 'complaintType', 'descriptor', 'address', 'cross1', 'cross2', 'lat', 'lon']) assert.ok(k in c, k);
  const sel = new URL(R.srQueryUrl('61234567')).searchParams.get('$select');
  assert.match(sel, /resolution_action_updated_date/); assert.match(sel, /descriptor_2/);
});

test('city: the any-descriptor search finds a complaint 311 filed under another descriptor; the default search is unchanged', () => {
  const plain = new URL(R.nearestQueryUrl(report())).searchParams.get('$where');
  assert.match(plain, /descriptor='Blocked Bike Lane'/); assert.match(plain, /,300\)$/);
  const any = new URL(R.nearestQueryUrl(report(), { anyDescriptor: true, radius: 150 })).searchParams.get('$where');
  assert.doesNotMatch(any, /descriptor=/); assert.match(any, /^complaint_type='Illegal Parking' AND created_date between/); assert.match(any, /,150\)$/);
  // 311 logs times as New York wall-clock time: sent 15:00:05Z = 10:00:05 in New York, so the window opens at 09:45:05
  assert.match(any, /between '2026-11-20T09:45:05' and '2026-11-20T16:00:05'/);
});

test('city: by place, a complaint on the reporter\'s block beats an earlier-in-time one a block away', () => {
  const r = report({ sentAt: '2026-11-20T15:00:00.000Z' }); // 10:00:00 New York time
  const near = { ...SODA_ROWS.sameAsSent, unique_key: 'near', created_date: '2026-11-20T10:03:00.000' };
  const away = { ...SODA_ROWS.sameAsSent, unique_key: 'away', created_date: '2026-11-20T10:01:00.000', latitude: String(BROADWAY.lat + 0.0025) }; // ~280 m
  assert.equal(R.pickNearest([away, near], r).unique_key, 'away', 'by time alone the earlier one wins');
  assert.equal(R.pickNearest([away, near], r, { byPlace: true }).unique_key, 'near');
});

test('time: 311 timestamps are New York wall-clock time, across both clock changes', () => {
  assert.equal(R.fromLocalInput('2026-12-07T20:12:48').toISOString(), '2026-12-08T01:12:48.000Z');
  assert.equal(R.fromLocalInput('2026-07-07T20:12:48').toISOString(), '2026-07-08T00:12:48.000Z');
  assert.equal(R.fromLocalInput('2026-03-08T03:30:00').toISOString(), '2026-03-08T07:30:00.000Z');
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

test('one tap: "read again after the photo" goes by when the frame was captured, not when the read landed', () => {
  const shotAt = NOW, read = (o = {}) => ({ plate: 'TST1234', unsure: false, ts: shotAt + 300, frameAt: shotAt + 40, ...o });
  assert.equal(R.readAfterShot(read(), 'TST1234', shotAt), true, 'a frame captured 40 ms after the photo');
  // the reviewer's case: a read in flight at the tap (frame from before it) that lands after the photo
  assert.equal(R.readAfterShot(read({ frameAt: shotAt - 450 }), 'TST1234', shotAt), false);
  assert.equal(R.readAfterShot(read({ frameAt: shotAt }), 'TST1234', shotAt), false, 'the same moment is not after');
  assert.equal(R.readAfterShot(read({ frameAt: undefined }), 'TST1234', shotAt), false, 'no frame time: never after');
  assert.equal(R.readAfterShot(read({ frameAt: null }), 'TST1234', shotAt), false);
  assert.equal(R.readAfterShot(read({ unsure: true }), 'TST1234', shotAt), false, 'not sure');
  assert.equal(R.readAfterShot(read({ plate: 'TST1235' }), 'TST1234', shotAt), false, 'another plate than the one at the tap');
  assert.equal(R.readAfterShot(read(), '', shotAt), false, 'no plate at the tap');
  assert.equal(R.readAfterShot(null, 'TST1234', shotAt), false);
  assert.equal(R.readAfterShot(read(), 'TST1234', undefined), false, 'no photo time');
});

test('same car twice: a text for this plate in the last 30 minutes is found anywhere; after 30 minutes it is not', () => {
  const sent = report({ id: 'a', sentAt: new Date(NOW - 10 * 60e3).toISOString() }), now = report({ id: 'b', status: 'draft', sentAt: undefined, lat: 40.75, lon: -73.98 });
  assert.deepEqual(R.sentBefore([sent], now, NOW), { prev: sent, near: false, edits: 0, by: '' }, 'the same plate, whatever the place');
  assert.equal(R.sentBefore([{ ...sent, sentAt: new Date(NOW - 31 * 60e3).toISOString() }], now, NOW), null, '31 minutes ago');
  assert.equal(R.sentBefore([{ ...sent, status: 'logged' }], now, NOW), null, 'saved, never opened');
  assert.equal(R.sentBefore([sent], { ...now, id: 'a' }, NOW), null, 'the report itself');
  assert.equal(R.sentBefore([sent], { ...now, plate: '' }, NOW), null, 'no plate');
});

test('same car twice: a plate a misread away (one character added, dropped or changed), texted within 40 m in the last 30 minutes, is caught; farther or two off is not', () => {
  const at = (m, o = {}) => report({ id: 'p', plate: 'TST1234', sentAt: new Date(NOW - 5 * 60e3).toISOString(), lat: BROADWAY.lat + m / 111320, lon: BROADWAY.lon, ...o });
  const now = report({ id: 'n', status: 'draft', plate: 'TST1284', sentAt: undefined });
  assert.deepEqual(R.sentBefore([at(30)], now, NOW), { prev: at(30), near: true, edits: 1, by: 'gps' }, '3 read as 8, 30 m away');
  assert.equal(R.sentBefore([at(45)], now, NOW), null, '45 m away');
  // the red team's holes (2026-12-22): a character dropped or added
  assert.equal(R.sentBefore([at(30)], { ...now, plate: 'TST123' }, NOW)?.edits, 1, 'a character dropped');
  assert.equal(R.sentBefore([at(30, { plate: 'TST12345' })], { ...now, plate: 'TST1234' }, NOW)?.edits, 1, 'a character more');
  // two off is not caught: a fleet's plates numbered in sequence (TST2011, TST2044), parked together, would all stop
  assert.equal(R.sentBefore([at(30, { plate: 'TST1888' })], now, NOW), null, 'two characters off');
  assert.equal(R.sentBefore([at(30, { plate: 'TST2011' })], { ...now, plate: 'TST2044' }, NOW), null, 'a fleet in sequence');
  assert.equal(R.sentBefore([at(30)], { ...now, plate: 'TS1284' }, NOW), null, 'one dropped and one changed');
  assert.equal(R.sentBefore([at(30, { sentAt: new Date(NOW - 40 * 60e3).toISOString() })], now, NOW), null, '40 minutes ago');
  assert.equal(R.sentBefore([at(30, { status: 'logged' })], now, NOW), null, 'never opened');
  // the exact plate wins over a near one
  const same = at(500, { id: 'q', plate: 'TST1284' });
  assert.deepEqual(R.sentBefore([at(10), same], now, NOW), { prev: same, near: false, edits: 0, by: '' });
  assert.equal(R.oneCharOff('TST1234', 'TST1234'), false); assert.equal(R.oneCharOff('TST1234', 'TSTI234'), true); assert.equal(R.oneCharOff('', 'A'), false);
});

test('same car twice: the edit distance, and how near counts as a misread on a short plate', () => {
  assert.equal(R.plateEdits('TST1234', 'TST1234'), 0); assert.equal(R.plateEdits('TST1234', 'TST134'), 1); assert.equal(R.plateEdits('TST1234', 'TST12344'), 1);
  assert.equal(R.plateEdits('TST1234', 'TTS1234'), 2, 'two characters swapped'); assert.equal(R.plateEdits('', 'TST'), 3);
  assert.equal(R.nearPlate('TST1234', 'TTS1234'), 0, 'two off'); assert.equal(R.nearPlate('TST1234', 'TST1234'), 0, 'the same plate is not near, it is the same');
  assert.equal(R.nearPlate('TST12', 'TST1'), 1); assert.equal(R.nearPlate('TST1234', 'TST11234'), 1);
  assert.equal(R.nearPlate('', 'TST1234'), 0);
  assert.equal(R.offWords(1), 'one character'); assert.equal(R.offWords(2), 'two characters');
});

test('same car twice: when either report has no GPS, a plate a misread away on the same street in the same borough is caught', () => {
  const prev = (o = {}) => report({ id: 'p', plate: 'TST1234', sentAt: new Date(NOW - 5 * 60e3).toISOString(), street: 'BROADWAY', borough: 'MANHATTAN', ...o });
  const now = report({ id: 'n', status: 'draft', plate: 'TST1284', sentAt: undefined, street: 'Broadway', borough: 'MANHATTAN' });
  assert.deepEqual(R.sentBefore([prev({ lat: null, lon: null })], now, NOW), { prev: prev({ lat: null, lon: null }), near: true, edits: 1, by: 'street' }, 'the earlier one has no GPS');
  assert.equal(R.sentBefore([prev()], { ...now, lat: null, lon: null }, NOW)?.by, 'street', 'this one has no GPS');
  assert.equal(R.sentBefore([prev({ lat: null, lon: null, street: 'CANAL ST' })], now, NOW), null, 'another street');
  assert.equal(R.sentBefore([prev({ lat: null, lon: null, borough: 'BROOKLYN' })], now, NOW), null, 'the same name in another borough');
  assert.equal(R.sentBefore([prev({ lat: null, lon: null, street: '' })], { ...now, street: '' }, NOW), null, 'no street on either: nothing to compare');
  // both with GPS: the 40 m rule alone, the street is not enough
  assert.equal(R.sentBefore([prev({ lat: BROADWAY.lat + 200 / 111320, lon: BROADWAY.lon })], now, NOW), null, 'both with GPS, 200 m apart on the same street');
});

test('a report already sent: what the rider changed since is named; opening it again changes nothing, not even with a text worded by another release', () => {
  const sent = report({ id: 'a', plate: 'TST4444', message: 'the words of an older release' }), same = { ...sent, message: 'the words of this release' };
  assert.deepEqual(R.changedSinceSent(sent, same), []); assert.deepEqual(R.changedSinceSent(sent, { ...same, vehicleDesc: undefined, notes: 'mine', outcome: 'Ticketed' }), [], 'notes and the outcome were never sent');
  assert.deepEqual(R.changedSinceSent(sent, { ...same, plate: 'TST4445' }), ['plate']);
  assert.deepEqual(R.changedSinceSent(sent, { ...same, msgTouched: true, message: 'typed by hand' }), ['message']);
});
