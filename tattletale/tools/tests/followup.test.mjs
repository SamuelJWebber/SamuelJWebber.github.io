// "Closed, and still there": every state and sentence of lib/followup.js, the due-for-check rule, the grade, the
// record's three lines, the city-context parsers and the pooled row. Synthetic data only (fixtures/follow.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { report, row, openRow, otherRow, look, after, WORDS, SPOT, SENT } from './fixtures/follow.mjs';
const require = createRequire(import.meta.url);
const F = require('../../lib/followup.js');
const R = require('../../lib/report.js');

const ev = (r, h, o = {}) => F.evaluate(r, { now: after(h), ...o });
const text = e => e.lines.map(l => l[1]).join(' | ');
const checked = (r, rows, h) => F.applyCheck(r, rows, after(h));
// a report matched to one closed row, looked at again after the closing
const readyReport = (lookOver = {}, rowOver = {}) => { const r = report(); checked(r, [row(rowOver)], 26); r.rechecks = [look(lookOver)]; return r; };

test('not sent, idling, and opened-but-unconfirmed each say what to do in one line', () => {
  assert.equal(F.evaluate(report({ kind: 'idling' }), { now: after(1) }), null);
  const saved = ev(report({ status: 'logged' }), 1);
  assert.equal(saved.id, 'not-sent'); assert.match(text(saved), /Nothing to follow until it is sent/);
  const opened = ev(report({ status: 'opened', ref: '' }), 2);
  assert.equal(opened.id, 'unconfirmed'); assert.equal(opened.lines.length, 1);
  assert.match(text(opened), /^Messages was opened 2 hours ago, but the app cannot see whether it went\. If it did, tap "I sent it"/);
  assert.match(text(ev(report({ status: 'opened', channel: 'web' }), 2)), /^The 311 website was opened/);
  assert.ok(opened.actions.includes('photo') && opened.actions.includes('gone'), 'a second look is still offered');
});

test('too early: no look before 20 hours; the sentence says when the app first looks and gives no delay as a fact', () => {
  const e = ev(report(), 3);
  assert.equal(e.id, 'wait-city');
  // the app looks only when My reports is opened: the sentence says so, and when
  assert.equal(e.title, "Waiting for the city's data");
  assert.match(text(e), /Sent 3 hours ago\. The city's data is refreshed once a day and runs about a day behind; how long a complaint takes to appear in it has not been measured\. The app first looks after Sat Nov 21, 6:00 AM: open My reports after that and it looks it up\./);
  // the delay was seen once and never measured: no sentence says when the complaint "cannot" or "will" be there
  assert.doesNotMatch(text(e), /cannot be there|will be there|publishes complaints|\d+ to \d+ hours/);
  assert.doesNotMatch(text(e), /The app looks then/);
  assert.equal(e.actions.includes('check'), false, 'no look-up before the city can have it');
  // 20 hours on and never looked up (offline, say): no time in the past, and the look-up is offered
  const late = ev(report(), 30); assert.equal(late.id, 'wait-city');
  assert.match(text(late), /^Sent 30 hours ago\. Not looked up in the city's data yet: open My reports with a connection and the app looks it up\./);
  assert.ok(late.actions.includes('check'));
  const noRef = ev(report({ ref: '' }), 3);
  assert.match(text(noRef), /If 311 texts you a number, paste it in the 311 number box/);
  assert.doesNotMatch(text(e), /If 311 texts you a number/);
});

test('not yet: looked once after 20 hours and nothing there; says when it looks again', () => {
  const r = report(); checked(r, [], 21);
  const e = ev(r, 22);
  assert.equal(e.id, 'not-yet');
  assert.match(text(e), /Not in the city's data when looked at Sat Nov 21, 7:00 AM\. The data is refreshed once a day and runs about a day behind \(how far behind has not been measured\): the app looks again after Sun Nov 22, 3:00 AM\./);
});

test('"Not found in the city\'s data": two different days, the last at least 72 hours on, and no complaint of any kind', () => {
  const r = report(); checked(r, [], 21); checked(r, [], 45);
  assert.equal(ev(r, 46).id, 'not-yet', 'two days but the last only 45 hours after sending');
  checked(r, [], 73);
  const e = ev(r, 74);
  // only what is known: nothing found by time and place after the text was opened; never "311 never published it"
  assert.equal(e.id, 'not-found'); assert.equal(e.tone, 'warn'); assert.equal(e.title, "Not found in the city's data");
  assert.equal(e.lines[0][1], "Not found by time and place: the city's data, looked at on 3 different days (Sat Nov 21, Sun Nov 22, Mon Nov 23), the last 3 days after you opened the text to 311, holds no illegal-parking complaint of any kind within 150 m of here in the 6 hours after you opened the text to 311.");
  assert.match(e.lines[1][1], /^That can mean 311 did not file it as a service request or filed it at another place, or that it was sent more than 6 hours after you opened the text to 311, or not at all\. /);
  assert.doesNotMatch(text(e), /never published|did not publish/i);
  assert.match(text(ev({ ...JSON.parse(JSON.stringify(r)), channel: 'web' }, 74)), /after you opened the 311 website, holds no/);
  const sum = F.summaryLine([r], { now: after(74) }); assert.match(sum.text, /1 report was not found in the city's data\./); assert.doesNotMatch(sum.text, /never published/);
  assert.match(text(e), /may be mistyped/);
  assert.doesNotMatch(text(e), /your number is missing/i);
  // the same 72 hours but both looks on one New York day: not enough
  const one = report({ sentAt: '2026-11-20T05:00:00.000Z' }); F.applyCheck(one, [], '2026-11-23T05:30:00.000Z'); F.applyCheck(one, [], '2026-11-23T23:00:00.000Z');
  assert.equal(F.notFound(one), false);
  // any candidate at any look rules it out
  const some = report(); checked(some, [row()], 21); checked(some, [], 45); checked(some, [], 73);
  assert.equal(F.notFound(some), false);
  // it survives a restart: the looks are on the report
  assert.equal(F.evaluate(JSON.parse(JSON.stringify(r)), { now: after(74) }).id, 'not-found');
});

test('matching by time and place: one close candidate is a strong possible match; several ask the rider; a choice is the rider\'s', () => {
  const r = report(); checked(r, [row()], 26);
  assert.equal(r.city.match, 'time-place'); assert.equal(r.follow.checks[0].n, 1);
  const m = F.matchOf(r); assert.equal(m.strong, true); assert.equal(m.m, 3); assert.equal(m.mins, 3.1);
  assert.match(text(ev(r, 27)), /Possible match, not confirmed: city row 61234567 is the only illegal-parking complaint the city logged within 150 m between 9:45 AM and 4:00 PM on Fri Nov 20, 3 minutes after you sent it, 3 m away\./);
  const far = report(); checked(far, [row({ latitude: '40.72355', longitude: '-73.99760' })], 26);
  assert.equal(F.matchOf(far).strong, false, '120 m away is a candidate, not a strong match');
  const two = report(); checked(two, [otherRow(), row()], 26);
  assert.equal(two.city, undefined); assert.equal(two.follow.cands.length, 2);
  assert.equal(two.follow.cands[0].key, '61234567', 'nearest in time and place first');
  const e = ev(two, 27); assert.equal(e.id, 'ambiguous'); assert.ok(e.actions.includes('pick'));
  assert.match(text(e), /The city logged 2 illegal-parking complaints within 150 m of here between 9:45 AM and 4:00 PM on Fri Nov 20\. 311 numbers are not in the city's data/);
  assert.equal(F.choose(two, '61234601'), true); assert.equal(two.city.match, 'rider'); assert.equal(two.city.key, '61234601');
  checked(two, [otherRow(), row()], 50);
  assert.equal(two.city.key, '61234601', "a later look keeps the rider's choice");
  assert.match(text(ev(two, 51)), /City row 61234601: you said this is yours\./);
  assert.equal(F.choose(two, 'nope'), false);
});

test('candidates are filtered on the phone: only rows in the search window (15 min before to 6 h after) and radius', () => {
  // NYC Open Data answers the app's own query, but nothing it returns is trusted: a row from days before, one logged
  // too long after, or one 400 m away is never offered, so "within 150 m in that time" holds by construction
  const old = row({ unique_key: '61230901', created_date: '2026-11-15T10:03:12.000' }); // 5 days before the send
  const early = row({ unique_key: '61230902', created_date: '2026-11-20T09:44:00.000' }); // 16 minutes before
  const late = row({ unique_key: '61230903', created_date: '2026-11-20T16:01:00.000' }); // 6 hours 1 minute after
  const far = row({ unique_key: '61230904', latitude: '40.72620', longitude: '-73.99820' }); // 400 m north
  const noTime = row({ unique_key: '61230905', created_date: 'garbage' });
  const edge = row({ unique_key: '61230906', created_date: '2026-11-20T09:45:30.000' }); // 14.6 minutes before
  const noPoint = row({ unique_key: '61230907', latitude: undefined, longitude: undefined });
  const c = F.candidates([old, early, late, far, noTime, edge, row(), noPoint], report());
  assert.deepEqual(c.map(x => x.key).sort(), ['61230906', '61230907', '61234567']);
  assert.equal(c.find(x => x.key === '61230907').noPoint, true, 'a row with no point stays, marked as such'); assert.equal(c.find(x => x.key === '61230907').m, null);
  assert.equal(c.find(x => x.key === '61234567').noPoint, undefined);
  // only rows outside the window come back: the same as none, so the look counts as finding nothing
  const r = report(); checked(r, [old, far], 26);
  assert.equal(r.city, undefined); assert.equal(r.follow.checks[0].n, 0); assert.equal(ev(r, 27).id, 'not-yet');
  assert.equal(F.CITY.beforeMin, 15); assert.equal(F.CITY.afterH, 6);
  assert.match(decodeURIComponent(F.queryUrl(report())), /created_date between '2026-11-20T09:45:05' and '2026-11-20T16:00:05'/, 'the same window as the query');
});

// The clocks went back on 2026-11-01 at 2:00 AM: 1:00 to 1:59 AM came twice, first in daylight time (05:00 to 05:59 UTC),
// then in standard time (06:00 to 06:59 UTC). The city's times carry no offset, so a time in that hour has two readings.
test('the repeated hour when daylight time ends: the rider\'s own row is found, read at the time nearer the report', () => {
  // sent at 1:20 AM the second time; the row, logged 4 minutes later, used to be read as 1:24 the first time, 56 minutes
  // before the text was opened, and dropped
  const r = report({ createdAt: '2026-11-01T06:19:50.000Z', sentAt: '2026-11-01T06:20:00.000Z', observedAt: '2026-11-01T01:19:48' });
  const mine = row({ created_date: '2026-11-01T01:24:00.000', closed_date: '2026-11-01T01:50:00.000' });
  F.applyCheck(r, [mine], '2026-11-02T08:00:00.000Z');
  assert.equal(r.follow.checks[0].n, 1, 'the row logged 4 minutes after the send is a candidate');
  assert.equal(r.city.mins, 4); assert.equal(F.ms(r.city.created), Date.parse('2026-11-01T06:24:00Z')); assert.equal(F.ms(r.city.closed), Date.parse('2026-11-01T06:50:00Z'), 'a closing is never read as before the logging');
  const e = F.evaluate(r, { now: '2026-11-02T09:00:00.000Z' });
  assert.match(text(e), /NYPD closed it Sun Nov 1, 1:50 AM, 26 minutes after 311 logged it/);
  // which of the two hours it was is not in the data: never "strong", and the panel says so
  assert.equal(F.matchOf(r).strong, false); assert.match(text(e), /clocks went back that night, so 1:00 to 1:59 AM came twice/);
  assert.equal(R.toCSV([r]).split('\n')[1].includes('NaN'), false); assert.match(R.toCSV([r]), /,2026-11-01T01:24:00-05:00,2026-11-01T01:50:00-05:00,26,/);
  // sent at 1:20 the first time: the same row is 4 minutes later in the first hour, as before
  const first = report({ createdAt: '2026-11-01T05:19:50.000Z', sentAt: '2026-11-01T05:20:00.000Z' });
  const c1 = F.candidates([mine], first)[0]; assert.equal(c1.mins, 4); assert.equal(c1.created, '2026-11-01T01:24:00'); assert.equal(c1.closed, '2026-11-01T01:50:00');
  // logged at 1:40 the first time and closed at 1:10: that can only be the second 1:10, 30 minutes later
  const across = F.candidates([row({ created_date: '2026-11-01T01:40:00.000', closed_date: '2026-11-01T01:10:00.000' })], first)[0];
  assert.equal(F.minsBetween(across.created, across.closed), 30);
  // any other night, and any other hour of that night, is read as before and says nothing about clocks
  const plain = F.candidates([row({ created_date: '2026-11-01T00:50:00.000', closed_date: '2026-11-01T03:00:00.000' })], report({ createdAt: '2026-11-01T04:45:00.000Z', sentAt: '2026-11-01T04:45:00.000Z' }))[0];
  assert.equal(plain.created, '2026-11-01T00:50:00'); assert.equal(plain.twice, undefined);
  assert.doesNotMatch(text(ev(readyReport(), 27)), /clocks went back/);
});

test('the repeated hour: the city is asked for every clock time the search window can hold', () => {
  const asked = sentAt => (decodeURIComponent(F.queryUrl(report({ createdAt: sentAt, sentAt }))).match(/created_date between '([^']*)' and '([^']*)'/) || []).slice(1);
  // sent 1:50 AM the first time: a row logged 15 minutes later reads 1:05, earlier on the clock than the window's start
  assert.deepEqual(asked('2026-11-01T05:50:00.000Z'), ['2026-11-01T01:00:00', '2026-11-01T06:50:00']);
  // sent 8:30 PM the evening before: the window ends at 1:30 the second time, after the first 1:59
  assert.deepEqual(asked('2026-11-01T00:30:00.000Z'), ['2026-10-31T20:15:00', '2026-11-01T01:59:59']);
  assert.deepEqual(asked('2026-11-01T06:20:00.000Z'), ['2026-11-01T01:05:00', '2026-11-01T07:20:00'], 'the window starts after the change: nothing to widen');
  // an ordinary day, the two times the app knows a fraction of a second apart: the window is not touched
  const late = report({ status: 'texted', follow: { v: 1, saidSentAt: '2026-11-20T15:10:00.900Z' } });
  assert.match(decodeURIComponent(F.queryUrl(late)), /between '2026-11-20T09:45:05' and '2026-11-20T16:10:00'/);
  assert.deepEqual(asked('2026-03-08T06:30:00.000Z'), ['2026-03-08T01:15:00', '2026-03-08T08:30:00'], 'the clocks going forward: no hour comes twice');
});

test('a 311 number on a saved-only report: it is followed from then on, the search running from when the number came', () => {
  const r = report({ status: 'logged', sentAt: undefined, channel: undefined }), was = r.status;
  R.confirmSent(r); F.noteSaidSent(r, was, after(1));
  assert.equal(r.status, 'texted'); assert.equal(r.follow.saidSentAt, after(1));
  assert.notEqual(ev(r, 3).id, 'not-sent'); assert.match(decodeURIComponent(F.queryUrl(r)), /between '2026-11-20T09:44:50' and '2026-11-20T17:00:05'/);
});

test('logged, still open: how long after logging a look saw the car, or would', () => {
  const r = report(); checked(r, [openRow()], 21);
  let e = ev(r, 22); assert.equal(e.id, 'open');
  assert.match(text(e), /311 logged it Fri Nov 20, 10:03 AM, for the 5th Precinct\./);
  assert.match(text(e), /NYPD had not closed it in the city's data as looked at Sat Nov 21, 7:00 AM\.(?! The data runs)/);
  assert.match(text(e), /A photo from the same spot now would show it 21 hours after 311 logged it\./);
  r.rechecks = [look({ at: '2026-11-20T15:30:00.000Z' })];
  e = ev(r, 22); assert.match(text(e), /Your look at Fri Nov 20, 10:30 AM saw the car 27 minutes after 311 logged it\./);
  assert.doesNotMatch(text(ev(report({ rechecks: [] }), 30)), /A photo now/);
});

test('closed with a ticket, tow or arrest: nothing to prove', () => {
  for (const [words, label] of [[WORDS.summons, 'Ticketed'], ['Police issued a summons and called a tow truck to remove the vehicle.', 'Ticketed']]) {
    const r = report(); checked(r, [row({ resolution_description: words })], 26);
    const e = ev(r, 27); assert.equal(e.id, 'closed-done'); assert.equal(e.tone, 'ok');
    assert.match(text(e), new RegExp(`NYPD's closing says it acted \\(${label.toLowerCase()}\\)\\. Nothing for a later photo to prove\\.`));
    assert.equal(e.record, false);
  }
  assert.equal(F.labelKind('Towed'), 'done'); assert.equal(F.labelKind('Arrest'), 'done');
});

test('closings a parked car does not contradict say why, and make no record', () => {
  for (const [words, label] of [[WORDS.reviewed, 'Reviewed, no details'], [WORDS.agency, 'Sent to another agency'], ['The Police Department responded and a report was prepared as part of their investigation.', 'Report prepared'], ['Officers were unable to gain entry into the premises.', 'Could not get in'], ['Something new the city wrote.', 'Other']]) {
    const r = readyReport({}, { resolution_description: words });
    const e = ev(r, 27); assert.equal(e.id, 'closed-unclear', label); assert.equal(e.closing.label, label);
    assert.equal(e.record, false); assert.equal(text(e).includes(F.UNCLEAR_WHY[label]), true, label);
  }
  for (const l of F.NO_TICKET) assert.equal(F.labelKind(l), 'noticket');
  assert.deepEqual(F.NO_TICKET, ['Police saw no criminal violation', 'Police said no action needed', 'Corrected, no ticket']);
  // a report saved with an older label keeps working: the same kind, today's label wherever one is shown
  assert.equal(F.labelKind('Gone when police came'), 'noticket'); assert.equal(F.labelKind('Moved along, no ticket'), 'noticket');
});

test('closed as gone, no look after it: what is missing, and whether a photo now is worth taking (3 hours)', () => {
  const r = report(); checked(r, [row()], 26);
  let e = ev(r, 27); assert.equal(e.id, 'need-photo');
  assert.match(text(e), /No look at the spot after the closing yet/);
  assert.match(text(e), /It is now 26 hours after the closing\. A photo now would show the spot today, not at the closing: over 3 hours the car could have left and come back, so the app makes no record from it\./);
  assert.equal(e.actions.includes('photo'), false);
  // 2 hours after the closing (a rider-entered closing makes that possible): worth it
  const s = report(); F.riderClosed(s, '2026-11-20T10:41:00', '', 'Police saw no criminal violation', after(1)); e = ev(s, 2.7);
  assert.equal(e.id, 'need-photo'); assert.match(text(e), /A photo from the same spot now, 2 hours 1 minute after the closing, would still count\./);
  assert.ok(e.actions.includes('photo') && e.actions.includes('gone'));
});

test('closed as gone, a photo only from before the closing: it shows the car N minutes after the report, not at the closing', () => {
  const r = readyReport({ at: '2026-11-20T15:20:00.000Z', phoneAt: '2026-11-20T15:20:00.000Z', exifAt: '2026-11-20T15:20:00.000Z' });
  const e = ev(r, 27); assert.equal(e.id, 'photo-before');
  assert.match(text(e), /Your photo Fri Nov 20, 10:20 AM shows the car 20 minutes after you reported it, but NYPD closed it later, 21 minutes after that photo\. It shows the car before the closing, not after it\./);
});

test('ready: closed with no ticket and a photo after it at the same spot; the headline says what is known and no more', () => {
  const r = readyReport();
  const e = ev(r, 27); assert.equal(e.id, 'ready'); assert.equal(e.record, true); assert.deepEqual(e.actions, ['record']);
  // found by time and place, not picked: the title says "possible match" and is not red
  assert.equal(e.title, 'Possible match: closed, and still there'); assert.equal(e.tone, 'warn');
  assert.equal(e.headline, 'Possible match: NYPD closed the complaint as "observed no criminal violation upon their arrival". The closing does not say the car had gone; a photo 23 minutes later shows the car still parked at the spot.');
  assert.match(text(e), /Your photo Fri Nov 20, 11:04 AM, 23 minutes after the closing, at the same spot \(6 m from the report\), the same plate read\./);
  // the rider's own pick drops "Possible match"
  F.choose(r, '61234567'); assert.equal(ev(r, 27).title, 'Closed, and still there'); assert.equal(ev(r, 27).tone, 'bad');
  assert.equal(ev(r, 27).headline, 'NYPD closed this complaint as "observed no criminal violation upon their arrival". The closing does not say the car had gone; a photo 23 minutes later shows the car still parked at the spot.');
  // the city's other wordings: "at odds with" only where the words say the condition was corrected
  const h = words => ev(readyReport({}, { resolution_description: words }), 27).headline;
  assert.equal(h(WORDS.noEvidence), 'Possible match: NYPD closed the complaint as "observed no evidence of a criminal violation at that time". The closing does not say the car had gone; a photo 23 minutes later shows the car still parked at the spot.');
  assert.equal(h(WORDS.noAction), 'Possible match: NYPD closed the complaint as "police action was not necessary". The closing does not say the car had gone; a photo 23 minutes later shows the car still parked at the spot.');
  assert.equal(h(WORDS.corrected), 'Possible match: NYPD closed the complaint as "the condition was corrected without the need to issue a summons". A photo 23 minutes later shows the car still parked at the spot, at odds with those words.');
  for (const w of [WORDS.gone, WORDS.goneLong, WORDS.noEvidence, WORDS.noAction]) assert.doesNotMatch(h(w), /at odds|contradict|gone when|was gone|moved along/i, w);
});

test('a closing is shown in the city\'s words, quoted word for word; the app\'s label is never quoted as if NYPD wrote it', () => {
  const e = ev(readyReport(), 27);
  assert.match(text(e), /NYPD closed it Fri Nov 20, 10:41 AM, 38 minutes after 311 logged it, as "observed no criminal violation upon their arrival"\./);
  for (const [words, label] of [[WORDS.gone, 'Police saw no criminal violation'], [WORDS.noAction, 'Police said no action needed'], [WORDS.summons, 'Ticketed'], [WORDS.reviewed, 'Reviewed, no details']]) {
    const r = readyReport({}, { resolution_description: words }), t = text(ev(r, 27));
    assert.doesNotMatch(t, new RegExp(`"${label}"`), `${label} is the app's label, not the city's words`);
    assert.match(t, new RegExp(`after 311 logged it, as "${F.closingPhrase('', words).replace(/[()]/g, '\\$&')}"\\.`), label);
  }
  // each standard wording has a fixed excerpt that it holds word for word; anything else is its own first sentence
  assert.equal(F.closingPhrase('Ticketed', WORDS.summons), 'issued a summons');
  assert.equal(F.closingPhrase('', WORDS.corrected), 'the condition was corrected without the need to issue a summons');
  // the longer wording the city used on 2026-12-12 (seen live): the same excerpt, and the record keeps every word
  const long = readyReport({}, { resolution_description: WORDS.goneLong }), el = ev(long, 27);
  assert.equal(el.id, 'ready'); assert.match(el.headline, /as "observed no criminal violation upon their arrival"\./);
  assert.equal(F.recordFacts(long, el, {}).words, `"${WORDS.goneLong}"`);
  assert.equal(F.closingPhrase('Sent to another agency', WORDS.agency), 'does not fall under the jurisdiction of the New York City Police Department');
  assert.equal(F.closingPhrase('Reviewed, no details', WORDS.reviewed), 'reviewed your complaint and provided additional information below');
  assert.equal(F.closingPhrase('Other', 'The New York City Police Department responded to the complaint and found the vehicle was an authorized vehicle with a valid placard on the dashboard. Thank you.'), 'found the vehicle was an authorized vehicle with a valid placard on…');
  // a text that names a standard excerpt only in other words is quoted from its own words, not given the excerpt
  assert.equal(F.closingPhrase('Sent to another agency', 'Your complaint does not fall under the jurisdiction of the NYPD.'), 'Your complaint does not fall under the jurisdiction of the NYPD');
  assert.equal(F.closingPhrase('Police saw no criminal violation', ''), '', 'no words: nothing to quote');
  assert.equal(F.closedAs('Closed, no detail', ''), 'with no closing words');
  const none = report(); checked(none, [row({ resolution_description: undefined })], 26);
  assert.match(text(ev(none, 27)), /after 311 logged it, with no closing words\./);
});

test('the warning before sharing: no more than was measured, in plain words, from one constant', () => {
  const w = F.hidingWarning();
  // the case that matters first: across all four measurements 5 of 21 faces behind glass stayed visible (about one in four: "sometimes"), 2 of 307
  // others; then the held-out figure (third measurement): 2 of 69, both in shadow behind glass
  assert.deepEqual(w, ['The app sometimes does not cover a face behind a windshield or a window, and it can miss a plate.',
    "In its test photos 5 of 21 such faces stayed visible, while 2 of 307 other faces did (some of those photos were used to tune it). Before you share, look at the car's windshield and windows and cover any face you see. On 30 street photos it had never seen, counted by someone who did not build it, it left 2 of 69 faces at least partly visible (both in shadow behind glass).",
    'It covered all 67 plates in daylight test photos where the plate was the main subject, the photos its plate detector was chosen on. Dark or rainy photos, and phone photos, were never measured.']);
  assert.deepEqual(F.HIDING.glass, { left: 5, of: 21, otherLeft: 2, otherOf: 307, tuned: true });
  assert.equal(F.HIDING.glass.of + F.HIDING.glass.otherOf, 328, 'all faces of the four measurements');
  assert.doesNotMatch(w.join(' '), /often/, '5 of 21 is about one in four');
  // the plate line says what HIDING-RESULTS.md says weakens it; the old figures (5 of about 83, old settings; 1 of 93,
  // before the size limits) are gone, and so is the blacked-out sentence: no picture was more than a quarter covered
  assert.doesNotMatch(w.join(' '), /83|93|about \d+ faces|plates in test photos taken in daylight|black out|shop window/);
  // a later measurement changes the numbers only, and reads right for several faces and for photos the app had seen
  const later = F.hidingWarning({ ...F.HIDING, glass: null, faces: { ...F.HIDING.faces, left: 4, of: 150, photos: 60, unseen: false, outsider: false, missed: 'faces in profile and a driver behind a windshield', lookAt: '', blackMedianPct: 0 }, plates: { ...F.HIDING.plates, hidden: 140, of: 142, chosenOn: false } });
  assert.equal(later[0], 'The app misses some faces, and it can miss a plate.');
  assert.equal(later[1], 'On 60 street photos, it left 4 of 150 faces at least partly visible (faces in profile and a driver behind a windshield).');
  assert.equal(later[2], 'It covered 140 of 142 plates in daylight test photos where the plate was the main subject. Dark or rainy photos, and phone photos, were never measured.');
  assert.match(F.hidingWarning({ ...F.HIDING, glass: { left: 3, of: 10, otherLeft: 2, otherOf: 300 } })[1], /^In its test photos 3 of 10 such faces stayed visible, while 2 of 300 other faces did\. Before you share/);
  // covers that black out a lot are still said, after where to look
  const heavy = F.hidingWarning({ ...F.HIDING, faces: { ...F.HIDING.faces, lookAt: 'faces in profile', blackMedianPct: 12 } });
  assert.match(heavy[1], /visible \(both in shadow behind glass\)\. Look hardest at faces in profile\. Its covers also black out a lot: over 12% of the picture in half of them\.$/);
  assert.equal(F.TICK, 'I looked at both pictures: no plate and no face shows');
});

test('while a record is covered, the status line says which photo it is on and that a phone can take a minute or two', () => {
  assert.equal(F.coverStatus('read', 'first', 1, 2), 'Finding the plate in the first photo (1 of 2) again. This can take a minute or two on a phone.');
  assert.equal(F.coverStatus('load', 'first', 1, 2), 'Starting the plate and face detectors, on this phone. This can take a minute or two on a phone.');
  assert.equal(F.coverStatus('cover', 'second', 2, 2), 'Covering plates and faces in the second photo (2 of 2), on this phone. This can take a minute or two on a phone.');
  assert.equal(F.coverStatus('cover', 'second', 1, 1), 'Covering plates and faces in the second photo, on this phone. This can take a minute or two on a phone.', 'one photo kept: no count');
});

test('the grade: "at odds with" only for "the condition was corrected"; for the other closings, what is known and no more', () => {
  const lab = words => { const r = readyReport({}, { resolution_description: words }); return F.grade(r, ev(r, 27), {}).reasons.find(x => x.code === 'label').text; };
  assert.equal(lab(WORDS.gone), 'NYPD closed it as "observed no criminal violation upon their arrival". Those words do not say the car had gone; the photo after the closing shows a car still parked at the spot.');
  assert.equal(lab(WORDS.noEvidence), 'NYPD closed it as "observed no evidence of a criminal violation at that time". Those words do not say the car had gone; the photo after the closing shows a car still parked at the spot.');
  assert.equal(lab(WORDS.noAction), 'NYPD closed it as "police action was not necessary". Those words do not say the car had gone; the photo after the closing shows a car still parked at the spot.');
  assert.equal(lab(WORDS.corrected), 'NYPD closed it with words ("the condition was corrected without the need to issue a summons") that a car still parked at the spot is at odds with.');
  for (const w of [WORDS.gone, WORDS.goneLong, WORDS.noEvidence, WORDS.noAction]) assert.doesNotMatch(lab(w), /at odds|contradict/, w);
  const r = readyReport(); assert.doesNotMatch(JSON.stringify(F.grade(r, ev(r, 27), {})), /contradicted/);
});

test('every quoted phrase is a word-for-word excerpt of the city\'s own text; shortQuote only ever cuts', () => {
  const flat = s => String(s).replace(/\s+/g, ' ').trim().toLowerCase();
  const texts = Object.values(WORDS);
  // each fixed excerpt is in at least one of the city's standard wordings, word for word
  const standard = [...texts, 'The New York City Police Department responded to the complaint and their investigation determined that a violation of law occurred. Police made an arrest in response to the complaint.', 'The New York City Police Department responded to the complaint and a report was prepared as part of their investigation.', 'The New York City Police Department responded to the complaint but officers were unable to gain entry into the premises.'];
  for (const p of F.PHRASES) assert.ok(standard.some(t => flat(t).includes(flat(p))), `"${p}" is in no standard wording`);
  // and whatever closingPhrase gives for a text is in that text (an ellipsis marks where shortQuote cut it)
  const others = ['The New York City Police Department responded to the complaint and found the vehicle was an authorized vehicle with a valid placard on the dashboard. Thank you.', 'Officers responded.', 'The New York City Police Department responded to the complaint and observed no encampment at the noted location. If the problem persists, please contact 311.', '  Several   spaces,\nand a line break: kept as words.  '];
  for (const t of [...standard, ...others]) {
    const q = F.closingPhrase('', t), body = q.endsWith('…') ? q.slice(0, -1) : q;
    assert.ok(q && flat(t).includes(flat(body)), `"${q}" is not an excerpt of: ${t}`);
  }
  for (const t of others) {
    const q = F.shortQuote(t), body = q.replace(/…$/, '');
    assert.ok(flat(t).includes(flat(body)), `shortQuote changed words: "${q}"`);
    if (q.endsWith('…')) assert.equal(body.split(' ').length, 12, `an ellipsis only where it cut to 12 words: "${q}"`);
  }
  // no phrase the app printed before 2026-12-15 survives: each dropped "criminal" or reworded the city
  for (const t of texts) assert.doesNotMatch(F.closingPhrase('', t), /^(no violation observed on arrival|no evidence of a violation at that time|condition corrected without a summons|police action not necessary|not under NYPD's jurisdiction|police issued a summons)$/);
});

test('the gate tests the cover where the reader read the plate, not a plate cover somewhere in the photo', () => {
  const X = require('../../lib/redact.js'), W = 1600, H = 1200;
  // two cars: the detectors found only the other car's plate (right), the reader read the reported car's (middle)
  const other = { x1: 1250, y1: 900, x2: 1490, y2: 1010, score: 0.8, kind: 'plate' }, readBox = { x1: 560, y1: 620, x2: 1040, y2: 840 }, read = { plate: 'TST1234', box: readBox };
  const found = { plates: [other], faces: [] }, detected = X.planCovers(found, W, H), covers = X.planCovers({ ...found, readBoxes: [readBox] }, W, H);
  // the rule before: a plate cover anywhere let the photo in, though nothing lay on the reported car's plate
  assert.equal(X.fullyCovered(readBox, detected), false, "the detectors' covers leave the reported plate bare");
  assert.ok(detected.some(c => c.by === 'auto' && c.kind === 'plate'));
  // now: the reader's box is covered by the app, and the gate tests that box
  assert.ok(X.fullyCovered(readBox, covers.filter(c => c.by === 'auto')), "the reader's box is under the app's cover");
  assert.deepEqual(F.photoGate('TST1234', covers, read), { in: true, why: '', on: 'box' });
  // fail closed: covers that leave the reader's box bare keep the photo out, whatever else is covered
  assert.deepEqual(F.photoGate('TST1234', detected, read), { in: false, why: 'plate', on: 'box' });
  const half = X.planCovers(found, W, H, { rider: [X.toNorm({ x1: 540, y1: 600, x2: 800, y2: 860 }, W, H)] });
  assert.deepEqual(F.photoGate('TST1234', half, read), { in: false, why: 'plate', on: 'box' }, 'half the plate under a cover is not covered');
  // a cover of the rider's own over all of it puts it back; one elsewhere does not
  const mine = X.planCovers(found, W, H, { rider: [X.toNorm({ x1: 540, y1: 600, x2: 1060, y2: 860 }, W, H)] });
  assert.deepEqual(F.photoGate('TST1234', mine, read), { in: true, why: '', byRider: true, on: 'box' });
  const aside = X.planCovers(found, W, H, { rider: [X.toNorm({ x1: 0, y1: 0, x2: 200, y2: 200 }, W, H)] });
  assert.deepEqual(F.photoGate('TST1234', aside, read), { in: false, why: 'plate', on: 'box' });
  // case and spacing do not make another plate; a plate read only now (none stored) is tested the same way
  assert.equal(F.photoGate('tst 1234', covers, read).on, 'box');
  assert.deepEqual(F.photoGate('', covers, read), { in: true, why: '', on: 'box' });
});

test('a photo whose plate cover the app cannot check is out, with the reason; two ways back, both by the rider now', () => {
  const X = require('../../lib/redact.js'), W = 1000, H = 800;
  const plate = { x1: 10, y1: 10, x2: 50, y2: 30, kind: 'plate', by: 'auto' }, face = { x1: 60, y1: 10, x2: 80, y2: 40, kind: 'face', by: 'auto' };
  const mine = { x1: 0, y1: 0, x2: 20, y2: 20, kind: 'rider', by: 'rider' }, mixed = { ...plate, kind: 'mixed' };
  const out = on => ({ in: false, why: 'unchecked', on, note: F.GATE_WHY[on] });
  // (a) no plate read when it was taken, none now, and the detectors found nothing: out, with the reason (was: in, silently)
  assert.deepEqual(F.photoGate('', [], { plate: '', box: null }), out('none'));
  assert.deepEqual(F.photoGate('  ', [face], null), out('none'));
  assert.equal(F.GATE_WHY.none, 'The app read no plate in this photo, when it was taken or now, so it could not check that a cover lies on the plate.');
  // (b) read before, not found now: a plate cover of the detectors' (another car's, say) or a cover kept from before
  // is not enough (was: in)
  for (const cs of [[plate, face], [mixed], [face, mine], [face], []]) assert.deepEqual(F.photoGate('TST1234', cs, null), out('unread'), JSON.stringify(cs));
  assert.deepEqual(F.photoGate('TST1234', [plate], { plate: '', box: null }), out('unread'));
  assert.equal(F.GATE_WHY.unread, 'The plate reader did not find the plate again in this photo, so the app could not check that a cover lies on it.');
  // the reader read the plate but gave no place for it; or read another plate now (that plate's box is covered, but
  // never counts for this car)
  assert.deepEqual(F.photoGate('TST1234', [plate], { plate: 'TST1234', box: null }), out('nobox'));
  assert.deepEqual(F.photoGate('', [face], { plate: 'TST1234', box: null }), out('nobox'), 'a plate read only now, with no place');
  const readOther = { x1: 100, y1: 100, x2: 160, y2: 130, kind: 'plate', by: 'auto' };
  assert.deepEqual(F.photoGate('TST1234', [readOther, plate, face], { plate: 'TST9999', box: { x1: 110, y1: 105, x2: 150, y2: 125 } }), out('other'));
  // the gate.cjs cases of the review: a rider's cover on a face kept from before, another car's plate covered: out
  const onFace = X.planCovers({ plates: [], faces: [] }, W, H, { rider: [[0.9, 0.05, 0.98, 0.15]] });
  assert.equal(F.photoGate('TST1234', onFace, { plate: '', box: null }).in, false);
  const otherCar = X.planCovers({ plates: [{ x1: 10, y1: 10, x2: 60, y2: 30, score: 0.9, kind: 'plate' }], faces: [] }, W, H, {});
  assert.equal(F.photoGate('TST1234', otherCar, { plate: '', box: null }).in, false);
  // way back 1: a cover drawn on that photo now; way back 2: "No plate shows in this photo". Each says how it went in.
  const drawnBig = { x1: 400, y1: 500, x2: 480, y2: 540 }; // 80 x 40 px on a 1000 px wide photo: plate-sized
  assert.deepEqual(F.photoGate('TST1234', [face, mine], null, { drawn: [drawnBig], W }), { in: true, why: '', on: 'unread', byRider: true, note: `${F.GATE_WHY.unread} It is in because you drew a cover on it now: check that the plate is under it.` });
  // the red team's case (2026-12-22): a 12 px cover in a corner put the photo back in; a cover must be plate-sized
  const tap = X.dragRect(990, 790, 990, 790, W, H);
  assert.deepEqual(F.photoGate('TST1234', [face, mine], null, { drawn: [tap], W }), { in: false, why: 'unchecked', on: 'unread', note: `${F.GATE_WHY.unread} ${F.SMALL_COVER}` });
  assert.equal(F.photoGate('TST1234', [face], null, { drawn: [{ x1: 0, y1: 0, x2: 19, y2: 300 }, tap], W }).in, false, 'a sliver 19 px wide (under 2% of 1000) neither');
  assert.equal(F.photoGate('TST1234', [face], null, { drawn: [tap, drawnBig], W }).in, true, 'one plate-sized cover among them is enough');
  assert.equal(F.photoGate('TST1234', [face], null, { drawn: true }).in, false, 'a bare "drew something" no longer counts');
  assert.equal(F.photoGate('TST1234', [face], null, { drawn: [drawnBig] }).in, false, 'no picture width: not counted (fail closed)');
  // "No plate shows" stays, and its line says plainly that the reader did not check this photo's plate
  assert.deepEqual(F.photoGate('', [], null, { noPlate: true }), { in: true, why: '', on: 'none', noPlate: true, note: `${F.GATE_WHY.none} It is in because you said no plate shows in it. ${F.NOT_CHECKED}` });
  assert.equal(F.NOT_CHECKED, 'The plate reader did not check this photo\'s plate: before you share, look again that no plate shows.');
  assert.equal(F.photoGate('TST1234', [readOther], { plate: 'TST9999', box: { x1: 110, y1: 105, x2: 150, y2: 125 } }, { noPlate: true }).in, true);
  // neither way back applies where the reader placed the plate: only a cover over all of its box
  const box = { x1: 300, y1: 300, x2: 400, y2: 340 };
  assert.deepEqual(F.photoGate('TST1234', [face], { plate: 'TST1234', box }, { drawn: [drawnBig], W, noPlate: true }), { in: false, why: 'plate', on: 'box' });
  // how it went in, for the record's lines
  assert.equal(F.handOf({ in: true, on: 'unread', byRider: true }), 'cover'); assert.equal(F.handOf({ in: true, on: 'none', noPlate: true }), 'noplate');
  assert.equal(F.handOf({ in: true, on: 'box', byRider: true }), '', 'a cover checked over the reader\'s box is no hand line'); assert.equal(F.handOf({ in: false, why: 'unchecked', on: 'none' }), '');
  assert.equal(F.leftOutText('unchecked'), 'Left out: the app could not check that the plate in this photo is covered.');
  assert.equal(F.UNCHECKED_BACK, 'To put it back in, drag across the whole plate to cover it yourself (a cover smaller than a plate does not count), or, if no plate shows in it, tap "No plate shows in this photo".');
  // the record's own lines say it, in the picture and in the text
  const reads = { first: { plate: 'TST1234', sure: true }, second: { plate: 'TST1234', sure: true } }, r = readyReport(), e = ev(r, 27);
  const byHand = F.recordFacts(r, e, { reads, covers: { first: true, second: true }, hand: { first: 'cover', second: 'noplate' } });
  assert.equal(byHand.coverNote, 'The app could not check the plate cover in the first photo: the person who made it covered the plate by hand. The app could not check the plate cover in the second photo: the person who made it says no plate shows in the second photo.');
  const T = require('../../lib/record.js'); assert.ok(T.textLines(byHand).split('\n').includes(byHand.coverNote));
  const unchecked = F.recordFacts(r, e, { reads, covers: { first: true, second: false }, why: { first: '', second: 'unchecked' } });
  assert.equal(unchecked.coverNote, 'The second photo is left out: the app could not check that its plate is covered.');
  assert.ok(unchecked.reasons.some(x => x.code === 'photo-left-out' && x.level === 'minor'));
});

test('the reader\'s box, kept inside the picture it was read on; anything else is no box', () => {
  assert.deepEqual(F.readBoxOf({ plate: 'TST1234', box: { x1: 10.5, y1: 20, x2: 90, y2: 50, score: 0.9 } }, 100, 100), { x1: 10.5, y1: 20, x2: 90, y2: 50 });
  assert.deepEqual(F.readBoxOf({ box: { x1: -30, y1: 80, x2: 60, y2: 130 } }, 100, 100), { x1: 0, y1: 80, x2: 60, y2: 100 }, 'a widened box is cut to the picture');
  assert.deepEqual(F.readBoxOf({ box: { x1: 60, y1: 50, x2: 20, y2: 10 } }, 100, 100), { x1: 20, y1: 10, x2: 60, y2: 50 }, 'corners in any order');
  for (const res of [null, {}, { box: null }, { box: { x1: 'a', y1: 0, x2: 5, y2: 5 } }, { box: { x1: 120, y1: 10, x2: 150, y2: 20 } }, { box: { x1: 10, y1: 10, x2: 11, y2: 40 } }]) assert.equal(F.readBoxOf(res, 100, 100), null, JSON.stringify(res));
  assert.equal(F.readBoxOf({ box: { x1: 1, y1: 1, x2: 5, y2: 5 } }, 0, 100), null);
});

test('a photo left out of the record is said in its place and by the grade, per photo', () => {
  assert.equal(F.leftOutText('plate'), 'Left out: the app read a plate in this photo but could not find it to cover.');
  assert.match(F.PLATE_BACK, /a cover of your own puts the photo back in/);
  // the record says which photo is out and why; one out is minor, both out is major
  const reads = { first: { plate: 'TST1234', sure: true }, second: { plate: 'TST1234', sure: true } };
  const r = readyReport(), e = ev(r, 27);
  const one = F.recordFacts(r, e, { reads, covers: { first: true, second: false }, why: { first: '', second: 'plate' } });
  assert.equal(one.coverNote, 'The second photo is left out: the app read a plate in it but could not find it to cover.');
  assert.ok(one.reasons.some(x => x.code === 'photo-left-out' && x.level === 'minor' && /The second photo is left out/.test(x.text)), JSON.stringify(one.reasons));
  assert.equal(one.grade, 'fair'); assert.match(one.shows, /\(the photo itself stays on the phone\)\.$/);
  const both = F.recordFacts(r, e, { reads, covers: { first: false, second: false }, why: { first: 'plate', second: 'plate' } });
  assert.equal(both.grade, 'weak'); assert.ok(both.reasons.some(x => x.code === 'photos-left-out' && x.level === 'major' && !/could not be covered on this phone/.test(x.text)));
  assert.match(both.footer, /It holds no photo\.$/); assert.doesNotMatch(both.coverNote, /could not be covered on this phone/);
  // a photo that was never kept is said in its place and by the grade, not as a covering failure
  const kept = F.recordFacts(r, e, { reads, firstPhoto: false, covers: { first: false, second: true }, why: { first: 'nophoto', second: '' } });
  assert.equal(kept.coverNote, ''); assert.ok(kept.reasons.some(x => x.code === 'first-photo-missing'));
});

test('a rider who never got a 311 number is never told to compare with one, and every step still works', () => {
  const yours = /your 311 number|Look up your 311|with your 311/i;
  const one = report({ ref: '' }); checked(one, [row()], 26);
  assert.doesNotMatch(text(ev(one, 27)), yours); assert.equal(ev(one, 27).id, 'need-photo');
  const two = report({ ref: '' }); checked(two, [otherRow(), row()], 26);
  const e2 = ev(two, 27); assert.equal(e2.id, 'ambiguous'); assert.doesNotMatch(text(e2), yours);
  assert.match(text(e2), /There is no 311 number on this report: compare the time, address and type below with what you sent, and pick one only if you are sure\. If none is yours, pick none of them\./);
  const never = report({ ref: '' }); checked(never, [], 21); checked(never, [], 45); checked(never, [], 73);
  const en = ev(never, 74); assert.equal(en.id, 'not-found'); assert.doesNotMatch(text(en), yours); assert.match(text(en), /With no 311 number on this report the app cannot tell which\. If 311 texts you a number/);
  const nogps = ev(report({ ref: '', lat: null, lon: null }), 27); assert.equal(nogps.id, 'no-point'); assert.doesNotMatch(text(nogps), yours);
  const wait = ev(report({ ref: '' }), 3); assert.doesNotMatch(text(wait), yours); assert.match(text(wait), /If 311 texts you a number, paste it in the 311 number box above/);
  // with a number, the status page is still where to compare
  assert.match(text(ev(report(), 27, {})) + text((r => { checked(r, [otherRow(), row()], 26); return ev(r, 27); })(report())), /Look up your 311 number on 311's status page/);
  // the record works without one
  const rec = report({ ref: '' }); checked(rec, [row()], 26); rec.rechecks = [look()];
  const er = ev(rec, 27); assert.equal(er.id, 'ready'); assert.equal(F.recordFacts(rec, er, { withRef: true }).ref, '');
});

test('a wrong pick can be taken back: the candidates come back, and the next look keeps them open', () => {
  const two = report(); checked(two, [otherRow(), row()], 26);
  assert.equal(F.unchoose(two), false, 'nothing picked: nothing to take back');
  F.choose(two, '61234601'); assert.equal(ev(two, 27).match.kind, 'rider');
  assert.equal(F.unchoose(two), true); assert.equal(two.city, undefined); assert.equal(two.follow.pick, undefined);
  assert.equal(ev(two, 27).id, 'ambiguous'); assert.equal(two.follow.cands.length, 2);
  checked(two, [otherRow(), row()], 50); assert.equal(two.city, undefined, 'a later look does not bring the old pick back');
  const one = report(); checked(one, [row()], 26); F.choose(one, '61234567'); F.unchoose(one);
  assert.equal(one.city.match, 'time-place', 'one candidate: back to a possible match'); assert.match(text(ev(one, 27)), /Possible match, not confirmed/);
  const sr = report({ city: { ...row(), key: '1', match: 'sr' } }); assert.equal(F.unchoose(sr), true, '"Not mine" works on a row an older version found by number'); assert.equal(sr.city, undefined);
});

test('same car: an unreadable second plate is said, never silent; a different plate makes no record', () => {
  const un = ev(readyReport({ plate: '' }), 27);
  assert.equal(un.id, 'ready'); assert.match(un.headline, /a photo 23 minutes later shows a car still parked at the same spot \(its plate could not be read in that photo\)\.$/);
  const nofirst = report({ plate: '' }); checked(nofirst, [row()], 26); nofirst.rechecks = [look()];
  assert.match(ev(nofirst, 27).headline, /\(the first photo has no plate to compare\)/);
  const other = ev(readyReport({ plate: 'TST9999' }), 27);
  assert.equal(other.id, 'other-plate'); assert.match(text(other), /the app read a different plate in it\. It may be another car or a misread/);
});

test('the same spot: accuracies added, 15 to 50 m; no GPS means the app cannot say', () => {
  assert.equal(F.spotLimit(3, 4), 15); assert.equal(F.spotLimit(8, 6), 15); assert.equal(F.spotLimit(12, 20), 32); assert.equal(F.spotLimit(40, 40), 50);
  assert.equal(F.spotLimit(null, null), 50); assert.equal(F.spotLimit(5, null), 30);
  const near = (dLat, acc) => readyReport({ lat: SPOT.lat + dLat, lon: SPOT.lon, acc });
  assert.equal(ev(near(0.00012, 6), 27).id, 'ready', '13 m with ±8 and ±6 m: within 15');
  const e = ev(near(0.00025, 6), 27); assert.equal(e.id, 'elsewhere', '28 m with ±8 and ±6 m is not the same spot');
  assert.match(text(e), /was taken 28 m from where you reported the car; the same spot means within 15 m with these GPS readings\./);
  assert.equal(ev(near(0.00025, 25), 27).id, 'ready', '28 m with ±8 and ±25 m: within 33');
  assert.equal(ev(near(0.0005, 60), 27).id, 'elsewhere', '56 m: over the 50 m cap whatever the accuracy');
  const nogps = ev(readyReport({ lat: null, lon: null }), 27);
  assert.equal(nogps.id, 'elsewhere'); assert.match(text(nogps), /has no location, so the app cannot say it shows the same spot\./);
  assert.equal(ev(report({ lat: null, lon: null }), 27).id, 'no-point');
});

test('too long after the closing: over 3 hours the car could have come back', () => {
  const e = ev(readyReport({ at: '2026-11-20T19:00:00.000Z', phoneAt: '2026-11-20T19:00:00.000Z', exifAt: '' }), 30);
  assert.equal(e.id, 'late'); assert.match(text(e), /taken 3 hours 19 minutes after the closing\. It shows the spot then, not at the closing/);
});

test('"It\'s gone" is kept and counted: after the closing it agrees; gone then there is not a record', () => {
  const gone = readyReport({ seen: 'gone', plate: '', photo: '' });
  let e = ev(gone, 27); assert.equal(e.id, 'gone-after'); assert.equal(e.tone, 'ok');
  assert.match(text(e), /You looked Fri Nov 20, 11:04 AM, 23 minutes after the closing, and the car was gone\. A record is made only from a photo of the car still there after the closing, so there is none to make\./);
  assert.doesNotMatch(text(e), /against the city's closing/, 'a car gone later is not measured against what the closing said');
  assert.doesNotMatch(text(e), /agrees/, 'a car gone later says nothing about what police saw on arrival');
  const back = readyReport({ seen: 'gone', plate: '' }); back.rechecks.push(look({ at: '2026-11-20T16:40:00.000Z' }));
  e = ev(back, 27); assert.equal(e.id, 'came-back'); assert.match(text(e), /It may have left and come back, so the app makes no record\./);
  const thenGone = readyReport(); thenGone.rechecks.push(look({ at: '2026-11-20T16:40:00.000Z', seen: 'gone', plate: '' }));
  assert.equal(ev(thenGone, 27).id, 'ready', 'there, then gone later: the car stayed past the closing, then left');
  const unsure = readyReport({ seen: 'unsure' }); assert.equal(ev(unsure, 27).id, 'unsure-seen');
  // "it's gone" or "can't tell" tapped 220 m away (at home, say) is not a look at the spot
  const goneAway = readyReport({ seen: 'gone', plate: '', lat: SPOT.lat + 0.002 }); assert.equal(ev(goneAway, 27).id, 'need-photo');
  const awayThenThere = readyReport({ seen: 'gone', plate: '', lat: SPOT.lat + 0.002 }); awayThenThere.rechecks.push(look({ at: '2026-11-20T16:40:00.000Z' }));
  assert.equal(ev(awayThenThere, 27).id, 'ready', 'a "gone" from elsewhere does not break a later photo at the spot');
  assert.equal(ev(readyReport({ seen: 'unsure', lat: SPOT.lat + 0.002 }), 27).id, 'need-photo');
  // looks saved before "seen" existed came from "Still there? Take a photo"
  assert.equal(F.seenOf({ at: 'x', photo: 'id#k1' }), 'there'); assert.equal(F.seenOf({ at: 'x' }), 'unsure');
});

test('the rider says 311 told them it is closed: marked as theirs, a draft, replaced by the city\'s time with a note', () => {
  const r = report(); F.riderClosed(r, '2026-11-20T10:35', "NYPD responded and observed no criminal violation upon their arrival.", null, after(1));
  assert.equal(r.follow.riderClosed.result, 'Police saw no criminal violation');
  r.rechecks = [look()];
  let e = ev(r, 1.5);
  assert.equal(e.id, 'ready'); assert.equal(e.draft, true); assert.deepEqual(e.actions, ['record', 'check'], "a draft can still look for the city's closing");
  assert.match(text(e), /You entered that 311 said it was closed Fri Nov 20, 10:35 AM as "observed no criminal violation upon their arrival"\. The city has not published its closing yet, so anything made from this is a draft\./);
  assert.match(e.headline, /^Draft: the rider says 311 reported this complaint closed as "observed no criminal violation upon their arrival"\. The closing does not say the car had gone; a photo 29 minutes later shows the car still parked at the spot\. The city has not published the closing yet\.$/);
  checked(r, [row()], 26); e = ev(r, 27);
  assert.equal(e.closing.src, 'city'); assert.equal(e.draft, false);
  assert.match(text(e), /You entered Fri Nov 20, 10:35 AM from 311's message; the city's record says Fri Nov 20, 10:41 AM, 6 minutes later\. The city's time is used\./);
  const close = report(); F.riderClosed(close, '2026-11-20T10:39', '', 'Police saw no criminal violation'); checked(close, [row()], 26);
  assert.equal(F.closingOf(close).note, undefined, 'within 5 minutes: no note');
  // no words pasted: the rider's choice from the app's list is said as their choice, never quoted as 311's words
  const bare = report(); F.riderClosed(bare, '2026-11-20T10:35', '', 'Police saw no criminal violation', after(1)); bare.rechecks = [look()];
  const eb = ev(bare, 1.5); assert.equal(eb.id, 'ready');
  assert.match(text(eb), /You entered that 311 said it was closed Fri Nov 20, 10:35 AM \(chosen from the app's list: police saw no criminal violation; 311's words were not entered\)\./);
  assert.equal(eb.headline, "Draft: the rider says 311 reported this complaint closed (311's words were not entered). A photo 29 minutes later shows the car still parked at the spot. The city has not published the closing yet.");
  const fb = F.recordFacts(bare, eb, {});
  assert.equal(fb.words, "311's words were not entered; chosen from the app's list: police saw no criminal violation.");
  assert.match(fb.shows, /^Shows: a complaint closed Fri Nov 20, 10:35 AM by the rider's note of 311's message \(311's words not entered\), and a photo/);
  assert.equal(F.grade(bare, eb, {}).reasons.find(x => x.code === 'label').text, "The closing the rider noted (chosen from the app's list: police saw no criminal violation; 311's words were not entered) does not say the car had gone; the photo after the closing shows a car still parked at the spot.");
  assert.doesNotMatch(text(eb) + eb.headline + JSON.stringify(fb), /"police saw no criminal violation"|at odds/i);
  // the rider picked "Corrected, no ticket": that one is at odds with a car still parked
  const fixed = report(); F.riderClosed(fixed, '2026-11-20T10:35', '', 'Corrected, no ticket', after(1)); fixed.rechecks = [look()];
  assert.match(F.grade(fixed, ev(fixed, 1.5), {}).reasons.find(x => x.code === 'label').text, /^The closing the rider noted \(chosen from the app's list: corrected, no ticket; 311's words were not entered\) is at odds with a car still parked at the spot\.$/);
  // a note saved with an older label: the same record, said in today's label; written today's way when entered now
  const oldNote = report(); F.riderClosed(oldNote, '2026-11-20T10:35', '', 'Police saw no criminal violation', after(1)); oldNote.follow.riderClosed.result = 'Gone when police came'; oldNote.rechecks = [look()];
  const eo = ev(oldNote, 1.5); assert.equal(eo.id, 'ready'); assert.equal(eo.closing.label, 'Police saw no criminal violation');
  assert.match(text(eo), /chosen from the app's list: police saw no criminal violation;/); assert.equal(oldNote.follow.riderClosed.result, 'Gone when police came', 'not rewritten by reading');
  const enteredOld = report(); F.riderClosed(enteredOld, '2026-11-20T10:35', '', 'Moved along, no ticket'); assert.equal(enteredOld.follow.riderClosed.result, 'Corrected, no ticket');
  assert.equal(F.riderClosed(report(), 'not a time'), false);
});

test('"311 told me it\'s closed" invents nothing: no time or nothing said is refused; words it cannot sort are "Other"', () => {
  const r = report();
  assert.equal(F.riderClosedWhy('', '', ''), 'time'); assert.equal(F.riderClosed(r, '', '', 'Police saw no criminal violation'), false);
  assert.equal(F.riderClosedWhy('2026-11-20T10:35', '', ''), 'kind', 'only a time');
  assert.equal(F.riderClosed(r, '2026-11-20T10:35', '', ''), false); assert.equal(F.riderClosed(r, '2026-11-20T10:35', '   ', null), false);
  assert.equal((r.follow || {}).riderClosed, undefined, 'nothing saved');
  assert.equal(F.RIDER_CLOSED_WHY.kind, "Choose what 311's message said, or paste its words.");
  // words the app cannot sort, nothing chosen: "Other", never the first entry of the list; no record from it
  const odd = report(); assert.equal(F.riderClosed(odd, '2026-11-20T10:35', 'Your service request has been updated.', '', after(1)), true);
  assert.equal(odd.follow.riderClosed.result, 'Other'); odd.rechecks = [look()];
  const eo = ev(odd, 1.5); assert.equal(eo.id, 'closed-unclear'); assert.equal(eo.record, false); assert.doesNotMatch(text(eo), /criminal violation/i);
  // a kind chosen with words it cannot sort: the kind; words it recognises: 311's words win over the list
  const both = report(); F.riderClosed(both, '2026-11-20T10:35', 'Your service request has been updated.', 'Police said no action needed');
  assert.equal(both.follow.riderClosed.result, 'Police said no action needed');
  const words = report(); F.riderClosed(words, '2026-11-20T10:35', WORDS.summons, '');
  assert.equal(words.follow.riderClosed.result, 'Ticketed');
});

test('offline: the last city record with the day it was looked at, and what cannot be done', () => {
  const r = readyReport(); const e = ev(r, 30, { online: false });
  assert.equal(e.offline, true); assert.equal(e.id, 'ready');
  assert.match(e.lines[0][1], /^Offline\. This is the city's data as checked Sat Nov 21\. Looking again needs a connection; photos and records still work\.$/);
  assert.match(ev(report(), 2, { online: false }).lines[0][1], /^Offline\. The city's data has not been looked at yet\./);
});

test('empty: no report sent yet; the summary says what the page will do', () => {
  const s = F.summaryLine([], { now: after(1) });
  assert.equal(s.empty, true); assert.match(s.text, /^No report has gone to 311 yet\. Once one has, this page follows it/);
  assert.equal(F.summaryLine([report({ status: 'logged' })], { now: after(1) }).empty, true);
});

test('summary counts both kinds of look after a closing: still there and gone', () => {
  // each on its own city row (two reports on one row count that closing once: see the test of shared rows)
  const a = readyReport(), b = readyReport({ seen: 'gone', plate: '' }, { unique_key: '61234568' }), c = readyReport({ seen: 'unsure' }, { unique_key: '61234569' });
  const far = readyReport({ lat: SPOT.lat + 0.002 }, { unique_key: '61234570' }); // 220 m away: not a look at this spot
  const s = F.summaryLine([a, b, c, far, report()], { now: after(27) });
  assert.equal(s.tally.looks.there, 1); assert.equal(s.tally.looks.gone, 1); assert.equal(s.tally.looks.unsure, 1);
  // a row found by time and place and not picked is a possible match, counted apart, and the line is not red
  assert.match(s.text, /^1 possible match \(a city row found by time and place, not yet picked as yours\): closed by NYPD with no ticket in the closing, and your photo after the closing shows a car still parked at the spot\. 3 re-checks within 3 hours after a closing: 1 still there, 1 gone, 1 could not tell\./);
  assert.equal(s.tally.ready, 0); assert.equal(s.tally.maybe, 1); assert.equal(s.tone, 'warn');
  assert.deepEqual(s.tally.looksNoTicket, { there: 1, gone: 1, unsure: 1 });
  // reports saved with the older labels count the same
  const old = [a, b, c].map(r => { const x = JSON.parse(JSON.stringify(r)); x.city.result = 'Gone when police came'; return x; });
  assert.deepEqual(F.summaryLine([...old, far], { now: after(27) }).tally.looksNoTicket, { there: 1, gone: 1, unsure: 1 });
  assert.match(F.summaryLine([a, readyReport({}, { unique_key: '61234571' })], { now: after(27) }).text, /^2 possible matches \(city rows found by time and place, not yet picked as yours\): closed by NYPD with no ticket in the closing, and your photo after each closing shows a car still parked at the spot\./);
  // picked by the rider: settled, said without doubt, in red
  const p1 = readyReport({}, { unique_key: '61234572' }), p2 = readyReport({}, { unique_key: '61234573' }); F.choose(p1, '61234572'); F.choose(p2, '61234573');
  const sp = F.summaryLine([p1, p2, a], { now: after(27) });
  assert.match(sp.text, /^2 reports closed by NYPD with no ticket in the closing, and your photo after each closing shows a car still parked at the spot\. 1 possible match \(a city row/); assert.equal(sp.tone, 'bad');
});

test('two of the rider\'s reports on one city row: both say so, neither is graded better than minor, the closing counts once', () => {
  // two reports from the same block in the same hour, and only one row published: both match it by time and place
  const a = readyReport(), b = readyReport({ plate: 'TST5678' }); b.plate = 'TST5678'; b.sentAt = '2026-11-20T15:05:00.000Z';
  const list = [a, b], ea = F.evaluate(a, { now: after(27), reports: list }), eb = F.evaluate(b, { now: after(27), reports: list });
  assert.equal(ea.id, 'ready'); assert.equal(eb.id, 'ready', 'both would make a record on their own');
  assert.equal(a.city.key, b.city.key);
  assert.ok(ea.lines.some(l => l[0] === 'warn' && l[1] === 'City row 61234567 is also the match of your report of Fri Nov 20, 10:05 AM, TST5678: one of them is not this complaint.'), text(ea));
  assert.ok(eb.lines.some(l => l[1] === 'City row 61234567 is also the match of your report of Fri Nov 20, 10:00 AM, TST1234: one of them is not this complaint.'), text(eb));
  assert.equal(ea.match.strong, false, 'no longer a strong match'); assert.ok(ea.lines.every(l => !/^Possible match/.test(l[1]) || l[0] === 'warn'));
  const ga = F.grade(a, ea); assert.ok(ga.reasons.some(x => x.code === 'match-shared' && x.level === 'minor')); assert.notEqual(ga.grade, 'strong');
  // the closing is counted once, and the record-ready report once
  const t = F.summaryLine(list, { now: after(27) }).tally;
  assert.equal(t.closed, 1); assert.equal(t.maybe + t.ready, 1); assert.equal(t.looks.there, 1); assert.equal(t.sent, 2);
  // without the other reports (no index), nothing is said: the check needs the list
  assert.ok(!text(F.evaluate(a, { now: after(27) })).includes('is also the match'));
  // both picked as "mine": the pick is no longer 'ok', and both still say so
  F.choose(a, '61234567'); F.choose(b, '61234567');
  const pa = F.evaluate(a, { now: after(27), reports: list }), gp = F.grade(a, pa);
  assert.equal(gp.reasons.find(x => x.code === 'match-rider').level, 'minor'); assert.ok(gp.reasons.some(x => x.code === 'match-shared')); assert.notEqual(gp.grade, 'strong');
  assert.match(text(pa), /City row 61234567 is also the match of your report of Fri Nov 20, 10:05 AM, TST5678/);
  // two reports, two rows: nothing is said, each closing counts
  const c = readyReport(), d = readyReport({ plate: 'TST5678' }, { unique_key: '61234599' }); d.plate = 'TST5678';
  const two = [c, d], ec = F.evaluate(c, { now: after(27), reports: two });
  assert.ok(!text(ec).includes('is also the match')); assert.deepEqual(ec.shared, []); assert.equal(ec.match.strong, true);
  assert.ok(!F.grade(c, ec).reasons.some(x => x.code === 'match-shared'));
  const t2 = F.summaryLine(two, { now: after(27) }).tally; assert.equal(t2.closed, 2); assert.equal(t2.maybe, 2);
});

test('due for a city check: nothing before 20 hours, then about once a day, at most 3 a visit, stopping when settled', () => {
  const r = report();
  assert.equal(F.nextCheckAt(r, after(1)), Date.parse(after(20)));
  assert.deepEqual(F.dueForCheck([r], after(19.9)), []);
  assert.deepEqual(F.dueForCheck([r], after(20)), [r]);
  checked(r, [], 21); assert.equal(F.nextCheckAt(r, after(22)), Date.parse(after(41)));
  assert.equal(F.nextCheckAt(report({ status: 'opened' }), after(30)), null, 'unconfirmed: not looked up');
  assert.equal(F.nextCheckAt(report({ status: 'logged' }), after(30)), null);
  assert.equal(F.nextCheckAt(report({ lat: null }), after(30)), null);
  assert.equal(F.nextCheckAt(report({ kind: 'idling' }), after(30)), null);
  assert.equal(F.nextCheckAt(report(), after(15 * 24)), null, 'stops after 14 days');
  // closed and confirmed by the rider: settled. Closed by time and place: looked at again until 72 hours on
  const picked = report(); checked(picked, [row()], 21); F.choose(picked, '61234567'); assert.equal(F.nextCheckAt(picked, after(50)), null);
  const auto = report(); checked(auto, [row()], 21); assert.equal(F.nextCheckAt(auto, after(50)), Date.parse(after(41)));
  checked(auto, [row()], 73); assert.equal(F.nextCheckAt(auto, after(80)), null);
  const many = Array.from({ length: 6 }, (_, i) => report({ sentAt: after(-i) }));
  const due = F.dueForCheck(many, after(30)); assert.equal(due.length, 3); assert.equal(due[0], many[5], 'longest waiting first');
  assert.match(decodeURIComponent(F.queryUrl(r)), /within_circle\(location,40\.72260,-73\.99820,150\)/);
  assert.doesNotMatch(decodeURIComponent(F.queryUrl(r)), /descriptor=/, 'any illegal-parking descriptor');
});

test('the grade: strong only with every reason met; each missing one is named', () => {
  const reads = { first: { plate: 'TST1234', sure: true }, second: { plate: 'TST1234', sure: true } };
  const r = readyReport(); let e = ev(r, 27), g = F.grade(r, e, { reads });
  // a match by time and place only is never settled: at most "fair" before the rider picks the row, and the line
  // says what would settle it
  assert.equal(g.grade, 'fair', JSON.stringify(g.reasons));
  assert.deepEqual(g.reasons.map(x => `${x.level}:${x.code}`), ['minor:match-only-close', 'ok:label', 'ok:spot-ok', 'ok:plate-both-sure', 'ok:time-exif', 'ok:clock-ok', 'ok:gap-close']);
  assert.equal(g.reasons[0].text, 'The only illegal-parking complaint the city logged within 150 m between 9:45 AM and 4:00 PM on Fri Nov 20, 3 minutes after the report and 3 m away. Matched by time and place only, so it may be someone else\'s complaint about the same place: it is settled when you compare it with your 311 number on 311\'s status page and tap "This one is mine".');
  const nr = report({ ref: '' }); checked(nr, [row()], 26); nr.rechecks = [look()];
  assert.match(F.grade(nr, ev(nr, 27), { reads }).reasons[0].text, /it is settled when you compare it with what you sent and tap "This one is mine"\.$/);
  for (const x of [F.recordFacts(r, e, { reads }), F.grade(r, e, { reads })]) assert.notEqual(x.grade, 'strong', 'not "strong" before the pick');
  // after the pick it may be strong
  F.choose(r, '61234567'); e = ev(r, 27); g = F.grade(r, e, { reads });
  assert.equal(g.grade, 'strong', JSON.stringify(g.reasons)); assert.equal(F.recordFacts(r, e, { reads }).grade, 'strong');
  assert.deepEqual(g.reasons.map(x => x.code), ['match-rider', 'label', 'spot-ok', 'plate-both-sure', 'time-exif', 'clock-ok', 'gap-close']);
  const codes = (over, extra = { reads }) => { const s = readyReport(over); F.choose(s, '61234567'); return F.grade(s, ev(s, 27), extra); };
  let x = codes({ clock: null }); assert.equal(x.grade, 'fair'); assert.ok(x.reasons.some(o => o.code === 'clock-unchecked' && o.level === 'minor'));
  x = codes({ clock: { offsetMs: 300e3, at: '2026-11-20T16:04:10.000Z' } }); assert.equal(x.grade, 'weak'); assert.match(x.reasons.find(o => o.code === 'clock-wrong').text, /the phone was 300 s fast/);
  x = codes({ timeSource: 'phone', exifAt: '' }); assert.ok(x.reasons.some(o => o.code === 'time-phone'));
  x = codes({ exifAt: '2026-11-20T15:54:00.000Z' }); assert.equal(x.grade, 'weak'); assert.match(x.reasons.find(o => o.code === 'time-exif-differs').text, /differ by 10 minutes/);
  x = codes({ acc: null }); assert.ok(x.reasons.some(o => o.code === 'gps-acc-unknown'));
  x = codes({}, { reads: { first: reads.first, second: { plate: '', sure: false } } }); assert.equal(x.grade, 'weak'); assert.ok(x.reasons.some(o => o.code === 'plate-unread-2'));
  x = codes({}, { reads: { first: reads.first, second: { plate: 'TST1234', sure: false } } }); assert.equal(x.grade, 'fair'); assert.match(x.reasons.find(o => o.code === 'plate-unsure').text, /in the second photo/);
  x = codes({ at: '2026-11-20T17:30:00.000Z', phoneAt: '2026-11-20T17:30:00.000Z', exifAt: '2026-11-20T17:30:00.000Z' }); assert.ok(x.reasons.some(o => o.code === 'gap-later' && /1 hour 49 minutes after the closing: long enough for the car to have left and come back/.test(o.text)));
  x = codes({}, { reads, firstPhoto: false }); assert.ok(x.reasons.some(o => o.code === 'first-photo-missing'));
  const far = report(); checked(far, [row({ created_date: '2026-11-20T11:20:00.000' })], 26); far.rechecks = [look({ at: '2026-11-20T16:20:00.000Z', phoneAt: '2026-11-20T16:20:05.000Z', exifAt: '2026-11-20T16:20:00.000Z' })];
  x = F.grade(far, ev(far, 27), { reads }); assert.ok(x.reasons.some(o => o.code === 'match-only-far' && /logged 1 hour 20 minutes after the report/.test(o.text)));
  const draft = report(); F.riderClosed(draft, '2026-11-20T10:41', '', 'Police saw no criminal violation'); draft.rechecks = [look()];
  x = F.grade(draft, ev(draft, 1.2), { reads }); assert.ok(x.reasons.some(o => o.code === 'closing-rider')); assert.ok(x.reasons.some(o => o.code === 'match-none' && o.level === 'major'));
});

test('the record\'s facts: order, the three lines, no plate, the 311 number only when switched on', () => {
  const reads = { first: { plate: 'TST1234', sure: true }, second: { plate: 'TST1234', sure: true } };
  const r = readyReport(); const e = ev(r, 27);
  const f = F.recordFacts(r, e, { reads });
  assert.equal(f.place, 'Broadway, Manhattan, between Spring St and Broome St', 'no house number');
  assert.equal(f.source, 'NYC Open Data, 311 Service Requests, unique key 61234567 (a possible match by time and place).');
  assert.equal(f.closed, 'NYPD closed it Fri Nov 20, 10:41 AM, 38 minutes after 311 logged it.');
  assert.match(f.words, /^"The New York City Police Department responded to the complaint and observed no criminal violation upon their arrival\./);
  assert.equal(f.plateLine, 'Same plate read in both photos (the plate is not printed here).');
  // the record never says everything is hidden: the app covered, and the rider checked only when they ticked
  assert.equal(f.footer, "Made on the rider's phone by TattleTale NYC. Plates and faces in it were covered by the app; the person who made it has not checked the covers, and no one else has.");
  assert.equal(F.recordFacts(r, e, { reads, checked: true }).footer, "Made on the rider's phone by TattleTale NYC. Plates and faces in it were covered by the app and checked by the person who made it; no one else has checked it.");
  assert.doesNotMatch(JSON.stringify(F.recordFacts(r, e, { reads, checked: true })), /hidden here|are covered\.|all hidden/i);
  assert.equal(f.shows, 'Shows: city row 61234567 closed by NYPD Fri Nov 20, 10:41 AM as "observed no criminal violation upon their arrival", and a photo 23 minutes later of a car still parked at the same spot, with the same plate read.');
  assert.equal(f.restsOn, "Rests on: the city's public row (NYC Open Data, 311 Service Requests, unique key 61234567); this phone's clock (checked against a server) and GPS; the app's plate read.");
  assert.equal(f.notShown, "Does not show: whether or when an officer came; whether the car left and came back between the closing and the photo; that the city row is the rider's own complaint (it was matched by time and place).");
  assert.equal(f.clockLine, 'Phone clock checked against a web server Fri Nov 20, 11:04 AM: 1 s apart or less.');
  assert.equal(f.standing, 'A closing time is when NYPD entered a result. The city does not publish whether or when an officer came.');
  assert.equal(f.ref, '');
  assert.equal(F.recordFacts(r, e, { reads, withRef: true }).ref, "Rider's 311 number: 311-12345678.");
  const all = JSON.stringify(F.recordFacts(r, e, { reads }));
  assert.doesNotMatch(all, /TST1234/); assert.doesNotMatch(all, /40\.722|73\.998/); assert.doesNotMatch(all, /311-12345678/);
  assert.equal(F.recordFacts(r, ev(report(), 27), {}), null, 'no record before the state allows one');
  F.choose(r, '61234567'); assert.match(F.recordFacts(r, ev(r, 27), { reads }).notShown, /the rider chose it after comparing/);
  const un = readyReport({ plate: '' }); assert.equal(F.recordFacts(un, ev(un, 27), {}).plateLine, 'The plate could not be read in the second photo.');
  assert.match(F.recordFacts(r, ev(r, 27), { reads, covers: { first: false, second: true } }).coverNote, /A photo is left out/);
  // text only: the grade is weak and says why, and "Shows" does not claim a photo the reader cannot see
  const t = F.recordFacts(r, ev(r, 27), { reads, covers: { first: false, second: false } });
  assert.equal(t.grade, 'weak'); assert.ok(t.reasons.some(x => x.code === 'photos-left-out' && x.level === 'major'));
  assert.match(t.shows, /and the facts of a photo 23 minutes later of a car still parked at the same spot, with the same plate read \(the photo itself stays on the phone\)\.$/);
});

test('context from the city\'s data: the precinct\'s closings and the closings entered in the same minute', () => {
  const c = F.closingOf(readyReport()) && readyReport().city;
  const u = decodeURIComponent(F.precinctQueryUrl(c, after(27)));
  assert.match(u, /police_precinct='Precinct 5'/); assert.match(u, /descriptor='Blocked Bike Lane'/); assert.match(u, /created_date>'2025-11-21T/);
  assert.match(u, /\$group=resolution_description,case\(/);
  // the bins count the seconds (TTReport.SECS_SQL, the study's formula): run as the server would on two wall-clock times
  const sel = new URL(F.precinctQueryUrl(c, after(27))).searchParams.get('$select'), cases = [...sel.matchAll(/(\(date_diff_d[^<>]+)<(\d+),'([^']+)'/g)];
  assert.deepEqual(cases.map(m => [m[1] === R.SECS_SQL, +m[2], m[3]]), [[true, 300, '0-4'], [true, 600, '5-9'], [true, 1800, '10-29'], [true, 3600, '30-59'], [true, 7200, '60-119'], [true, 10800, '120-179']]);
  assert.match(sel, /,true,'180\+'\) as bin,count\(\*\) as n$/);
  const at = s => { const [d, t] = s.split('T'), [y, mo, da] = d.split('-').map(Number), [h, mi, se] = t.split(':').map(Number); return { y, mo, da, h, mi, se }; };
  const secs = new Function('closed_date', 'created_date', 'date_trunc_ymd', 'date_diff_d', 'date_extract_hh', 'date_extract_mm', 'date_extract_ss', `return ${cases[0][1]};`);
  const binOf = (created, closed) => { const v = secs(at(closed), at(created), x => ({ ...x, h: 0, mi: 0, se: 0 }), (a, b) => (Date.UTC(a.y, a.mo - 1, a.da) - Date.UTC(b.y, b.mo - 1, b.da)) / 864e5, x => x.h, x => x.mi, x => x.se); return (cases.find(m => v < +m[2]) || [0, 0, 0, '180+'])[3]; };
  assert.equal(binOf('2026-11-20T10:00:50', '2026-11-20T10:05:10'), '0-4', '4 minutes 20 seconds is under 5 minutes');
  assert.equal(binOf('2026-11-20T10:00:01', '2026-11-20T10:30:00'), '10-29', '29 minutes 59 seconds');
  assert.equal(binOf('2026-11-20T10:00:00', '2026-11-20T10:30:00'), '30-59');
  assert.equal(binOf('2026-11-30T23:58:30', '2026-12-01T00:02:10'), '0-4', 'over a month end');
  assert.equal(binOf('2026-11-20T10:00:00', '2026-11-20T13:00:00'), '180+');
  const p = F.parsePrecinct([
    { resolution_description: WORDS.gone, bin: '0-4', n: '30' }, { resolution_description: WORDS.gone, bin: '30-59', n: '20' },
    { resolution_description: WORDS.summons, bin: '60-119', n: '40' }, { resolution_description: WORDS.noAction, bin: '10-29', n: '10' },
  ]);
  assert.deepEqual({ total: p.total, f5: p.f5, median: p.median }, { total: 100, f5: 30, median: '30-59' });
  // the city's words quoted word for word, never the app's labels; the middle value said plainly
  assert.equal(F.precinctSentence(p, c), 'In the last 12 months, the 5th Precinct closed 100 "Blocked Bike Lane" complaints: 30% within 5 minutes of 311 logging them, and the middle one took between 30 and 59 minutes; 50% closed as "observed no criminal violation upon their arrival", 40% as "issued a summons", 10% as "police action was not necessary". (NYC Open Data)');
  assert.doesNotMatch(F.precinctSentence(p, c), /gone when police came|police saw no|ticketed|half within/i);
  // the two wordings NYPD uses for "no criminal violation" are counted apart, as the city wrote them; no words is said as such
  const p2 = F.parsePrecinct([{ resolution_description: WORDS.gone, bin: '0-4', n: '6' }, { resolution_description: WORDS.noEvidence, bin: '0-4', n: '3' }, { resolution_description: '', bin: '180+', n: '1' }]);
  assert.equal(F.precinctSentence(p2, c), 'In the last 12 months, the 5th Precinct closed 10 "Blocked Bike Lane" complaints: 90% within 5 minutes of 311 logging them, and the middle one took under 5 minutes; 60% closed as "observed no criminal violation upon their arrival", 30% as "observed no evidence of a criminal violation at that time", 10% with no closing words. (NYC Open Data)');
  assert.match(F.precinctSentence(F.parsePrecinct([{ resolution_description: WORDS.summons, bin: '180+', n: '4' }]), c), /the middle one took 3 hours or more; 100% closed as "issued a summons"\./);
  const m = decodeURIComponent(F.sameMinuteQueryUrl(c));
  assert.match(m, /closed_date between '2026-11-20T10:40:00' and '2026-11-20T10:42:00'/);
  const s = F.parseSameMinute([
    { unique_key: '61234567', incident_address: '520 BROADWAY', latitude: '40.72262', longitude: '-73.99818' },
    { unique_key: '1', incident_address: '10 GREENE STREET', latitude: '40.72100', longitude: '-74.00300' },
    { unique_key: '2', incident_address: '10  GREENE STREET', latitude: '40.72100', longitude: '-74.00300' },
    { unique_key: '3', intersection_street_1: 'BOWERY', intersection_street_2: 'GRAND STREET', latitude: '40.71830', longitude: '-73.99360' },
  ], c);
  assert.deepEqual(s, { others: 3, addresses: 2, maxM: 617 });
  // every sentence carries how common it is (study table S19), so a shared minute does not read as unusual
  const BASE = "For comparison, of NYPD's closings with no ticket of the kinds of complaint this app sends, logged December 2025 to November 2026,";
  assert.equal(F.sameMinuteSentence(s), `NYPD's closing of this complaint was entered within 60 seconds of 3 other illegal-parking complaints in the same precinct, at 2 addresses up to 617 m from this one. ${BASE} about 15 in 100 had two or more others entered within 60 seconds in their precinct. (NYC Open Data)`);
  assert.equal(F.sameMinuteSentence({ others: 6, addresses: 6, maxM: 2140 }), `NYPD's closing of this complaint was entered within 60 seconds of 6 other illegal-parking complaints in the same precinct, at 6 addresses up to 2.1 km from this one. ${BASE} about 4 in 100 had four or more others entered within 60 seconds in their precinct. (NYC Open Data)`);
  assert.equal(F.sameMinuteSentence({ others: 1, addresses: 1, maxM: 80 }), `NYPD's closing of this complaint was entered within 60 seconds of 1 other illegal-parking complaint in the same precinct, at 1 address up to 80 m from this one. ${BASE} about 4 in 10 had at least one other entered within 60 seconds in their precinct. (NYC Open Data)`);
  assert.match(F.sameMinuteSentence({ others: 2, addresses: 2, maxM: 80 }), /about 15 in 100 had two or more others/);
  assert.match(F.sameMinuteSentence({ others: 4, addresses: 4, maxM: 80 }), /about 4 in 100 had four or more others/);
  assert.equal(F.sameMinuteSentence({ others: 0, addresses: 0, maxM: null }), `No other illegal-parking complaint in this precinct had its closing entered within 60 seconds of this one. ${BASE} about 6 in 10 had no other closing entered within 60 seconds in their precinct. (NYC Open Data)`);
  // the figures are S19's counts, and its four bins add up to its total
  const S = F.SAME_MINUTE; assert.deepEqual([S.of, S.none, S.one, S.twoThree, S.fourUp], [413606, 256934, 93395, 48349, 14928]);
  assert.equal(S.none + S.one + S.twoThree + S.fourUp, S.of);
  assert.doesNotMatch(F.sameMinuteSentence(s) + F.sameMinuteSentence({ others: 0 }), /officer|nobody came|did not come|unusual|suspicious/i);
  assert.equal(F.precinctQueryUrl({ precinct: "O'Brien", descriptor: 'x' }, after(1)).includes(encodeURIComponent("'O''Brien'")), true, 'quotes are escaped');
  assert.equal(F.parsePrecinct([]).total, 0); assert.equal(F.precinctSentence(F.parsePrecinct([]), c), '');
});

test('the offer of a second look: same spot, sent in the last day, not after a closing it cannot help', () => {
  const pos = { lat: SPOT.lat + 0.00005, lon: SPOT.lon, acc: 6 };
  const r = report({ sentAt: after(0) });
  let o = F.nearbyOffer([r], pos, after(2)); assert.equal(o.r, r); assert.equal(o.d, 6); assert.equal(o.agoMin, 120);
  assert.equal(F.offerLine(o), 'Broadway, between Spring St and Broome St: you reported a car here 2 hours ago. Still there?');
  assert.equal(F.nearbyOffer([r], { ...pos, lat: SPOT.lat + 0.0003 }, after(2)), null, '33 m away is not the same spot');
  assert.equal(F.nearbyOffer([r], { ...pos, acc: 80 }, after(2)), null, 'GPS too rough to say');
  assert.equal(F.nearbyOffer([r], pos, after(25)), null, 'over a day old');
  assert.equal(F.nearbyOffer([r], pos, after(0.2)), null, '12 minutes after sending: the rider is still standing there');
  assert.ok(F.nearbyOffer([r], pos, after(0.25)), '15 minutes after sending: offered');
  assert.equal(F.nearbyOffer([report({ status: 'logged' })], pos, after(2)), null);
  assert.equal(F.nearbyOffer([{ ...r, follow: { dismissed: after(1) } }], pos, after(2)), null, 'dismissed for this report');
  assert.equal(F.nearbyOffer([{ ...r, rechecks: [look({ at: after(1.8) })] }], pos, after(2)), null, 'just looked');
  assert.ok(F.nearbyOffer([{ ...r, rechecks: [look({ at: after(1) })] }], pos, after(2)), 'looked an hour ago: another look may be after the closing');
  const closedDone = report(); checked(closedDone, [row({ resolution_description: WORDS.summons })], 1);
  assert.equal(F.nearbyOffer([closedDone], pos, after(1.2)), null, 'ticketed: nothing to prove');
  const seen = report(); F.riderClosed(seen, '2026-11-20T10:41', '', 'Police saw no criminal violation'); seen.rechecks = [look()];
  assert.equal(F.nearbyOffer([seen], pos, after(1.2)), null, 'already seen after the closing');
  // what an early look usually is, and when a look is likelier to come after the closing (study table S18)
  assert.equal(F.AFTER_SEND, 'If you pass this spot again within a day, the app offers a quick photo. A look in the first hour usually comes before NYPD closes the complaint, which by itself makes no record; one 2 to 3 hours after sending is more likely to come after the closing. If NYPD closes it with no ticket, a photo taken after the closing can show whether the car was still there.');
  assert.doesNotMatch(F.AFTER_SEND + F.LOOK_NOW, /proof|as gone|nothing was there|officer|nobody came/);
  assert.equal(F.LOOK_NOW, 'The city\'s data shows NYPD\'s closing later (about a day, seen once, not measured). A photo, or "It\'s gone", from this spot now counts if it turns out to be after the closing and within 3 hours of it; one before the closing makes no record by itself. Of NYPD\'s closings with no ticket, 35% were entered within an hour of 311 logging the complaint, 57% within 2 hours and 69% within 3 (complaints logged December 2025 to November 2026).');
  assert.deepEqual([F.CLOSED_BY.of, F.CLOSED_BY.h1, F.CLOSED_BY.h2, F.CLOSED_BY.h3], [415651, 146627, 236343, 287344], 'S18 (the 2-hour count from the same rows)');
  // the offer says what a look now will usually be, while no closing is known; with one known it says nothing more
  assert.equal(F.offerNote(F.nearbyOffer([r], pos, after(0.25))), "Now is usually before NYPD's closing", '15 minutes');
  assert.equal(F.offerNote(F.nearbyOffer([r], pos, after(1.45))), "Now is usually before NYPD's closing", '87 minutes');
  assert.equal(F.offerNote(F.nearbyOffer([r], pos, after(1.5))), "Now is often after NYPD's closing", '90 minutes');
  assert.equal(F.offerNote(F.nearbyOffer([r], pos, after(3))), "Now is often after NYPD's closing", '3 hours');
  assert.equal(F.offerNote(F.nearbyOffer([r], pos, after(3.1))), '', 'after 3 hours a look is often too late to count: nothing said');
  const noted = report(); F.riderClosed(noted, '2026-11-20T10:41', '', 'Police saw no criminal violation');
  const oc = F.nearbyOffer([noted], pos, after(0.9)); assert.equal(oc.closing, true); assert.equal(F.offerNote(oc), '', 'a closing is known: no guess about it');
  assert.equal(F.nearbyOffer([r], pos, after(0.9)).closing, false);
  // a closing saved with an older label still allows the offer, as before
  const oldSeen = report(); F.riderClosed(oldSeen, '2026-11-20T10:41', '', 'x'); oldSeen.follow.riderClosed.result = 'Moved along, no ticket';
  assert.ok(F.nearbyOffer([oldSeen], pos, after(0.9)), 'an older label: offered after the closing');
});

test('a pooled row: no plate, photo, 311 number or exact place; the city key makes two riders\' rows one event', () => {
  const r = readyReport(); r.follow.record = { madeAt: after(27), reads: { first: { plate: 'TST1234', sure: true }, second: { plate: 'TST1234', sure: true } }, hashes: { record: 'a'.repeat(64), first: 'b'.repeat(64), second: 'c'.repeat(64) } };
  const row1 = F.poolRow(r, { now: after(27), appVersion: 'tt-v15' });
  assert.equal(row1.event, 'nyc-311/erm2-nwe9/61234567'); assert.equal(row1.city_key, '61234567'); assert.equal(row1.precinct, '5');
  assert.equal(row1.seen, 'there'); assert.equal(row1.seen_after_close_min, 23); assert.equal(row1.distance_band, '0-15 m'); assert.equal(row1.accuracy_band, '0-10 m');
  assert.equal(row1.same_plate, 'yes'); assert.equal(row1.match, 'time-place'); assert.equal(row1.candidates, 1); assert.equal(row1.grade, 'fair', 'a possible match is never strong');
  assert.equal(row1.clock_checked, 'yes'); assert.equal(row1.time_source, 'camera'); assert.equal(row1.sha256_photo2, 'c'.repeat(64)); assert.equal(row1.record_made, true);
  const flat = JSON.stringify(row1);
  for (const bad of ['TST1234', '311-12345678', '12345678', '40.7226', '-73.998', 'data:image', 'BROADWAY', 'Spring']) assert.ok(!flat.includes(bad), bad);
  // another rider whose report matched the same city row: same event
  const other = report({ id: 'other', plate: 'TST7777', ref: '' }); checked(other, [row()], 30); other.rechecks = [look({ plate: 'TST7777', seen: 'gone', at: '2026-11-20T16:30:00.000Z' })];
  const row2 = F.poolRow(other, { now: after(30) });
  assert.equal(row2.event, row1.event); assert.equal(row2.seen, 'gone'); assert.equal(row2.record_made, false); assert.equal(row2.grade, '');
  assert.equal(F.poolRow(report(), { now: after(27) }), null, 'no closing: no row');
  const noLook = report(); checked(noLook, [row()], 26); assert.equal(F.poolRow(noLook, { now: after(27) }), null, 'a closing but no look after it: no row');
  const csv = F.poolCSV([row1, row2]).split('\n');
  assert.equal(csv[0], F.POOL_COLS.join(',')); assert.equal(csv.length, 3);
  assert.match(csv[1], /there@23min\/0-15 m/); assert.match(csv[2], /gone@49min\/0-15 m/);
  assert.equal(F.distBand(null), 'unknown'); assert.equal(F.distBand(120), 'over 100 m'); assert.equal(F.accBand(25), '10-25 m');
});

test('times: the city\'s are New York wall-clock, the phone\'s UTC; minutes print plainly', () => {
  assert.equal(F.ms('2026-11-20T10:41:00'), Date.parse('2026-11-20T15:41:00Z'));
  assert.equal(F.ms('2026-07-20T10:41:00'), Date.parse('2026-07-20T14:41:00Z'), 'summer time');
  assert.equal(F.ms(SENT), Date.parse(SENT));
  assert.equal(F.fmtMin(0.4), 'under a minute'); assert.equal(F.fmtMin(1), '1 minute'); assert.equal(F.fmtMin(65), '1 hour 5 minutes'); assert.equal(F.fmtMin(600), '10 hours'); assert.equal(F.fmtMin(3000), '2 days');
  assert.equal(F.fmtAt('2026-11-20T10:41:00'), 'Fri Nov 20, 10:41 AM');
  assert.equal(F.clockWords({ offsetMs: -4200 }), 'the phone was 4 s slow');
});

// reports as the live release (tt-v14) saved them: r.city with match 'sr', 'nearest' or none, cityCheckedAt, and
// re-checks of { at, lat, lon, plate, thumb, photo } with no accuracy, no "seen", no clock
const v14 = (over = {}) => { const r = report({ ...over }); delete r.follow; return r; };
const oldLook = (over = {}) => ({ at: '2026-11-20T16:04:00.000Z', lat: 40.72265, lon: -73.99822, plate: 'TST1234', thumb: '', photo: 'x#k1', ...over });
const oldCity = (match, over = {}) => ({ ...R.cityRecord(row(over), match), ...(match ? {} : { match: undefined }) });

test('tt-v14 reports: a row found by 311 number is a possible match until the rider picks it; "nearest" is a possible match by an older version', () => {
  const sr = v14({ city: oldCity('sr'), cityCheckedAt: after(26), rechecks: [oldLook()], outcome: 'Police saw no criminal violation' });
  // the city's row key is never a 311 number: the rider never said this row is theirs, and the app does not say so
  let e = ev(sr, 27);
  assert.equal(e.match.kind, 'time-place'); assert.equal(e.match.sr, true); assert.equal(e.match.strong, false); assert.equal(e.title, 'Possible match: closed, and still there');
  assert.doesNotMatch(text(e), /you said this is yours/);
  assert.equal(e.lines[0][0], 'warn'); assert.equal(e.lines[0][1], "Possible match, not confirmed: city row 61234567, which an older version of the app found by looking up your 311 number as the city's row key. That key is not a 311 number, so it may be someone else's complaint, anywhere in the city.");
  const gs = F.grade(sr, e, {}).reasons[0]; assert.equal(gs.code, 'match-number'); assert.equal(gs.level, 'minor');
  assert.match(F.recordFacts(sr, e, {}).source, /\(found by an older version of the app by 311 number; not confirmed\)\.$/);
  // it is looked at again, like any possible match (the old release's look counts as one, 26 hours after sending)
  assert.equal(F.nextCheckAt(sr, after(30)), Date.parse(after(46)));
  // what the old release wrote into "What happened" from that row is not counted until the rider picks the row
  assert.equal(F.unsettledOutcome(sr), true); assert.equal(F.unsettledOutcome(report({ outcome: 'Ticketed' })), false);
  const again = JSON.parse(JSON.stringify(sr)); F.applyCheck(again, [], after(47));
  assert.equal(again.city, undefined, 'a new look that does not find it drops it'); assert.equal(again.follow.srOutcome, 'Police saw no criminal violation'); assert.equal(F.unsettledOutcome(again), true);
  const found = JSON.parse(JSON.stringify(sr)); F.applyCheck(found, [row()], after(47)); assert.equal(found.city.match, 'time-place'); assert.equal(F.unsettledOutcome(found), true);
  const notMine = JSON.parse(JSON.stringify(sr)); assert.equal(F.unchoose(notMine), true); assert.equal(notMine.city, undefined); assert.equal(F.unsettledOutcome(notMine), true);
  // the rider picks it: now it is theirs, and counted
  assert.equal(F.choose(sr, '61234567'), true); assert.equal(F.unsettledOutcome(sr), false);
  e = ev(sr, 27);
  assert.equal(e.match.kind, 'rider'); assert.equal(e.id, 'ready', 'old re-check, no accuracy: 6 m within the 50 m of two unknown accuracies');
  assert.match(text(e), /City row 61234567: you said this is yours\./);
  assert.equal(e.headline, 'NYPD closed this complaint as "observed no criminal violation upon their arrival". The closing does not say the car had gone; a photo 23 minutes later shows the car still parked at the spot.');
  const g = F.grade(sr, e, {}); assert.ok(g.reasons.some(x => x.code === 'gps-acc-unknown')); assert.ok(g.reasons.some(x => x.code === 'clock-unchecked')); assert.ok(g.reasons.some(x => x.code === 'time-phone'));
  assert.equal(F.nextCheckAt(sr, after(30)), null, 'closed and picked: settled');
  // tt-v14 kept the app's label of a closing, not the city's words: said so, never an empty quote or the label quoted
  // tt-v14 saved the label "Gone when police came": shown as today's label, the report itself left as it was
  const bare = v14({ city: { ...oldCity('sr'), result: 'Gone when police came' }, cityCheckedAt: after(26), rechecks: [oldLook()] }); delete bare.city.resolution; F.choose(bare, '61234567');
  const eb = ev(bare, 27); assert.equal(eb.id, 'ready'); assert.equal(eb.closing.label, 'Police saw no criminal violation'); assert.equal(bare.city.result, 'Gone when police came');
  assert.match(text(eb), /NYPD closed it Fri Nov 20, 10:41 AM, 38 minutes after 311 logged it \(the kind of closing that version recorded: police saw no criminal violation; the city's words were not kept by the older version of the app that looked it up\)\./);
  assert.equal(eb.headline, "NYPD closed this complaint (the city's words were not kept by the older version of the app that looked it up). A photo 23 minutes later shows the car still parked at the spot.");
  const fbare = F.recordFacts(bare, eb, {});
  assert.doesNotMatch(text(eb) + eb.headline + JSON.stringify(fbare), /as ""|gone when police came|at odds/i);
  assert.equal(fbare.reasons.find(x => x.code === 'label').text, "NYPD's closing (the kind of closing that version recorded: police saw no criminal violation; the city's words were not kept by the older version of the app that looked it up) does not say the car had gone; the photo after the closing shows a car still parked at the spot.");
  assert.equal(F.poolRow(bare, { now: after(27) }).closing_label, 'Police saw no criminal violation', 'the pooled row carries today\'s label');
  const oldMoved = v14({ city: { ...oldCity('sr'), result: 'Moved along, no ticket' }, cityCheckedAt: after(26), rechecks: [oldLook()] }); delete oldMoved.city.resolution; F.choose(oldMoved, '61234567');
  const em = ev(oldMoved, 27); assert.equal(em.id, 'ready'); assert.match(F.grade(oldMoved, em, {}).reasons.find(x => x.code === 'label').text, /corrected, no ticket; .+\) is at odds with a car still parked at the spot\.$/);
  for (const match of ['nearest', undefined]) {
    const n = v14({ city: oldCity(match), cityCheckedAt: after(26) }); e = ev(n, 27);
    assert.equal(e.match.kind, 'time-place', String(match)); assert.equal(e.match.n, null);
    assert.match(text(e), /Possible match, not confirmed: city row 61234567, the nearest illegal-parking complaint in time \(looked up by an older version of the app\)\./);
    assert.equal(e.id, 'need-photo');
    assert.equal(F.checksOf(n).length, 1, 'cityCheckedAt counts as one look'); assert.equal(F.checksOf(n)[0].legacy, true);
    F.applyCheck(n, [row()], after(30)); assert.equal(n.city.match, 'time-place', 'a new look replaces the old nearest-of-type match');
  }
  const none = v14({ cityCheckedAt: after(26) }); e = ev(none, 27); assert.equal(e.id, 'not-yet');
  const open = v14({ city: oldCity('sr', { closed_date: undefined, status: 'In Progress', resolution_description: undefined }), cityCheckedAt: after(22) });
  assert.equal(ev(open, 23).id, 'open');
  // an old re-check with a thumbnail but no full photo still counts as "still there"
  assert.equal(F.seenOf(oldLook({ photo: '', thumb: 'data:image/jpeg;base64,AA==' })), 'there');
});

test('tt-v14 reports in a saved copy made before tonight still import and read the same', () => {
  const B = require('../../lib/backup.js');
  const r = v14({ city: oldCity('sr'), cityCheckedAt: after(26), rechecks: [oldLook()] });
  const s = B.sanitize(JSON.parse(JSON.stringify(r)));
  assert.equal(s.city.match, 'sr'); assert.equal(s.rechecks[0].photo, 'x#k1'); assert.equal(s.follow, undefined);
  assert.equal(F.evaluate(s, { now: after(27) }).id, 'ready');
});

test('the app version the follow-up stamps on pooled rows is the service worker\'s (one bump, both places)', async () => {
  const fs = await import('node:fs'), path = await import('node:path'), url = await import('node:url');
  const APP = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
  const v = fs.readFileSync(path.join(APP, 'sw.js'), 'utf8').match(/const VERSION = '([^']+)'/)[1];
  const app = fs.readFileSync(path.join(APP, 'app.js'), 'utf8');
  assert.ok(app.includes(`appVersion: '${v}'`), `app.js passes appVersion '${v}' to TTFollowUI`);
  // the old path is gone: one way to the city's data, by time and place
  for (const dead of ['function cityLookup', 'function cityLines', 'function cityChip', 'function recheck(', 'srQueryUrl(']) assert.ok(!app.includes(dead), dead);
  const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8'), order = ['lib/report.js', 'lib/backup.js', 'lib/followup.js', 'lib/redact.js', 'lib/record.js', 'lib/followup-ui.js', 'app.js'];
  assert.deepEqual([...html.matchAll(/<script src="([^"?]+)/g)].map(m => m[1]).filter(f => order.includes(f)), order, 'each script loads after the ones it uses');
  const sw = fs.readFileSync(path.join(APP, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'redact-worker.js'"), 'the record worker is kept for offline use');
  assert.match(sw, /const FACE = 'models\/face-det\.onnx'/); assert.ok(new RegExp(sw.match(/const BIG = \/(.+)\/;/)[1]).test('/tattletale/models/face-det.onnx'), 'served from the models cache');
});

test('a saved copy (lib/backup.js) still imports a report with follow-up fields and new re-check fields', async () => {
  const B = require('../../lib/backup.js');
  const r = readyReport(); r.follow.record = { madeAt: after(27), covers: { first: [[0.1, 0.1, 0.2, 0.2]] } };
  const s = B.sanitize(JSON.parse(JSON.stringify(r)));
  assert.equal(s.rechecks[0].seen, 'there'); assert.equal(s.rechecks[0].clock.offsetMs, 800); assert.deepEqual(s.follow.record.covers.first, [[0.1, 0.1, 0.2, 0.2]]);
  assert.equal(F.evaluate(s, { now: after(27) }).id, 'ready');
});

// ---------- the red team's follow-up findings (2026-12-15), each with the probe that showed it ----------
const hoursOn = h => new Date(Date.parse(SENT) + h * 3600e3).toISOString();
// a city row logged `min` minutes after the text was opened (10:00:05 New York), at the report's spot
const rowAt = (min, over = {}) => { const t = new Date(Date.parse('2026-11-20T10:00:05.000Z') + min * 60e3).toISOString().slice(0, 19); return row({ created_date: t + '.000', closed_date: undefined, status: 'In Progress', resolution_description: undefined, resolution_action_updated_date: undefined, ...over }); };

test('a city row picked for one report is shown as taken on another, refused as a fresh pick, and can be moved', () => {
  // same place and hour, both rows published: each report is offered both rows
  const a = report({ id: 'tkA' }), b = report({ id: 'tkB', plate: 'TST5678', sentAt: '2026-11-20T15:05:00.000Z' }), list = [a, b];
  const X = row(), Y = row({ unique_key: '61234590', created_date: '2026-11-20T10:08:00.000' });
  checked(a, [X, Y], 26); checked(b, [X, Y], 26);
  assert.equal(ev(a, 27, { reports: list }).id, 'ambiguous'); assert.deepEqual(ev(b, 27, { reports: list }).taken, {});
  assert.equal(F.choose(a, '61234567', list), true);
  const eb = ev(b, 27, { reports: list });
  assert.equal(eb.id, 'ambiguous'); assert.deepEqual(Object.keys(eb.taken), ['61234567']); assert.equal(eb.taken['61234567'].id, 'tkA'); assert.equal(eb.taken['61234567'].movable, true);
  assert.ok(eb.lines.some(l => l[0] === 'warn' && l[1] === "City row 61234567 is picked for your report of Fri Nov 20, 10:00 AM, TST1234, so it is not offered here. Move it here only if it is this report's."), text(eb));
  // the same row cannot be picked for the second report
  assert.equal(F.choose(b, '61234567', list), false); assert.equal(b.city, undefined);
  assert.equal(F.takenBy(list, '61234567', 'tkB').id, 'tkA'); assert.equal(F.takenBy(list, '61234567', 'tkA'), null); assert.equal(F.takenBy(list, '61234590', 'tkB'), null);
  // unless the rider moves it: the first report's pick is taken back, the second holds the row
  const from = F.move(list, b, '61234567');
  assert.equal(from, a); assert.equal(a.city, undefined, 'the first report is asked again'); assert.equal(a.follow.pick, undefined);
  assert.equal(b.city.key, '61234567'); assert.equal(b.city.match, 'rider');
  assert.equal(Object.keys(ev(a, 27, { reports: list }).taken)[0], '61234567', 'and now it is taken on the first');
  assert.equal(F.move(list, b, '61234590'), null, 'a row nobody picked is not moved');
  assert.equal(F.choose(a, '61234590', list), true, 'the free row can be picked');
  // without the list the old call still works (saved data, older callers)
  const solo = report(); checked(solo, [X, Y], 26); assert.equal(F.choose(solo, '61234567'), true);
});

test('only one row published and one report picked it: the other report does not match it, and says who took it', () => {
  const a = readyReport(), b = readyReport({ plate: 'TST5678' }); a.id = 'onA'; b.id = 'onB'; b.plate = 'TST5678'; b.sentAt = '2026-11-20T15:02:00.000Z';
  F.choose(a, '61234567');
  for (const list of [[a, b], [b, a]]) {
    const eb = F.evaluate(b, { now: after(27), reports: list });
    assert.equal(eb.id, 'taken'); assert.equal(eb.title, 'The city row here is picked for another report'); assert.equal(eb.record, false); assert.equal(eb.closing, null);
    assert.deepEqual(eb.lines.map(l => l[1]), ['The app found one illegal-parking complaint within 150 m between 9:47 AM and 4:02 PM on Fri Nov 20, and no other.', "City row 61234567 is picked for your report of Fri Nov 20, 10:00 AM, TST1234, so it is not offered here. Move it here only if it is this report's."]);
    assert.ok(eb.actions.includes('pick')); assert.ok(!text(eb).includes('Possible match'));
    const ea = F.evaluate(a, { now: after(27), reports: list });
    // the report that picked the row does not say it is "also the match" of the one it was taken from; its grade
    // does not drop; and it shares the row with nobody, so "What happened" (and Stats' ticketed tile) can be filled in
    assert.equal(ea.id, 'ready'); assert.deepEqual(ea.shared, []); assert.ok(!text(ea).includes('also the match'), text(ea));
    assert.deepEqual(F.sharedOf(a, F.cityIndex(list)), []);
    const ga = F.grade(a, ea); assert.equal(ga.reasons.find(x => x.code === 'match-rider').level, 'ok'); assert.ok(!ga.reasons.some(x => x.code === 'match-shared'));
    // the closing is counted once, on the report that picked it, whichever comes first in the list
    const t = F.summaryLine(list, { now: after(27) }).tally;
    assert.equal(t.closed, 1); assert.equal(t.ready, 1); assert.equal(t.maybe, 0); assert.equal(t.taken, 1); assert.equal(t.looks.there, 1);
  }
  // alone (no list), the second report reads as before: the check needs the rider's other reports
  assert.equal(F.evaluate(b, { now: after(27) }).id, 'ready');
  // a row an old release found by 311 number is not a pick: it takes nothing from another report
  const old = readyReport(); old.id = 'onC'; old.city.match = 'sr';
  const eo = F.evaluate(b, { now: after(27), reports: [old, b] });
  assert.equal(eo.id, 'ready'); assert.deepEqual(eo.taken, {}); assert.equal(F.takenBy([old, b], '61234567', 'onB'), null);
});

test('filed late: the search runs to 6 hours after the rider said it was sent; without that time it runs as before', () => {
  const lateRow = rowAt(7 * 60 + 5, { unique_key: '61239001' }); // logged 7 hours 5 minutes after the text was opened
  // as before: opened at 10:00:05, nothing else known. The row is outside the 6 hours and never found
  const plain = report();
  assert.deepEqual(F.candidates([lateRow], plain), []);
  assert.match(decodeURIComponent(F.queryUrl(plain)), /created_date between '2026-11-20T09:45:05' and '2026-11-20T16:00:05'/);
  // a report saved by an earlier version has confirmedAt and no "said sent" time: exactly as before
  const saved = report({ confirmedAt: hoursOn(7) });
  assert.deepEqual(F.candidates([lateRow], saved), []); assert.equal(F.queryUrl(saved), F.queryUrl(plain));
  assert.deepEqual(F.windowOf(saved), F.windowOf(plain)); assert.equal(F.saidLater(saved), false);
  // "I sent it" tapped 7 hours after the text was opened: that time is kept, and only for a tap that confirms
  const r = report({ status: 'opened' });
  assert.equal(F.noteSaidSent(r, 'opened', hoursOn(7)).follow, undefined, 'still only opened: nothing is recorded');
  R.confirmSent(r); F.noteSaidSent(r, 'opened', hoursOn(7));
  assert.equal(r.follow.saidSentAt, hoursOn(7)); assert.equal(r.sentAt, SENT, 'the opening time does not move');
  F.noteSaidSent(r, 'texted', hoursOn(30)); assert.equal(r.follow.saidSentAt, hoursOn(7), 'a 311 number pasted later does not move it');
  assert.match(decodeURIComponent(F.queryUrl(r)), /created_date between '2026-11-20T09:45:05' and '2026-11-20T23:00:05'/);
  assert.match(F.queryUrl(r), /\$order=created_date&\$limit=50$/);
  assert.deepEqual(F.candidates([lateRow, rowAt(13 * 60 + 1, { unique_key: '61239002' }), rowAt(-16, { unique_key: '61239003' })], r).map(c => c.key), ['61239001'], 'to 6 hours after the later time, from 15 minutes before the earlier');
  checked(r, [lateRow], 30);
  const m = F.matchOf(r); assert.equal(r.city.key, '61239001'); assert.equal(m.strong, false, 'two times 7 hours apart: never a strong match');
  // the words say what the app knows: when the text was opened, and when the rider said it was sent
  assert.match(text(ev(r, 31)), /city row 61239001, the only illegal-parking complaint within 150 m between 9:45 AM and 11:00 PM on Fri Nov 20, logged 7 hours 5 minutes after you opened the text to 311, 3 m away\. It may be someone else's complaint about the same place\./);
  // not found: 72 hours count from the later time, and the sentence names both times and what is not known
  const n = report(); R.confirmSent(n); n.follow = { v: 1, saidSentAt: hoursOn(7) };
  checked(n, [], 21); checked(n, [], 45); checked(n, [], 73);
  assert.equal(ev(n, 74).id, 'not-yet', '73 hours after the opening is 66 after the rider said it was sent');
  checked(n, [], 80);
  const e = ev(n, 81); assert.equal(e.id, 'not-found');
  assert.match(e.lines[0][1], /the last 3 days after you told the app it was sent, holds no illegal-parking complaint of any kind within 150 m of here between Fri Nov 20, 10:00 AM, when you opened the text to 311, and 6 hours after Fri Nov 20, 5:00 PM, when you told the app it was sent\.$/);
  assert.match(e.lines[1][1], /^That can mean 311 did not file it as a service request or filed it at another place, or that it was not sent\. The app knows when you opened the text to 311 and when you told it the complaint was sent, not when 311 received it\. /);
  // a tap seconds after the opening changes no wording
  const quick = report(); quick.follow = { v: 1, saidSentAt: new Date(Date.parse(SENT) + 20e3).toISOString() }; checked(quick, [row()], 26);
  assert.equal(F.saidLater(quick), false); assert.match(text(ev(quick, 27)), /3 minutes after you sent it, 3 m away/); assert.equal(F.matchOf(quick).strong, true);
});

test('a "strong" possible match: the only row, after the text was opened, within 30 minutes and 60 m; it is never a tick and always says it may be someone else\'s', () => {
  const one = rows => { const r = report(); checked(r, rows, 26); return r; };
  // a stranger's complaint logged 5 minutes BEFORE the rider opened the text cannot be the rider's: no longer strong
  const before = one([rowAt(-5)]); assert.equal(before.city.key, '61234567'); assert.equal(F.matchOf(before).strong, false);
  assert.equal(F.matchOf(one([rowAt(3)])).strong, true); assert.equal(F.matchOf(one([rowAt(30)])).strong, true);
  assert.equal(F.matchOf(one([rowAt(31)])).strong, false); assert.equal(F.matchOf(one([rowAt(3, { latitude: '40.72330' })])).strong, false, '78 m away');
  // with a "said sent" time: 30 minutes after the later time, and only while the two times are within an hour
  const said = min => { const r = report(); r.follow = { v: 1, saidSentAt: new Date(Date.parse(SENT) + min * 60e3).toISOString() }; return r; };
  const s10 = said(10); checked(s10, [rowAt(35)], 26); assert.equal(F.matchOf(s10).strong, true, '25 minutes after the rider said it was sent');
  const s10b = said(10); checked(s10b, [rowAt(45)], 26); assert.equal(F.matchOf(s10b).strong, false);
  const s90 = said(90); checked(s90, [rowAt(95)], 26); assert.equal(F.matchOf(s90).strong, false, 'the two times are 90 minutes apart');
  // every match by time and place: a warning, not a tick, and it says whose it may be; the grade stays minor
  for (const r of [one([rowAt(3)]), before, one([rowAt(200)])]) {
    const e = ev(r, 27), line = e.lines.find(l => /^Possible match, not confirmed/.test(l[1]));
    assert.equal(line[0], 'warn'); assert.match(line[1], /It may be someone else's complaint about the same place\.$/);
    const g = F.grade(r, e).reasons[0]; assert.equal(g.level, 'minor'); assert.match(g.text, /Matched by time and place only, so it may be someone else's complaint about the same place: it is settled when/);
  }
  // an older version's match says it too; the rider's own pick does not
  const old = report({ city: { ...R.cityRecord(row(), 'nearest') }, cityCheckedAt: after(26) });
  assert.match(text(ev(old, 27)), /looked up by an older version of the app\)\. It may be someone else's complaint about the same place\./);
  const mine = one([rowAt(3)]); F.choose(mine, '61234567'); assert.doesNotMatch(text(ev(mine, 27)), /someone else/); assert.equal(F.grade(mine, ev(mine, 27)).reasons[0].level, 'ok');
});

test('a busy spot: 50 rows are asked for, the 20 nearest in time and place are kept, and a search that was cut off says so', () => {
  assert.equal(F.CITY.limit, 50); assert.equal(F.CITY.keep, 20);
  // 50 rows come back (the most the app asks for), one a minute from 100 minutes after the opening down to 51, then the rider's own
  const many = n => Array.from({ length: n }, (_, i) => rowAt(100 - i, { unique_key: String(61300000 + i) }));
  const r = report(); checked(r, [...many(49), rowAt(2, { unique_key: '61234567' })], 26);
  assert.equal(r.follow.capped, 50); assert.equal(r.follow.cands.length, 20); assert.equal(r.follow.more, 30); assert.equal(r.follow.checks[0].n, 50);
  assert.equal(r.follow.cands[0].key, '61234567', "the row nearest the send is kept, wherever the server put it");
  assert.deepEqual(r.follow.cands.slice(1).map(c => c.mins), Array.from({ length: 19 }, (_, i) => 52 + i), 'then the next nearest in time');
  const e = ev(r, 27); assert.equal(e.id, 'ambiguous');
  assert.ok(e.lines.some(l => l[0] === 'warn' && l[1] === "The city returned 50 complaints, the most the app asks for: there may be more complaints here than the app looked at, and yours may be one of them. 311's status page shows yours by its 311 number."), text(e));
  // exactly 50 may be all there are: never "there are more" as a fact; and the count is what the look found, not the 20 kept
  assert.doesNotMatch(text(e), /there are more complaints/i);
  assert.match(text(e), /The city logged at least 50 illegal-parking complaints within 150 m of here between 9:45 AM and 4:00 PM on Fri Nov 20\./);
  const noRef = report({ ref: '' }); checked(noRef, [...many(49), rowAt(2, { unique_key: '61234567' })], 26);
  assert.match(text(ev(noRef, 27)), /yours may be one of them\. If 311 texts you a number, paste it in the 311 number box/);
  // fewer than the limit, more than are kept: said too
  const some = report(); checked(some, many(25), 26);
  assert.equal(some.follow.capped, undefined); assert.equal(some.follow.more, 5);
  assert.match(text(ev(some, 27)), /The app lists the 20 complaints nearest in time and place; 5 more are not listed, and yours may be one of them\./);
  assert.match(text(ev(some, 27)), /The city logged 25 illegal-parking complaints within 150 m of here/, 'the number the look found, not the 20 kept');
  // a search that was cut off never yields a strong match, even with one row left in the window
  const cut = report(); checked(cut, [...Array.from({ length: 49 }, (_, i) => rowAt(-600 - i, { unique_key: String(61400000 + i) })), rowAt(3)], 26);
  assert.equal(cut.city.key, '61234567'); assert.equal(cut.follow.capped, 50); assert.equal(F.matchOf(cut).strong, false);
  assert.match(text(ev(cut, 27)), /there may be more complaints here than the app looked at/);
  // an ordinary look says nothing of the kind, and a later look that is not cut off clears the note
  checked(cut, [rowAt(3)], 50); assert.equal(cut.follow.capped, undefined); assert.equal(F.matchOf(cut).strong, true);
  assert.doesNotMatch(text(ev(cut, 51)), /more complaints here/);
});

test('no sentence says what 311 did or when the city will publish: every state of a report that is not in the data', () => {
  const said = [];
  const a = report(); said.push(text(ev(a, 3)), ev(a, 3).title, text(ev(a, 30)));
  checked(a, [], 21); said.push(text(ev(a, 22)), ev(a, 22).title);
  checked(a, [], 45); checked(a, [], 73); const e = ev(a, 74); said.push(text(e), e.title, F.summaryLine([a], { now: after(74) }).text);
  const o = report(); checked(o, [openRow()], 21); assert.equal(ev(o, 22).id, 'open'); said.push(text(ev(o, 22)), F.LOOK_NOW);
  // a draft record's own lines, with no city row matched
  const d = report(); F.riderClosed(d, '2026-11-20T10:35:00', WORDS.gone, '', after(1)); d.rechecks = [look()];
  const fd = F.recordFacts(d, ev(d, 2)); assert.equal(fd.logged, 'No city row is matched to this report yet.'); said.push(fd.logged, fd.source, fd.closed);
  for (const s of said) assert.doesNotMatch(s, /never published|did not publish|311 never|311 has not published|cannot be there|will be there|will appear|publishes complaints|\d+ to \d+ hours/i, s);
  // "about a day" is said only with "not measured" in the same sentence
  for (const s of said) for (const m of s.matchAll(/about a day/g)) assert.match(s.slice(m.index, m.index + 110), /measured/, s);
  assert.equal(e.id, 'not-found'); assert.equal(F.summaryLine([a], { now: after(74) }).tally.notFound, 1);
  assert.equal(F.neverPublished, undefined, 'the rule is named for what it knows'); assert.equal(typeof F.notFound, 'function');
});

test('one closing is counted once however two reports came to share the row: both matched automatically, both picked, or one of each', () => {
  const pair = () => { const a = readyReport(), b = readyReport({ plate: 'TST5678' }); a.id = 'cA'; b.id = 'cB'; b.plate = 'TST5678'; b.sentAt = '2026-11-20T15:05:00.000Z'; return [a, b]; };
  const tallyOf = list => F.summaryLine(list, { now: after(27) }).tally;
  // both matched automatically (only one row published)
  let [a, b] = pair(); let t = tallyOf([a, b]);
  assert.equal(t.closed, 1); assert.equal(t.maybe, 1); assert.equal(t.ready, 0); assert.deepEqual(t.looks, { there: 1, gone: 0, unsure: 0 }); assert.deepEqual(t.looksNoTicket, { there: 1, gone: 0, unsure: 0 });
  // both picked (data saved before a taken row was refused)
  [a, b] = pair(); F.choose(a, '61234567'); F.choose(b, '61234567'); t = tallyOf([a, b]);
  assert.equal(t.closed, 1); assert.equal(t.ready, 1); assert.equal(t.maybe, 0); assert.equal(t.looks.there, 1);
  // one picked, one automatic, in either order: counted as the picked one's, never as a second "possible match"
  [a, b] = pair(); F.choose(b, '61234567');
  for (const list of [[a, b], [b, a]]) { t = tallyOf(list); assert.equal(t.closed, 1); assert.equal(t.ready, 1); assert.equal(t.maybe, 0); assert.equal(t.looks.there, 1); assert.equal(t.sent, 2); }
});


// ---------- the second break-in (2026-12-22): what the first round of fixes left open ----------
test('a late "I sent it": within 12 hours of the opening it widens the search; later it does not, and the panel says so in one line', () => {
  assert.equal(F.SAID_MAX_H, 12);
  const said = h => { const r = report(); r.follow = { v: 1, saidSentAt: hoursOn(h) }; return r; };
  assert.equal(F.windowOf(said(11.9)).to, Date.parse(SENT) + 17.9 * 3600e3);
  // 3 days later, or 12 days later: the window is the opening's, and a stranger's row from the days between is never a candidate
  for (const h of [12.1, 72, 12 * 24]) {
    const r = said(h); assert.deepEqual(F.windowOf(r), F.windowOf(report())); assert.equal(F.queryUrl(r), F.queryUrl(report())); assert.equal(F.saidLater(r), false);
    assert.deepEqual(F.candidates([rowAt(28 * 60, { unique_key: '61239010' })], r), []);
  }
  const r = said(72); checked(r, [row()], 80);
  const lines = ev(r, 81).lines.map(l => l[1]);
  assert.ok(lines.includes('You told the app it was sent at Mon Nov 23, 10:00 AM, over 12 hours after you opened the text to 311: the search did not move.'), lines.join(' | '));
  assert.ok(!text(ev(said(7), 30)).includes('the search did not move'));
  // 12 days later the report does not wait for ever: looks at days 12 and 13 find nothing, and it is "not found"
  const old = said(12 * 24); checked(old, [], 12 * 24 + 1); checked(old, [], 13 * 24 + 1);
  const e = ev(old, 13 * 24 + 2); assert.equal(e.id, 'not-found'); assert.equal(F.nextCheckAt(old, after(13 * 24 + 2)) == null || e.id === 'not-found', true);
  assert.equal(F.summaryLine([old], { now: after(20 * 24) }).tally.waiting, 0);
  // 20 days later the app no longer looks by itself, and says so in place of "the app looks it up"
  const never = said(20 * 24), en = ev(never, 20 * 24 + 1);
  assert.equal(F.nextCheckAt(never, after(20 * 24 + 1)), null);
  assert.match(text(en), /the app no longer looks by itself 14 days after the opening: tap "Look in the city's data"\./); assert.doesNotMatch(text(en), /and the app looks it up/); assert.ok(en.actions.includes('check'));
});

test('a said-sent time earlier than the opening (the clock went back) is ignored: the two times are never swapped', () => {
  const r = report(); r.follow = { v: 1, saidSentAt: hoursOn(-2) };
  assert.deepEqual(F.windowOf(r), F.windowOf(report())); assert.equal(F.saidLater(r), false);
  checked(r, [], 21); checked(r, [], 45); checked(r, [], 73);
  const e = ev(r, 74); assert.equal(e.id, 'not-found');
  assert.match(e.lines[0][1], /in the 6 hours after you opened the text to 311\.$/); assert.doesNotMatch(text(e), /8:00 AM|told the app/);
});

test('a draft record for a report whose row another report picked says what is known, and the panel names the taken row', () => {
  const a = readyReport(), b = readyReport({ plate: 'TST5678' }); a.id = 'drA'; b.id = 'drB'; b.plate = 'TST5678';
  F.choose(a, '61234567'); F.riderClosed(b, '2026-11-20T10:41:00', WORDS.gone, '', after(1));
  const eb = F.evaluate(b, { now: after(27), reports: [a, b] });
  assert.equal(eb.id, 'ready'); assert.equal(eb.draft, true); assert.equal(eb.demoted, true);
  assert.ok(eb.lines.some(l => l[1] === "City row 61234567 is picked for your report of Fri Nov 20, 10:00 AM, TST1234, so it is not offered here. Move it here only if it is this report's."), text(eb));
  const f = F.recordFacts(b, eb);
  assert.equal(f.logged, "No city row is matched to this report: the one the app found is picked for another of the rider's reports."); assert.equal(f.source, '');
  assert.doesNotMatch(JSON.stringify(f), /311 has not published this complaint|61234567/);
});

test('"Save my records as a file" writes one city row once, by the tally\'s rule', () => {
  const pair = () => { const a = readyReport(), b = readyReport({ plate: 'TST5678' }); a.id = 'plA'; b.id = 'plB'; b.plate = 'TST5678'; return [a, b]; };
  const keys = list => F.poolRows(list, { now: after(27) }).map(x => x.city_key);
  let [a, b] = pair(); assert.deepEqual(keys([a, b]), ['61234567'], 'both matched automatically');
  [a, b] = pair(); F.choose(b, '61234567');
  for (const list of [[a, b], [b, a]]) { const rows = F.poolRows(list, { now: after(27) }); assert.deepEqual(rows.map(x => x.city_key), ['61234567']); assert.equal(rows[0].match, 'rider', 'the row is the picked report\'s'); }
  [a, b] = pair(); F.choose(a, '61234567'); F.choose(b, '61234567'); assert.deepEqual(keys([a, b]), ['61234567'], 'both picked (older saved data)');
  // a report whose row was taken, with its own typed-in closing, keeps a row of its own, without the city key
  [a, b] = pair(); F.choose(a, '61234567'); F.riderClosed(b, '2026-11-20T10:41:00', WORDS.gone, '', after(1));
  assert.deepEqual(keys([a, b]), ['61234567', '']);
  // two rows, two reports: both written; and one report alone reads as before
  const c = readyReport({}, { unique_key: '61234599' }); assert.deepEqual(keys([pair()[0], c]), ['61234567', '61234599']);
  assert.equal(F.poolRow(pair()[0], { now: after(27) }).city_key, '61234567');
});


// ---------- the update from the live release (2026-12-22): old data read wrongly, and a record that vanished ----------
test('a record made on a possible match does not vanish when another report picks that row: the panel says so, and the saved file keeps it', () => {
  const a = readyReport(), b = readyReport({ plate: 'TST5678' }); a.id = 'rvA'; b.id = 'rvB'; b.plate = 'TST5678';
  a.follow.record = { madeAt: after(27), grade: 'fair', hashes: { record: 'aa11', first: 'bb22', second: 'cc33' }, closing: { src: 'city', at: Date.parse('2026-11-20T15:41:00.000Z'), key: '61234567', match: 'time-place' } };
  const list = [a, b];
  assert.equal(F.recordNotice(a, F.evaluate(a, { now: after(28), reports: list })), '', 'while the report still makes the record, nothing is said here');
  assert.equal(F.choose(b, '61234567', list), true, "the other report's row was not a pick, so the pick is allowed");
  const ea = F.evaluate(a, { now: after(28), reports: list });
  assert.equal(ea.id, 'taken'); assert.equal(ea.record, false);
  assert.equal(F.recordNotice(a, ea), 'The record made Sat Nov 21, 1:00 PM is out of date: it rests on city row 61234567, which you picked for your report of Fri Nov 20, 10:00 AM, TST5678. Do not share it.');
  // "Save my records as a file": the picked report's row, and the old record's hashes on a row of its own
  const rows = F.poolRows(list, { now: after(28) });
  assert.deepEqual(rows.map(x => [x.city_key, x.sha256_record, x.record_made]), [['', 'aa11', true], ['61234567', '', false]]);
  assert.deepEqual(rows[0].reasons, ['major:record-out-of-date']); assert.deepEqual(Object.keys(rows[0]).sort(), [...F.POOL_COLS].sort());
  assert.match(F.poolCSV(rows), /aa11/);
  // a report with no record made says nothing and writes nothing
  delete a.follow.record; assert.equal(F.recordNotice(a, F.evaluate(a, { now: after(28), reports: list })), ''); assert.equal(F.poolRows(list, { now: after(28) }).length, 1);
});

test('a look saved by tt-v15 that came back with 20 rows is "at least 20", never an exact count', () => {
  const many = n => Array.from({ length: n }, (_, i) => rowAt(i + 1, { unique_key: String(61500000 + i) }));
  const r = report(); checked(r, many(20), 26);
  assert.equal(r.follow.checks[0].raw, 20); assert.match(text(ev(r, 27)), /The city logged 20 illegal-parking complaints/, 'tonight\'s look asked for 50 and got 20: exact');
  // as tt-v15 left it: no raw count, 10 candidates kept, nothing noted about a cut-off
  const old = JSON.parse(JSON.stringify(r)); delete old.follow.checks[0].raw; old.follow.cands = old.follow.cands.slice(0, 10);
  const t = text(ev(old, 27));
  assert.match(t, /The city logged at least 20 illegal-parking complaints within 150 m of here/); assert.doesNotMatch(t, /The city logged 20 /);
  assert.match(t, /The city returned 20 complaints, the most the app asked for: there may be more complaints here than the app looked at/);
  const few = JSON.parse(JSON.stringify(old)); few.follow.checks[0].n = 12; assert.match(text(ev(few, 27)), /The city logged 12 illegal-parking complaints/);
});

test("what the rider pasted from 311's message stays on the phone: only a standard closing phrase goes on the record and the rows", () => {
  const paste = 'Service Request 311-61234567 for TST1234 at 520 Broadway is closed. ';
  const made = (words, kind) => { const r = report({ ref: '' }); F.riderClosed(r, '2026-11-20T10:35', words, kind, after(1)); r.rechecks = [look()]; return r; };
  for (const [r, says] of [[made(paste + 'NYPD observed no criminal violation upon their arrival.', ''), /observed no criminal violation upon their arrival/], [made(paste + 'Nothing found.', 'Police saw no criminal violation'), /311's words stay on the phone/]]) {
    const e = ev(r, 2.7), out = JSON.stringify([F.recordFacts(r, e, { reads: {} }), F.poolRows([r], { now: after(2.7) }), e.lines, e.headline]);
    assert.equal(e.record, true); assert.match(out, says); assert.doesNotMatch(out, /61234567|TST1234/);
    assert.match(r.follow.riderClosed.text, /311-61234567/, 'kept as pasted on the phone');
  }
  // no standard phrase, but words the app can sort: the record says the app read them, not that the rider chose a kind
  const says = r => JSON.stringify(F.recordFacts(r, ev(r, 2.7), { reads: {} })), read = made(paste + 'Officers called a tow truck to remove the car.', ''), chosen = made(paste + 'Nothing found.', 'Police saw no criminal violation');
  assert.equal(read.follow.riderClosed.result, 'Towed'); assert.match(says(chosen), /chosen from the app's list: police saw no criminal violation/);
  assert.doesNotMatch(JSON.stringify(F.poolRows([read], { now: after(2.7) })), /tow truck|61234567|TST1234/); if (ev(read, 2.7).record) assert.match(says(read), /read by the app as: towed/);
  assert.match(F.saidAs(F.closingOf(read)), /read by the app as: towed; 311's words stay on the phone/);
});
