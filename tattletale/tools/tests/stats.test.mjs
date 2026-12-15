// node --test: the Stats queries and wording in lib/report.js. Canned NYC Open Data rows written by hand; no live fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const R = createRequire(import.meta.url)('../../lib/report.js');
const HOUSES = JSON.parse(readFileSync(new URL('../../geo/station-houses.json', import.meta.url), 'utf8'));
const ST = HOUSES.stations;
const where = url => new URL(url).searchParams.get('$where');
const select = url => new URL(url).searchParams.get('$select');
const base = { detail: 'Blocked Bike Lane', since: '2025-12-07T00:00:00' };

test('station houses: the list holds a precinct name and a point in New York City for each, and nothing else', () => {
  assert.equal(ST.length, 7);
  for (const s of ST) {
    assert.deepEqual(Object.keys(s).sort(), ['lat', 'lon', 'precinct']);
    assert.match(s.precinct, /^\d+(st|nd|rd|th) Precinct$/);
    assert.ok(s.lat > 40.47 && s.lat < 40.93 && s.lon > -74.27 && s.lon < -73.68, s.precinct);
  }
  assert.equal(new Set(ST.map(s => s.precinct)).size, 7);
});

test('citywide: one request marks every row station or street, 100 m around each of the 7 station houses', () => {
  for (const url of [R.statsUrl({ ...base, stations: ST }), R.timingUrl({ ...base, stations: ST })]) {
    const sel = select(url);
    assert.match(sel, /^case\(\(within_circle\(location,40\.72699,-73\.95298,100\) OR /);
    assert.equal((sel.match(/within_circle\(location,[\d.-]+,[\d.-]+,100\)/g) || []).length, 7, 'all seven station houses are in the exclusion');
    assert.match(sel, /,'station',true,'street'\) as zone,/);
    assert.equal(new URL(url).searchParams.get('$group').startsWith("case((within_circle("), true, 'grouped by the same zone');
    assert.match(where(url), /^descriptor='Blocked Bike Lane' AND created_date>'2025-12-07T00:00:00'/);
  }
});

test('no station list: the query is the plain one, with no zone', () => {
  const url = R.statsUrl({ ...base, stations: null });
  assert.equal(select(url), 'resolution_description,status,count(*) as n');
  assert.ok(!/within_circle/.test(url));
  assert.equal(new URL(R.timingUrl(base)).searchParams.get('$group'), null);
});

test('near you: only a station house within reach of the 400 m circle is marked', () => {
  const far = R.timingUrl({ ...base, lat: 40.7226, lon: -73.9982, radius: 400, stations: ST }); // SoHo: none near
  assert.match(where(far), /within_circle\(location,40\.7226,-73\.9982,400\)/);
  assert.ok(!/'station'/.test(select(far)), 'no zone when no station house is in reach');
  assert.equal(R.statsScope({ ...base, lat: 40.7226, lon: -73.9982, radius: 400, stations: ST }).stations, 0);
  const near = { ...base, lat: 40.7290, lon: -73.9530, radius: 400, stations: ST }; // about 220 m from the 94th
  assert.equal(R.statsScope(near).stations, 1);
  assert.equal((select(R.statsUrl(near)).match(/within_circle/g) || []).length, 1);
  assert.match(select(R.statsUrl(near)), /40\.72699,-73\.95298,100/);
  assert.deepEqual(R.stationsNear(ST, 40.7226, -73.9982, 400), []);
});

test('minutes to close: measured across a month end, not only inside one month', () => {
  assert.match(R.MINS_SQL, /date_diff_d\(date_trunc_ymd\(closed_date\),date_trunc_ymd\(created_date\)\)\*1440/);
  const url = R.timingUrl(base);
  assert.ok(!/date_extract_m\(closed_date\)=date_extract_m\(created_date\)/.test(decodeURIComponent(url)), 'the same-month restriction is gone');
  assert.match(where(url), /closed_date IS NOT NULL$/);
  assert.match(select(url), /sum\(case\(.+<5,1,true,0\)\) as f5/);
});

// canned response, timing: the shape NYC Open Data returns for timingUrl with stations
const TIMING = [{ zone: 'street', n: '80000', f5: '640', f10: '2400', s1: '40000', s3: '24000' }, { zone: 'station', n: '2000', f5: '700', f10: '900', s1: '300', s3: '100' }];
test('timing: station and street rows are kept apart and add up to all', () => {
  const t = R.parseTiming(TIMING);
  assert.deepEqual(t.street, { n: 80000, f5: 640, f10: 2400, s1: 40000, s3: 24000 });
  assert.deepEqual(t.station, { n: 2000, f5: 700, f10: 900, s1: 300, s3: 100 });
  assert.deepEqual(t.all, { n: 82000, f5: 1340, f10: 3300, s1: 40300, s3: 24100 });
  const plain = R.parseTiming([{ n: '500', f5: '5', f10: '9', s1: '300', s3: '100' }]);
  assert.deepEqual(plain.street, plain.all); assert.equal(plain.station.n, 0);
  assert.deepEqual(R.parseTiming([]).all, { n: 0, f5: 0, f10: 0, s1: 0, s3: 0 });
});

test('wording: the tile sentence claims only what the split shows', () => {
  const s = R.timingSentences(R.parseTiming(TIMING), 7);
  assert.equal(s[0], '640 of 80,000 street complaints were closed within 5 minutes of 311 logging them (0.8%). 50% were closed an hour or more later.');
  assert.equal(s[1], 'Left out: 2,000 complaints logged within 100 m of 7 police station houses. 700 of those (35%) were closed within 5 minutes. Counting them, the figure would be 1.6%.');
  assert.match(s[2], /does not publish whether or when an officer came/);
  assert.ok(!s.join(' ').includes('too fast for anyone'), 'no claim about what officers did');
  // when the station houses close no faster, it says so instead of implying a gap
  const flat = R.timingSentences(R.parseTiming([{ zone: 'street', n: '1000', f5: '50', f10: '0', s1: '0', s3: '0' }, { zone: 'station', n: '100', f5: '5', f10: '0', s1: '0', s3: '0' }]), 7);
  assert.match(flat[1], /Counting them barely moves the figure \(5\.0%\)\.$/);
  // no station house in reach: plain wording, no "street"
  const none = R.timingSentences(R.parseTiming([{ n: '500', f5: '5', f10: '9', s1: '300', s3: '100' }]), 0);
  assert.equal(none.length, 2); assert.match(none[0], /^5 of 500 complaints were closed/);
});

const DESC = { summons: 'The Police Department issued a summons in response to the complaint.', none: 'The Police Department responded to the complaint and determined that police action was not necessary.', gone: 'The Police Department responded and upon their arrival those responsible for the condition were gone.' };
test('outcomes: station and street complaints are bucketed apart', () => {
  const rows = [
    { zone: 'street', resolution_description: DESC.summons, status: 'Closed', n: '2300' }, { zone: 'street', resolution_description: DESC.gone, status: 'Closed', n: '2900' }, { zone: 'street', resolution_description: DESC.none, status: 'Closed', n: '4800' },
    { zone: 'station', resolution_description: DESC.summons, status: 'Closed', n: '1' }, { zone: 'station', resolution_description: DESC.none, status: 'Closed', n: '699' },
  ];
  const s = R.parseStats(rows);
  assert.equal(s.street.total, 10000); assert.equal(s.station.total, 700); assert.equal(s.all.total, 10700);
  assert.deepEqual(s.street.buckets[0], ['Police said no action needed', 4800]);
  assert.deepEqual(Object.fromEntries(s.station.buckets), { 'Police said no action needed': 699, Ticketed: 1 });
  assert.equal(R.outcomeSentence(s, 7), 'Left out: 700 complaints logged within 100 m of 7 police station houses; 1 of those (0.1%) were ticketed, against 23% of street complaints.');
  assert.equal(R.outcomeSentence(R.parseStats(rows.slice(0, 3)), 7), '', 'nothing left out, nothing said');
  assert.equal(R.outcomeSentence(s, 0), '');
});

test('outcomes: the bars are named in labels that claim no more than the closing words (no "gone", no "moved along")', () => {
  const G1 = 'The New York City Police Department responded to the complaint and observed no criminal violation upon their arrival.';
  const G2 = 'The New York City Police Department responded to the complaint and with the information available observed no evidence of a criminal violation at that time.';
  const C = 'The New York City Police Department responded to the complaint and their investigation determined that no criminal violation existed. The condition was corrected without the need to issue a summons or effect an arrest.';
  const s = R.parseStats([{ resolution_description: G1, status: 'Closed', n: '300' }, { resolution_description: G2, status: 'Closed', n: '200' }, { resolution_description: C, status: 'Closed', n: '50' }, { resolution_description: DESC.summons, status: 'Closed', n: '450' }]);
  assert.deepEqual(Object.fromEntries(s.all.buckets), { 'Police saw no criminal violation': 500, Ticketed: 450, 'Corrected, no ticket': 50 });
  assert.doesNotMatch(JSON.stringify(s), /gone|moved along|when police came/i);
});

test('bus stop and "other sign" share one 311 descriptor, and the list is told apart by button', () => {
  const shared = R.VIOLATIONS.filter(v => v.detail === 'Posted Parking Sign Violation').map(v => v.key);
  assert.deepEqual(shared, ['bus', 'posted_sign']);
});
