/* TattleTale NYC: "Closed, and still there". The follow-up rules: after a report goes to 311, what the city's data
   says about it, whether a later look at the same spot (a photo, or "it's gone") says something about NYPD's closing,
   and the words for all of it. Pure functions only (no DOM, no network, no clock but the `now` passed in).
   A classic script: window.TTFollow in the browser, module.exports under Node (tools/tests).

   What the app can know, and so all any sentence here may claim:
   - when the rider sent it (the phone's clock), and where (the phone's GPS, with its accuracy);
   - a row in NYC Open Data's 311 table that is matched to the report by time and place only (a 311 number is not the
     table's key), with the city's logged time, closing time and closing words;
   - later looks at the same spot: the time, the place, what the rider saw, and the plate the app read.
   The city does not publish whether or when an officer came. Nothing here says it did or did not. */
(function (root) {
  'use strict';
  const R = typeof module === 'object' && module.exports ? require('./report.js') : root.TTReport;
  const FORMAT = 'tattletale-pool', VERSION = 1;

  // ---------- thresholds (each one's reason is in tt-follow/FINDINGS.md) ----------
  // The city's table is refreshed once a day and runs about a day behind. How long a complaint takes to appear in it
  // is NOT measured: it was seen once (2026-12-09: the newest row was 20 to 44 hours old), and the closings study
  // (research/closed-still-there) does not measure it. So: no look before 20 hours, then at most one a day, a handful
  // per visit, and no sentence gives the delay as a fact.
  // "Not found in the city's data": looked on two different days, the last at least 72 hours after the later of the
  // two times the app knows (the text opened; the rider said it was sent), and nothing there. It is never said as
  // "311 did not publish it": the app does not know that.
  // The search: any illegal-parking complaint within 150 m, logged from 15 minutes before the text or the website was
  // opened to 6 hours after the later of that and the time the rider told the app it was sent (windowOf). At most
  // `limit` rows are asked for, earliest first; the `keep` nearest in time and place are kept on the report.
  const CITY = { firstH: 20, everyH: 20, finalH: 72, neverDays: 2, stopDays: 14, radiusM: 150, perVisit: 3, beforeMin: 15, afterH: 6, limit: 50, keep: 20 };
  // A match by time and place is "strong" (still only a possible match, never graded above 'minor') when it is the
  // only row the search found, the search was not cut off at `limit`, the row is within 60 m, it was logged no earlier
  // than the text was opened and no later than 30 minutes after the later of the two times the app knows, and those
  // two times are no more than 60 minutes apart. Anything else is a plain possible match.
  const MATCH = { strongMin: 30, strongM: 60, spanMin: 60, beforeMin: 15 };
  const OLD_LIMIT = 20; // the rows tt-v15 asked for
  const MAYBE_OTHER = "It may be someone else's complaint about the same place.";
  const TWICE = "The clocks went back that night, so 1:00 to 1:59 AM came twice, and the city's data does not say which one a time means. The app took the one nearer to your report.";
  // the same spot: two GPS points no further apart than their two accuracies added, at least 15 m, at most 50 m
  const SPOT = { floorM: 15, capM: 50, unknownAccM: 25 };
  // a later look counts against the closing when it is after it, and at most 3 hours after (within 1 hour is best)
  const AFTER = { closeMin: 60, maxMin: 180 };
  // the one-line offer on the Report screen: reports sent 15 minutes to 24 hours ago (not while the rider is still
  // standing where they sent it), not again within 30 minutes of a look
  const OFFER = { minMin: 15, hours: 24, againMin: 30, maxAccM: 50 };
  // the phone's clock against a web server, and the camera's own time against the phone's
  const CLOCK = { okS: 30, badS: 120 }, EXIF_AGREE_S = 120, RIDER_DIFF_MIN = 5;

  // ---------- NYPD's closing labels (TTReport.bucket; an older stored label is read through TTReport.labelOf) ----------
  // A record can be made for the closings with no ticket: "observed no criminal violation upon their arrival" and
  // "observed no evidence of a criminal violation at that time" (Police saw no criminal violation), "police action was
  // not necessary", and "the condition was corrected without the need to issue a summons" (Corrected, no ticket).
  // Only the last is at odds with a car still parked at the spot. The others can be true with the car there: none says
  // the car was gone, and illegal parking is a traffic infraction, not a crime. So for them every sentence says only
  // that the closing does not say the car had gone, and what the photo shows.
  const NO_TICKET = [R.NO_CRIME, 'Police said no action needed', R.CORRECTED];
  const atOdds = cl => !!cl && R.labelOf(cl.label) === R.CORRECTED;
  // these closings already did something about the car: there is nothing for a later photo to show
  const DONE = ['Ticketed', 'Towed', 'Arrest'];
  // the rest say nothing a later photo could contradict (each sentence says why)
  const UNCLEAR_WHY = {
    'Sent to another agency': 'NYPD closed it as not its to handle. A later photo of the car says nothing against that.',
    'Reviewed, no details': "NYPD's details for this closing are not in the city's open data, so there is nothing a photo could contradict.",
    'Report prepared': 'NYPD says it prepared a report. A later photo of the car does not contradict that.',
    'Could not get in': 'NYPD says officers could not get in, which is about a building, not a parked car. A later photo does not contradict it.',
    'Other': "The city's words do not say what NYPD found, so a later photo contradicts nothing.",
    'Closed, no detail': 'The city gives no closing words, so a later photo contradicts nothing.',
  };
  const labelKind = l => { const x = R.labelOf(l); return NO_TICKET.includes(x) ? 'noticket' : DONE.includes(x) ? 'done' : 'unclear'; };
  // The city's words to be printed in quotation marks: always a contiguous excerpt of the city's own text, word for word
  // ("criminal" included; case and spacing aside), never a paraphrase. For the standard wordings (in the order
  // TTReport.bucket tests them) it is the part of them that says what NYPD found, used only when the text holds it
  // word for word; any other text is quoted from its own first sentence, only ever cut (shortQuote). '' when there are
  // no words: the app's own label (TTReport.bucket) is never quoted as if the city had written it.
  const PHRASES = [
    'issued a summons',
    'made an arrest',
    'the condition was corrected without the need to issue a summons',
    'observed no criminal violation upon their arrival',
    'observed no evidence of a criminal violation at that time',
    'police action was not necessary',
    'does not fall under the jurisdiction of the New York City Police Department',
    'reviewed your complaint and provided additional information below',
    'a report was prepared',
    'unable to gain entry',
  ];
  const flat = s => String(s || '').replace(/\s+/g, ' ').trim();
  // the first sentence of the words (the opening "The ... Police Department responded to the complaint and" and
  // "their investigation determined that" left off), cut to n words with "…" where it was cut
  function shortQuote(words, n = 12) {
    const s = flat(words).replace(/^the (new york city )?police department (responded to the complaint and )?/i, '').replace(/^their investigation determined that /i, '');
    const first = ((s.match(/^.*?[.!?](\s|$)/) || [s])[0]).trim().replace(/[.!?]$/, '');
    const w = first.split(' ').filter(Boolean);
    return w.length > n ? w.slice(0, n).join(' ') + '…' : first;
  }
  const standardPhrase = words => { const w = flat(words).toLowerCase(); return (w && PHRASES.find(p => w.includes(p.toLowerCase()))) || ''; };
  function closingPhrase(label, words) {
    const w = flat(words); if (!w) return '';
    return standardPhrase(w) || shortQuote(w);
  }
  // 'as "issued a summons"', or "with no closing words" when the city gave none
  const closedAs = (label, words) => { const p = closingPhrase(label, words); return p ? `as "${p}"` : 'with no closing words'; };
  // A closing (closingOf) with no words to quote, said plainly: why there are none, and the app's own label said as a
  // label, never in quotation marks. A report saved by tt-v14 kept the app's label of a city closing, not its words:
  // the kind of closing it recorded is named as the app names it today.
  function wordless(cl) {
    if (cl.src === 'rider') return { why: cl.pasted ? "311's words stay on the phone" : "311's words were not entered", label: cl.label ? `${cl.sorted ? 'read by the app as' : "chosen from the app's list"}: ${R.labelOf(cl.label).toLowerCase()}` : '' };
    if (cl.unkept) return { why: "the city's words were not kept by the older version of the app that looked it up", label: `the kind of closing that version recorded: ${String(R.labelOf(cl.label)).toLowerCase()}` };
    return { why: 'the city gave no closing words', label: '' };
  }
  // how a closing was worded: 'as "observed no criminal violation upon their arrival"', 'with no closing words', or '(the reason)'
  function saidAs(cl) {
    const p = closingPhrase(cl.label, cl.words); if (p) return `as "${p}"`;
    if (cl.src === 'city' && !cl.unkept) return 'with no closing words';
    const w = wordless(cl); return `(${[w.label, w.why].filter(Boolean).join('; ')})`;
  }

  // ---------- times: the city's are New York wall-clock strings, the phone's are UTC ISO ----------
  const ms = x => {
    if (x == null || x === '') return NaN;
    if (typeof x === 'number') return x;
    if (x instanceof Date) return +x;
    const s = String(x);
    if (/(Z|[+-]\d\d:?\d\d)$/i.test(s)) return Date.parse(s);
    return /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d)?)?/.test(s) ? +R.fromLocalInput(s.slice(0, 19)) : NaN;
  };
  // The night the clocks go back, 1:00 to 1:59 AM comes twice, and the city's times do not say which one they mean.
  // -> the instants a time can be: [first] or, in that hour, [first, second]. The second is written with its offset.
  const readings = x => { const a = ms(x), b = a + 36e5; return isFinite(a) && R.toLocalInput(new Date(a)) === R.toLocalInput(new Date(b)) ? [a, b] : [a]; };
  const SECOND = '-05:00';
  const iso = t => new Date(ms(t)).toISOString();
  const NY = o => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...o });
  const F_AT = NY({ weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const F_DAY = NY({ weekday: 'short', month: 'short', day: 'numeric' });
  const F_CLOCK = NY({ hour: 'numeric', minute: '2-digit' });
  const fmtAt = t => (isFinite(ms(t)) ? F_AT.format(new Date(ms(t))).replace(',', '') : ''); // "Fri Nov 20, 10:41 AM"
  const fmtDay = t => (isFinite(ms(t)) ? F_DAY.format(new Date(ms(t))).replace(',', '') : ''); // "Fri Nov 20"
  const fmtClock = t => (isFinite(ms(t)) ? F_CLOCK.format(new Date(ms(t))) : '');
  const nyDay = t => R.toLocalInput(new Date(ms(t))).slice(0, 10);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  // minutes, as the record prints them: "23 minutes", "1 hour 5 minutes", "2 days"
  function fmtMin(m) {
    if (!isFinite(m)) return '';
    m = Math.max(0, Math.round(m));
    if (m < 1) return 'under a minute';
    if (m < 60) return plural(m, 'minute', 'minutes');
    if (m < 48 * 60) { const h = Math.floor(m / 60), r = m % 60; return plural(h, 'hour', 'hours') + (r && h < 10 ? ' ' + plural(r, 'minute', 'minutes') : ''); }
    return plural(Math.round(m / 1440), 'day', 'days');
  }
  const minsBetween = (a, b) => (ms(b) - ms(a)) / 60e3;
  // What the app knows about when the complaint went: when the text or the website was OPENED (sentAt), and, when the
  // rider tapped "I sent it" or pasted a 311 number, when they SAID it was sent (follow.saidSentAt, noteSaidSent).
  // Never when 311 received it. A report saved before saidSentAt existed has only the first, and behaves as before.
  const sentMs = r => ms(r.sentAt || r.createdAt);
  // The said time moves the search only when it is no earlier than the opening (a clock that went back is ignored,
  // so the two times are never swapped) and at most SAID_MAX_H hours after it. A tap days later usually means "I sent
  // it back then", and a window of days would mostly hold strangers' complaints: then the search stays at the opening,
  // and the panel says so (saidTooLate).
  const SAID_MAX_H = 12;
  const saidRaw = r => { const v = ms(r && r.follow && r.follow.saidSentAt); return isFinite(v) && R.isSent(r) ? v : NaN; };
  const saidMs = r => { const v = saidRaw(r), s = sentMs(r); return isFinite(v) && v >= s && v - s <= SAID_MAX_H * 36e5 ? v : NaN; };
  const saidTooLate = r => { const v = saidRaw(r); return isFinite(v) && v - sentMs(r) > SAID_MAX_H * 36e5 ? v : NaN; };
  const lateMs = r => { const s = sentMs(r), q = saidMs(r); return isFinite(q) ? q : s; };
  const earlyMs = r => sentMs(r);
  // minutes between the two times; the wording changes only when they are 5 minutes or more apart
  const spanMin = r => (lateMs(r) - earlyMs(r)) / 60e3;
  const saidLater = r => spanMin(r) >= 5;
  // the search window, in ms: 15 minutes before the earlier time to 6 hours after the later one
  const windowOf = r => ({ from: earlyMs(r) - CITY.beforeMin * 60e3, to: lateMs(r) + CITY.afterH * 36e5 });
  // the window in words, for every sentence that rests on it: "between 9:45 AM and 4:00 PM on Fri Nov 20"
  function windowWords(r) {
    const w = windowOf(r); if (!isFinite(w.from) || !isFinite(w.to)) return 'in the search window';
    return nyDay(w.from) === nyDay(w.to) ? `between ${fmtClock(w.from)} and ${fmtClock(w.to)} on ${fmtDay(w.from)}` : `between ${fmtAt(w.from)} and ${fmtAt(w.to)}`;
  }
  // called when the rider confirms a send ("I sent it", or a 311 number pasted): `was` is the status before. Only a
  // confirmation that moves the report from opened to sent records the time; a number pasted later does not move it.
  function noteSaidSent(r, was, at) {
    if (r && ['opened', 'logged'].includes(was) && R.isSent(r)) { r.follow = r.follow && typeof r.follow === 'object' ? r.follow : { v: VERSION }; r.follow.saidSentAt = iso(at == null ? Date.now() : at); }
    return r;
  }

  // a rider who never got a 311 number (the text went, nobody answered) is never told to compare with one
  const hasRef = r => !!String(r && r.ref || '').trim();
  const NO_REF = "If 311 texts you a number, paste it in the 311 number box above and check it on 311's status page.";
  // the search starts from when the text or the website was opened
  const openedWhat = r => (r.channel === 'web' ? 'opened the 311 website' : 'opened the text to 311');
  // a report the search did not find: said as what is known, never as a claim about what 311 did
  const NOT_FOUND = "Not found in the city's data";

  // ---------- places ----------
  const num = x => (x == null || x === '' || !isFinite(+x) ? null : +x);
  const hasPt = p => !!p && num(p.lat) != null && num(p.lon) != null;
  const metres = (a, b) => (hasPt(a) && hasPt(b) ? R.metersBetween({ lat: +a.lat, lon: +a.lon }, { lat: +b.lat, lon: +b.lon }) : null);
  const accOf = a => { const v = num(a); return v != null && v > 0 ? v : null; };
  // two points are the same spot when they are no further apart than their accuracies allow, within 15 to 50 m
  const spotLimit = (a1, a2) => Math.min(SPOT.capM, Math.max(SPOT.floorM, (accOf(a1) ?? SPOT.unknownAccM) + (accOf(a2) ?? SPOT.unknownAccM)));
  function spotOf(r, k) {
    if (!hasPt(r)) return { known: false, why: 'report' };
    if (!hasPt(k)) return { known: false, why: 'look' };
    const d = metres(r, k), limit = spotLimit(r.acc, k.acc), a1 = accOf(r.acc), a2 = accOf(k.acc);
    return { known: true, d, limit, same: d <= limit, acc1: a1, acc2: a2, coarse: (a1 ?? SPOT.unknownAccM) + (a2 ?? SPOT.unknownAccM) > SPOT.capM };
  }
  // the place as a block: street and cross streets or the corner, and the borough; never a house number
  function placeBlock(r) {
    const w = R.where({ ...r, houseNumber: '' });
    if (w) return w;
    return R.titleCase(r.borough || '') || 'New York City';
  }

  // ---------- plates ----------
  const normPlate = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // same / other / unread (the later photo) / nofirst (the report has none)
  function plateOf(r, k) { const a = normPlate(r.plate), b = normPlate(k && k.plate); if (!b) return 'unread'; if (!a) return 'nofirst'; return a === b ? 'same' : 'other'; }

  // ---------- later looks at the spot (rechecks[]) ----------
  // seen: 'there' (the car was still there), 'gone', 'unsure' (could not tell). Re-checks saved before this field
  // existed came from "Still there? Take a photo", so a photo counts as 'there'.
  const SEEN = ['there', 'gone', 'unsure'];
  const seenOf = k => (k && SEEN.includes(k.seen) ? k.seen : k && (k.photo || k.thumb) ? 'there' : 'unsure');
  const looksOf = r => (r.rechecks || []).map((k, i) => ({ i, k, at: ms(k.at), seen: seenOf(k) })).filter(x => isFinite(x.at)).sort((a, b) => a.at - b.at);

  // ---------- the city's record ----------
  const follow = r => r.follow || {};
  const ensure = r => (r.follow = r.follow && typeof r.follow === 'object' ? r.follow : { v: VERSION });
  function checksOf(r) {
    const list = (follow(r).checks || []).filter(x => x && isFinite(ms(x.at))).map(x => ({ at: ms(x.at), n: +x.n || 0, raw: x.raw == null ? null : +x.raw }));
    // a report checked by the app before this module: one look, with whatever it found
    if (!list.length && r.cityCheckedAt && isFinite(ms(r.cityCheckedAt))) list.push({ at: ms(r.cityCheckedAt), n: r.city ? 1 : 0, legacy: true });
    return list.sort((a, b) => a.at - b.at);
  }
  // the illegal-parking complaints the search returned, nearest in time and place first (20 m counts like a minute;
  // a row logged between the two times the app knows is 0 minutes away).
  // Whatever the server returned, a row logged outside the search's own window (windowOf) or farther than its radius
  // is never offered, so "within 150 m in that time" is true by construction. A row with no point stays, marked
  // noPoint (its distance cannot be said). c.mins: minutes after the text was opened (negative: before).
  // A row logged in the hour that comes twice (c.twice) is read at the time nearer those two times, and its closing as
  // never before its logging.
  function candidates(rows, r) {
    const s = sentMs(r), w = windowOf(r), span = (lateMs(r) - s) / 60e3, lead = (s - earlyMs(r)) / 60e3;
    const tdist = c => (c.mins < -lead ? -lead - c.mins : c.mins > span ? c.mins - span : 0);
    return (rows || []).filter(x => x && x.unique_key).map(x => {
      const c = R.cityRecord(x, 'time-place'), m = metres(r, c), at = readings(c.created);
      if (at.length > 1) { c.twice = true; const [d1, d2] = at.map(t => tdist({ mins: (t - s) / 60e3 })); if (d2 < d1) c.created += SECOND; }
      if (c.closed && readings(c.closed).length > 1 && ms(c.closed) < ms(c.created)) c.closed += SECOND;
      c.mins = Math.round((ms(c.created) - s) / 6e3) / 10; c.m = m == null ? null : Math.round(m);
      if (m == null) c.noPoint = true;
      return c;
    }).filter(c => isFinite(c.mins) && ms(c.created) >= w.from && ms(c.created) <= w.to && !(c.m != null && c.m > CITY.radiusM)).sort((a, b) => (tdist(a) + (a.m ?? 300) / 20) - (tdist(b) + (b.m ?? 300) / 20));
  }
  // what one look at the city's table found: kept on the report so the state survives a restart
  function applyCheck(r, rows, at) {
    const f = ensure(r), cands = candidates(rows, r), raw = (rows || []).length;
    // raw: how many rows the server returned (a look saved without it was made with a limit of 20: OLD_LIMIT)
    f.checks = [...(f.checks || []), { at: iso(at), n: cands.length, raw }].slice(-12);
    // A row the live release (tt-v14) found by looking up the rider's 311 number as the city's row key: that key is
    // never a 311 number, so the row is some complaint whose key equals the number. It is looked at again like any
    // other; the closing it gave the report ("What happened") is noted, so Stats does not count it (unsettledOutcome).
    if (r.city && r.city.match === 'sr') { if (r.city.closed) f.srOutcome = R.labelOf(r.city.result); delete r.city; }
    f.cands = cands.slice(0, CITY.keep);
    // the search was cut off: the server returned as many rows as the app asks for (capped), or more rows passed the
    // filter than are kept (more). Either way there are complaints at this spot the app did not look at or does not list.
    if (raw >= CITY.limit) f.capped = raw; else delete f.capped;
    if (cands.length > CITY.keep) f.more = cands.length - CITY.keep; else delete f.more;
    if (f.pick) { const c = cands.find(x => x.key === f.pick); if (c) r.city = { ...c, match: 'rider' }; }
    else if (cands.length === 1) r.city = { ...cands[0], match: 'time-place' };
    else delete r.city; // none, or several: the rider says which is theirs
    r.cityCheckedAt = iso(at);
    return r;
  }
  // the one of the rider's OTHER reports that holds this city row as picked ("This one is mine", or matched by number
  // by an old release): a row is one complaint, so it is not offered to a second report as a fresh choice
  const isPicked = x => !!(x && x.city && x.city.match === 'rider');
  // "What happened" as tt-v14 filled it in from a row it found by 311 number, and the rider has not picked a row that
  // says the same: not counted (Stats' ticketed tile) until they do
  function unsettledOutcome(r) {
    const c = r && r.city, lab = c && c.match === 'sr' ? (c.closed ? R.labelOf(c.result) : '') : (r && r.follow && r.follow.srOutcome) || '';
    if (!lab || R.labelOf(r.outcome) !== lab) return false;
    return !(c && c.match === 'rider' && R.labelOf(c.result) === lab);
  }
  function takenBy(reports, key, exceptId) {
    return (reports || []).find(x => x && x.id !== exceptId && x.kind !== 'idling' && R.isTracked(x) && isPicked(x) && String(x.city.key) === String(key)) || null;
  }
  // the rider moves a picked row to this report: the other report's pick is taken back, this one's is made.
  // -> the report it was taken from (to be saved by the caller), or null when nothing was moved
  function move(reports, r, key) {
    const from = takenBy(reports, key, r.id); if (!from || from.city.match !== 'rider') return null;
    const c = (follow(r).cands || []).find(x => String(x.key) === String(key)) || (r.city && String(r.city.key) === String(key) ? r.city : null);
    if (!c || !unchoose(from)) return null;
    ensure(r).pick = String(key); r.city = { ...c, match: 'rider' };
    return from;
  }
  // the rider says which candidate is theirs (after comparing it with their 311 number on 311's status page)
  // With `reports` (the rider's saved reports), a row already picked for another report is refused: move() moves it.
  function choose(r, key, reports) {
    if (reports && takenBy(reports, key, r.id)) return false;
    const c = (follow(r).cands || []).find(x => String(x.key) === String(key)) || (r.city && String(r.city.key) === String(key) ? r.city : null);
    if (!c) return false;
    ensure(r).pick = String(key); r.city = { ...c, match: 'rider' };
    return true;
  }
  // the rider takes a pick back (a wrong "This one is mine"): the candidates are offered again, as before the pick
  function unchoose(r) {
    if (!(r.city && (r.city.match === 'rider' || r.city.match === 'sr'))) return false;
    const f = ensure(r), cands = f.cands || []; delete f.pick;
    if (r.city.match === 'sr' && r.city.closed) f.srOutcome = R.labelOf(r.city.result);
    if (cands.length === 1) r.city = { ...cands[0], match: 'time-place' }; else delete r.city;
    return true;
  }
  function minsAfterSend(r, c) { const v = minsBetween(sentMs(r), c.created); return isFinite(v) ? Math.round(v * 10) / 10 : null; }
  function matchOf(r) {
    const c = r.city, cands = follow(r).cands || [], checked = (follow(r).checks || []).length > 0;
    if (c && c.match === 'rider') return { kind: 'rider', n: checked ? cands.length : null, cand: c, strong: true };
    // found by tt-v14 by 311 number: a possible match and no more (never strong)
    if (c && c.match === 'sr') { const m = metres(r, c); return { kind: 'time-place', sr: true, n: null, cand: c, strong: false, mins: minsAfterSend(r, c), m: m == null ? null : Math.round(m) }; }
    if (c) {
      const n = checked ? cands.length : null, mins = minsAfterSend(r, c), m = metres(r, c), span = (lateMs(r) - sentMs(r)) / 60e3;
      // strong: the only row, the search not cut off, within 60 m, logged after the text was opened and within 30
      // minutes of the later time the app knows, and the two times within an hour of each other (MATCH)
      const strong = n === 1 && !c.twice && !follow(r).capped && !follow(r).more && mins != null && mins >= 0 && mins - span <= MATCH.strongMin && spanMin(r) <= MATCH.spanMin && m != null && m <= MATCH.strongM;
      return { kind: 'time-place', n, cand: c, strong, mins, m: m == null ? null : Math.round(m) };
    }
    if (cands.length > 1) return { kind: 'ambiguous', n: cands.length, cands };
    return { kind: 'none', n: checked ? cands.length : null };
  }
  // ---------- two of the rider's reports on one city row ----------
  // The rider's reports by the city row each is matched to or picked for (r.city.key). Two reports on one row (the
  // same block and hour, and only one row published; or the same row picked twice): at most one of them is that
  // complaint, so each says so, its match is never graded better than 'minor', and the closing is counted once.
  function cityIndex(reports) {
    const m = new Map();
    for (const x of reports || []) {
      if (!x || x.kind === 'idling' || !R.isTracked(x) || !x.city || x.city.key == null || String(x.city.key) === '') continue;
      const k = String(x.city.key); if (!m.has(k)) m.set(k, []);
      m.get(k).push({ id: x.id, at: sentMs(x), plate: x.plate || '', picked: isPicked(x), match: x.city.match });
    }
    return m;
  }
  // the other reports on this report's city row (ctx.cityIndex, or one made from ctx.reports)
  function sharedOf(r, index) {
    const k = r && r.city && r.city.key != null ? String(r.city.key) : '';
    // a report that picked the row shares it only with other reports that picked it: one that was merely matched to
    // it by time and place has lost it (viewOf), so it is not "also the match"
    return k && index ? (index.get(k) || []).filter(x => x.id !== r.id && (!isPicked(r) || x.picked)) : [];
  }
  const indexOf = ctx => ctx.cityIndex || (ctx.reports ? cityIndex(ctx.reports) : null);
  const sharedLine = (key, list) => `City row ${key} is also the match of your report of ${list.map(x => `${fmtAt(x.at)}${x.plate ? `, ${x.plate}` : ''}`).join(' and of ')}: ${list.length === 1 ? 'one of them is not this complaint' : 'at most one of them is this complaint'}.`;
  // the other report that picked this key, from the index: { id, at, plate, match } or null
  const ownerIn = (index, key, exceptId) => (index && key != null ? (index.get(String(key)) || []).find(x => x.id !== exceptId && x.picked) : null) || null;
  const ofReport = x => `your report of ${fmtAt(x.at)}${x.plate ? `, ${x.plate}` : ''}`;
  // A report as the follow-up reads it: a row found for it by time and place only, which another of the rider's
  // reports holds as picked, is not its match (the pick wins; the row is shown as taken). -> { r, owner }
  function viewOf(r, index) {
    const c = r && r.city; if (!c || isPicked(r)) return { r, owner: null };
    const owner = ownerIn(index, c.key, r.id); if (!owner) return { r, owner: null };
    const v = { ...r }; delete v.city; return { r: v, owner, key: String(c.key) };
  }
  // Not found: looked on two different days, the last at least 72 hours after the later time the app knows, and no
  // look found any complaint in the window. What 311 did with the text is not known and not said.
  function notFound(r) {
    const cs = checksOf(r); if (!cs.length || r.city || cs.some(x => x.n > 0)) return false;
    return new Set(cs.map(x => nyDay(x.at))).size >= CITY.neverDays && cs[cs.length - 1].at - lateMs(r) >= CITY.finalH * 36e5;
  }
  // the closing the app uses: the city's; or, until it arrives, the one the rider entered from 311's message.
  // Its label is today's (TTReport.labelOf), whatever label the report was saved with.
  // What the rider pasted from 311's message can name the plate, the 311 number, the address or the rider, and these
  // words go on the shared record, in its text and in "Save my records as a file". So only a standard closing phrase
  // found in it (PHRASES) is passed on; the pasted text itself stays in follow.riderClosed, on the phone.
  function closingOf(r) {
    const c = r.city, rc = follow(r).riderClosed;
    if (c && c.closed) {
      const out = { at: ms(c.closed), src: 'city', label: R.labelOf(c.result), words: c.resolution || '', key: c.key };
      if (c.resolution === undefined && c.result && c.result !== 'Closed, no detail') out.unkept = true; // saved by tt-v14
      if (rc && rc.at && isFinite(ms(rc.at))) {
        const diff = (ms(rc.at) - out.at) / 60e3;
        if (Math.abs(diff) > RIDER_DIFF_MIN) out.note = `You entered ${fmtAt(rc.at)} from 311's message; the city's record says ${fmtAt(c.closed)}, ${fmtMin(Math.abs(diff))} ${diff > 0 ? 'earlier' : 'later'}. The city's time is used.`;
      }
      return out;
    }
    if (rc && rc.at && isFinite(ms(rc.at))) return { at: ms(rc.at), src: 'rider', label: R.labelOf(rc.result || (rc.text ? R.bucket(rc.text, 'Closed') : 'Closed, no detail')), words: standardPhrase(rc.text), pasted: !!flat(rc.text), sorted: !!flat(rc.text) && R.bucket(rc.text, 'Closed') !== 'Other', key: c ? c.key : '' };
    return null;
  }
  // a rider's note of 311's closing message: the time they entered (New York time) and, if pasted, 311's words.
  // The label is written as today's label. Nothing is invented: 311's words when the app recognises them, else the
  // kind the rider chose, else "Other" for words it cannot sort (no record is made from "Other"). With no time, or
  // neither a kind nor words, nothing is saved. -> '' when saved, else why not: 'time' | 'kind'
  function riderClosedWhy(at, text, result) {
    if (!isFinite(ms(String(at || '').slice(0, 19)))) return 'time';
    return String(text || '').trim() || String(result || '').trim() ? '' : 'kind';
  }
  function riderClosed(r, at, text, result, enteredAt) {
    if (riderClosedWhy(at, text, result)) return false;
    const local = String(at).slice(0, 19), words = String(text || '').trim().slice(0, 1000), fromText = words ? R.bucket(words, 'Closed') : '';
    const label = fromText && fromText !== 'Other' ? fromText : String(result || '').trim() || 'Other';
    ensure(r).riderClosed = { at: local, text: words, result: R.labelOf(label), enteredAt: iso(enteredAt || Date.now()) };
    return true;
  }
  const RIDER_CLOSED_WHY = { time: "Enter when 311's message said it was closed.", kind: "Choose what 311's message said, or paste its words." };

  // ---------- when to look at the city's table ----------
  function nextCheckAt(r, now) {
    if (!r || r.kind === 'idling' || !R.isSent(r) || !hasPt(r) || !R.VMAP[r.violation]) return null;
    const s = sentMs(r); if (!isFinite(s) || ms(now) - s > CITY.stopDays * 864e5) return null;
    const cs = checksOf(r), last = cs[cs.length - 1], c = r.city;
    // a closed row stops changing once it is the rider's, or once the search window is complete (72 hours on)
    if (c && c.closed && (c.match === 'rider' || (last && last.at - lateMs(r) >= CITY.finalH * 36e5))) return null;
    if (notFound(r) && ms(now) - s > 7 * 864e5) return null;
    const first = s + CITY.firstH * 36e5;
    return last ? Math.max(first, last.at + CITY.everyH * 36e5) : first;
  }
  // which reports to look up on this visit: due ones, longest-waiting first, never more than a handful
  function dueForCheck(reports, now) {
    const t = ms(now);
    return (reports || []).map(r => ({ r, at: nextCheckAt(r, t) })).filter(x => x.at != null && x.at <= t).sort((a, b) => a.at - b.at).slice(0, CITY.perVisit).map(x => x.r);
  }
  // The request: TTReport.nearestQueryUrl's (any descriptor, 150 m, earliest first), with this module's window and
  // limit. Earliest first from 15 minutes before the opening: if the city has more rows than `limit`, the ones kept
  // are those logged soonest after the text was opened, and applyCheck notes that the search was cut off.
  function queryUrl(r) {
    const base = R.nearestQueryUrl(r, { anyDescriptor: true, radius: CITY.radiusM }), w = windowOf(r);
    if (!base || !isFinite(w.from) || !isFinite(w.to)) return base;
    let from = R.toLocalInput(new Date(w.from)), to = R.toLocalInput(new Date(w.to));
    // the clocks go back inside the window: every clock time of the hour that comes twice can be in it (the window is
    // under 19 hours, so the change is on the day it ends); candidates() drops the rows that are not
    const wall = t => Date.parse(R.toLocalInput(new Date(t)) + 'Z') - t;
    if (wall(w.from) - wall(w.to) > 18e5) { const day = to.slice(0, 10); if (`${day}T01:00:00` < from) from = `${day}T01:00:00`; if (`${day}T01:59:59` > to) to = `${day}T01:59:59`; }
    const where = decodeURIComponent((base.match(/\$where=([^&]*)/) || ['', ''])[1]).replace(/created_date between '[^']*' and '[^']*'/, `created_date between '${from}' and '${to}'`);
    return base.replace(/\$where=[^&]*/, () => `$where=${encodeURIComponent(where)}`).replace(/\$limit=\d+/, () => `$limit=${CITY.limit}`);
  }

  // ---------- the later looks against the closing ----------
  function looksAfter(r, closing) {
    return looksOf(r).map(x => ({ ...x, afterMin: (x.at - closing.at) / 60e3, spot: spotOf(r, x.k), plate: plateOf(r, x.k) }));
  }
  // the look that makes the record: the first "still there" after the closing, within 3 hours, at the same spot, not a
  // different plate, and with no "gone" before it (a car seen gone and then there may have left and come back).
  // A "gone" or "could not tell" tapped somewhere else (the GPS puts it away from the spot) says nothing about the car.
  const notElsewhere = x => !(x.spot.known && !x.spot.same);
  function decide(r, closing) {
    const all = looksAfter(r, closing), after = all.filter(x => x.afterMin > 0), inWin = after.filter(x => x.afterMin <= AFTER.maxMin);
    const firstGone = inWin.find(x => x.seen === 'gone' && notElsewhere(x));
    const ok = x => x.seen === 'there' && x.spot.known && x.spot.same && x.plate !== 'other';
    const pick = inWin.find(x => ok(x) && !(firstGone && firstGone.at < x.at));
    return { all, after, inWin, firstGone, pick };
  }

  // ---------- the state of one report, and what to say ----------
  // ctx: { now, online }. -> { id, tone, title, lines: [[tone, text]], actions, closing, match, look, record, draft, ... }
  function evaluate(r, ctx = {}) {
    if (!r || r.kind === 'idling') return null;
    const now = ctx.now != null ? ms(ctx.now) : Date.now(), online = ctx.online !== false;
    const ev = { id: '', tone: 'warn', title: '', lines: [], actions: [], now, offline: !online, record: false, draft: false };
    const say = (tone, text) => ev.lines.push([tone, text]);
    if (!R.isTracked(r)) { ev.id = 'not-sent'; ev.title = 'Not sent to 311'; say('warn', 'Saved on this phone only. Nothing to follow until it is sent to 311.'); return ev; }
    // a row found for this report by time and place that another of the rider's reports holds as picked is not this
    // report's match: from here on the report is read without it (ev.demoted), and the row is shown as taken
    const index = indexOf(ctx), view = viewOf(r, index); r = view.r; if (view.owner) ev.demoted = true;
    const s = sentMs(r), ago = fmtMin(minsBetween(s, now));
    const cs = checksOf(r), last = cs[cs.length - 1];
    if (!online) say('warn', `Offline. ${last ? `This is the city's data as checked ${fmtDay(last.at)}` : "The city's data has not been looked at yet"}. Looking again needs a connection; photos and records still work.`);
    if (r.status === 'opened') {
      ev.id = 'unconfirmed'; ev.title = 'Not confirmed as sent';
      say('warn', `${r.channel === 'web' ? 'The 311 website was opened' : 'Messages was opened'} ${ago} ago, but the app cannot see whether it went. If it did, tap "I sent it" or paste the 311 number, and the app will look for it in the city's data.`);
      return withActions(ev, r, null);
    }
    if (!hasPt(r)) {
      ev.id = 'no-point'; ev.title = 'No GPS point';
      say('warn', `This report has no GPS point, so the app cannot find it in the city's data, which it matches by time and place. ${hasRef(r) ? "Check your 311 number on 311's status page instead." : NO_REF}`);
      return ev;
    }
    const match = ev.match = matchOf(r), closing = ev.closing = closingOf(r), c = r.city;
    const shared = ev.shared = c ? sharedOf(r, indexOf(ctx)) : [];
    if (shared.length) { match.shared = true; match.strong = false; }
    if (match.kind === 'rider') say(shared.length ? 'warn' : 'ok', `City row ${c.key}: you said this is yours.`);
    // a match by time and place is never a tick: it may be someone else's complaint (the line says so)
    else if (match.kind === 'time-place') say('warn', matchLine(match, r));
    if (shared.length) say('warn', sharedLine(c.key, shared));
    // the candidates another of the rider's reports holds as picked: { key: { id, at, plate, movable } }
    const fo = follow(r), taken = ev.taken = {};
    if (c ? c.twice : (fo.cands || []).some(k => k.twice)) say('warn', TWICE);
    const note = (key, o) => { if (o) taken[String(key)] = { id: o.id, at: o.at, plate: o.plate, movable: o.match === 'rider' }; };
    for (const k of fo.cands || []) note(k.key, ownerIn(index, k.key, r.id));
    if (view.owner) note(view.key, view.owner);
    const tk = Object.keys(taken);
    // the search was cut off: said wherever the row is not the rider's own pick. A look saved by tt-v15 (no raw count)
    // asked for 20 rows and did not note a cut-off: 20 found then is "at least 20".
    const oldCut = !fo.capped && !!last && !last.legacy && last.raw == null && last.n >= OLD_LIMIT;
    if (match.kind !== 'rider') {
      if (fo.capped || oldCut) say('warn', `The city returned ${fo.capped || OLD_LIMIT} complaints, the most the app ${fo.capped ? 'asks' : 'asked'} for: there may be more complaints here than the app looked at, and yours may be one of them. ${hasRef(r) ? "311's status page shows yours by its 311 number." : NO_REF}`);
      else if (fo.more) say('warn', `The app lists the ${CITY.keep} complaints nearest in time and place; ${fo.more} more ${fo.more === 1 ? 'is' : 'are'} not listed, and yours may be one of them.`);
      const tooLate = saidTooLate(r);
      if (isFinite(tooLate)) say('warn', `You told the app it was sent at ${fmtAt(tooLate)}, over ${SAID_MAX_H} hours after you ${openedWhat(r)}: the search did not move.`);
    }
    const win = windowWords(r), takenLine = k => `City row ${k} is picked for ${ofReport(taken[k])}, so it is not offered here.${taken[k].movable ? " Move it here only if it is this report's." : ''}`;
    if (!closing) {
      // every row the search found here is picked for another report: nothing is offered as a fresh choice
      if (tk.length && (match.kind === 'none' || (match.kind === 'ambiguous' && match.cands.every(x => taken[String(x.key)])))) {
        ev.id = 'taken'; ev.title = tk.length === 1 ? 'The city row here is picked for another report' : 'The city rows here are picked for other reports';
        say('warn', `The app found ${tk.length === 1 ? 'one illegal-parking complaint' : `${tk.length} illegal-parking complaints`} within ${CITY.radiusM} m ${win}, and no other.`);
        for (const k of tk) say('warn', takenLine(k));
        ev.actions.push('pick'); return withActions(ev, r, null);
      }
      if (match.kind === 'ambiguous') {
        ev.id = 'ambiguous'; ev.title = 'Which complaint is yours?';
        // the count is what the last look found (not the number kept); "at least" when the look was cut off
        const found = last && !last.legacy && last.n >= match.n ? last.n : match.n;
        say('warn', `The city logged ${fo.capped || oldCut ? 'at least ' : ''}${found} illegal-parking complaints within ${CITY.radiusM} m of here ${win}. 311 numbers are not in the city's data, so the app cannot tell which is yours. ${hasRef(r) ? "Look up your 311 number on 311's status page, compare its address and status, then pick yours below." : 'There is no 311 number on this report: compare the time, address and type below with what you sent, and pick one only if you are sure.'} If none is yours, pick none of them.`);
        for (const k of tk) say('warn', takenLine(k));
        ev.actions.push('pick'); return withActions(ev, r, null);
      }
      if (match.kind === 'none') {
        if (notFound(r)) {
          // What is known is only this: nothing within the radius between the two times the app knows (the text or
          // the website opened; the rider said it was sent) and 6 hours on. Not when, or whether, 311 received it.
          ev.id = 'not-found'; ev.tone = 'warn'; ev.title = NOT_FOUND;
          const days = [...new Set(cs.map(x => fmtDay(x.at)))], opened = openedWhat(r), said = saidLater(r);
          say('warn', `Not found by time and place: the city's data, looked at on ${days.length} different days (${days.join(', ')}), the last ${fmtMin(minsBetween(lateMs(r), last.at))} after you ${said ? 'told the app it was sent' : opened}, holds no illegal-parking complaint of any kind within ${CITY.radiusM} m of here ${said ? `between ${fmtAt(earlyMs(r))}, when you ${opened}, and ${CITY.afterH} hours after ${fmtAt(lateMs(r))}, when you told the app it was sent` : `in the ${CITY.afterH} hours after you ${opened}`}.`);
          say('warn', `That can mean 311 did not file it as a service request or filed it at another place, or that it ${said ? `was not sent. The app knows when you ${opened} and when you told it the complaint was sent, not when 311 received it.` : `was sent more than ${CITY.afterH} hours after you ${opened}, or not at all.`} ${hasRef(r) ? "Look up your 311 number on 311's status page: if it shows an address and a status, compare them; if it shows nothing, the number may be mistyped." : `With no 311 number on this report the app cannot tell which. ${NO_REF}`}`);
          return withActions(ev, r, null);
        }
        const nextAt = nextCheckAt(r, now);
        if (!last || now < s + CITY.firstH * 36e5) {
          ev.id = 'wait-city'; ev.title = "Waiting for the city's data";
          say('warn', now < s + CITY.firstH * 36e5
            ? `Sent ${ago} ago. The city's data is refreshed once a day and runs about a day behind; how long a complaint takes to appear in it has not been measured. The app first looks after ${fmtAt(s + CITY.firstH * 36e5)}: open My reports after that and it looks it up.`
            : nextAt == null ? `Sent ${ago} ago. Not looked up in the city's data, and the app no longer looks by itself ${CITY.stopDays} days after the opening: tap "Look in the city's data".`
              : `Sent ${ago} ago. Not looked up in the city's data yet: open My reports with a connection and the app looks it up.`);
        } else {
          ev.id = 'not-yet'; ev.title = 'Not in the city\'s data yet';
          say('warn', `Not in the city's data when looked at ${fmtAt(last.at)}. The data is refreshed once a day and runs about a day behind (how far behind has not been measured)${nextAt ? `: the app looks again after ${fmtAt(nextAt)}` : ''}.`);
        }
        if (!hasRef(r)) say('warn', "If 311 texts you a number, paste it in the 311 number box above: 311's status page shows its address and status, to compare with the city's row.");
        return withActions(ev, r, null);
      }
      // matched, not closed
      ev.id = 'open'; ev.title = 'Logged, not closed yet';
      say('ok', `311 logged it ${fmtAt(c.created)}${c.precinct ? `, for ${precinctName(c.precinct)}` : ''}.`);
      say('warn', `NYPD had not closed it in the city's data${last ? ` as looked at ${fmtAt(last.at)}` : ''}.`);
      const seenAfter = looksOf(r).filter(x => x.seen === 'there' && x.at > ms(c.created));
      if (seenAfter.length) { const x = seenAfter[seenAfter.length - 1]; say('ok', `Your look at ${fmtAt(x.at)} saw the car ${fmtMin(minsBetween(c.created, x.at))} after 311 logged it.`); }
      else if (minsBetween(s, now) <= OFFER.hours * 60) say('warn', `A photo from the same spot now would show it ${fmtMin(minsBetween(c.created, now))} after 311 logged it.`);
      return withActions(ev, r, null);
    }
    // a closing is known: the city's, or the one the rider entered
    ev.draft = closing.src === 'rider';
    const said = saidAs(closing);
    say(closing.src === 'city' ? 'ok' : 'warn', closing.src === 'city'
      ? `NYPD closed it ${fmtAt(closing.at)}${c && c.created ? `, ${fmtMin(minsBetween(c.created, closing.at))} after 311 logged it${said[0] === '(' ? '' : ','}` : ''} ${said}.`
      : `You entered that 311 said it was closed ${fmtAt(closing.at)} ${said}. The city has not published its closing yet, so anything made from this is a draft.`);
    if (closing.note) say('warn', closing.note);
    // the row the app found here is another report's pick: named, also beside a closing the rider entered
    if (ev.draft) for (const k of tk) say('warn', takenLine(k));
    const kind = labelKind(closing.label);
    // a closing the rider entered is waiting for the city's: the look-up stays on offer in every state below
    const draftCheck = () => { if (ev.draft && R.isSent(r) && !ev.actions.includes('check')) ev.actions.push('check'); return ev; };
    if (kind === 'done') { ev.id = 'closed-done'; ev.tone = 'ok'; ev.title = `Closed: ${closing.label}`; say('ok', `NYPD's closing says it acted (${closing.label.toLowerCase()}). Nothing for a later photo to prove.`); return draftCheck(); }
    if (kind === 'unclear') { ev.id = 'closed-unclear'; ev.title = `Closed: ${closing.label}`; say('warn', UNCLEAR_WHY[closing.label] || UNCLEAR_WHY.Other); return draftCheck(); }
    const d = decide(r, closing), sinceClose = minsBetween(closing.at, now), worth = sinceClose <= AFTER.maxMin;
    const photoNow = worth ? `A photo from the same spot now, ${fmtMin(sinceClose)} after the closing, would still count.` : `It is now ${fmtMin(sinceClose)} after the closing. A photo now would show the spot today, not at the closing: over ${AFTER.maxMin / 60} hours the car could have left and come back, so the app makes no record from it.`;
    ev.worth = worth;
    if (d.pick) {
      // a city row found by time and place is only a possible match until the rider picks it: the title says so
      const maybe = !ev.draft && match.kind === 'time-place';
      ev.id = 'ready'; ev.tone = maybe ? 'warn' : 'bad'; ev.record = true; ev.look = d.pick;
      ev.title = ev.draft ? 'Closed, and still there (draft)' : maybe ? 'Possible match: closed, and still there' : 'Closed, and still there';
      say('ok', lookLine(r, d.pick, closing)); // a tick: the photo counts (the title says what it means, in red)
      ev.headline = headline(r, ev);
      ev.actions.push('record');
      return draftCheck();
    }
    const after = d.after, inWin = d.inWin;
    if (d.firstGone && !inWin.some(x => x.seen === 'there' && x.at < d.firstGone.at)) {
      const later = inWin.find(x => x.seen === 'there' && x.at > d.firstGone.at);
      if (later) { ev.id = 'came-back'; ev.title = 'Gone, then there again'; say('warn', `You saw the spot empty ${fmtAt(d.firstGone.at)} and the car there ${fmtAt(later.at)}. It may have left and come back, so the app makes no record.`); return ev; }
      ev.id = 'gone-after'; ev.tone = 'ok'; ev.title = 'Gone after the closing';
      say('ok', `You looked ${fmtAt(d.firstGone.at)}, ${fmtMin(d.firstGone.afterMin)} after the closing, and the car was gone. A record is made only from a photo of the car still there after the closing, so there is none to make. It still counts in your re-checks.`);
      return ev;
    }
    const there = inWin.filter(x => x.seen === 'there');
    if (there.some(x => x.spot.known && x.spot.same && x.plate === 'other')) {
      const x = there.find(y => y.plate === 'other');
      ev.id = 'other-plate'; ev.title = 'A different plate'; say('warn', `Your photo ${fmtAt(x.at)} is at the spot after the closing, but the app read a different plate in it. It may be another car or a misread, so the app makes no record from it.`);
      say('warn', photoNow); return withActions(ev, r, closing);
    }
    if (there.length) {
      const x = there[0];
      ev.id = 'elsewhere'; ev.title = 'Not the same spot';
      say('warn', !x.spot.known ? `Your photo ${fmtAt(x.at)} has no location${x.spot.why === 'report' ? ' (nor does the report)' : ''}, so the app cannot say it shows the same spot.` : `Your photo ${fmtAt(x.at)} was taken ${Math.round(x.spot.d)} m from where you reported the car; the same spot means within ${Math.round(x.spot.limit)} m with these GPS readings.`);
      say('warn', photoNow); return withActions(ev, r, closing);
    }
    const unsure = inWin.filter(x => x.seen === 'unsure' && notElsewhere(x));
    if (unsure.length) { ev.id = 'unsure-seen'; ev.title = 'Could not tell'; say('warn', `You looked ${fmtAt(unsure[0].at)}, after the closing, and marked that you could not tell whether the car was still there.`); say('warn', photoNow); return withActions(ev, r, closing); }
    const late = after.find(x => x.seen === 'there' && x.afterMin > AFTER.maxMin);
    if (late) {
      ev.id = 'late'; ev.title = 'Photo too long after the closing';
      say('warn', `Your photo ${fmtAt(late.at)} was taken ${fmtMin(late.afterMin)} after the closing. It shows the spot then, not at the closing: over ${AFTER.maxMin / 60} hours the car could have left and come back, so the app makes no record from it.`);
      return withActions(ev, r, closing);
    }
    const before = d.all.filter(x => x.afterMin <= 0 && x.seen === 'there');
    if (before.length) {
      const x = before[before.length - 1];
      ev.id = 'photo-before'; ev.title = 'Your photo is from before the closing';
      say('warn', `Your photo ${fmtAt(x.at)} shows the car ${fmtMin(minsBetween(s, x.at))} after you reported it, but NYPD closed it later, ${fmtMin(-x.afterMin)} after that photo. It shows the car before the closing, not after it.`);
      say('warn', photoNow); return withActions(ev, r, closing);
    }
    ev.id = 'need-photo'; ev.title = 'No photo after the closing';
    say('warn', 'No look at the spot after the closing yet: a photo from the same spot after the closing time is what shows whether the car was still there.');
    say('warn', photoNow);
    return withActions(ev, r, closing);
  }
  // the photo and "it's gone" buttons, when a look could still count
  function withActions(ev, r, closing) {
    const s = sentMs(r), open = !closing && minsBetween(s, ev.now) <= OFFER.hours * 60;
    if ((closing && ev.worth) || open) { if (!ev.actions.includes('photo')) ev.actions.push('photo'); ev.actions.push('gone'); }
    // no look-up before the city can have it (20 hours): it would only spend a request and find nothing
    if (R.isSent(r) && hasPt(r) && !['not-found'].includes(ev.id) && (closing || ev.now >= s + CITY.firstH * 36e5)) ev.actions.push('check');
    if (R.isSent(r) && !closing) ev.actions.push('closed311');
    return ev;
  }
  const precinctName = p => { const n = String(p || '').match(/\d+/); if (!n) return ''; const v = +n[0], t = v % 100 >= 11 && v % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[v % 10] || 'th'); return `the ${v}${t} Precinct`; };
  // "3 minutes after you sent it"; when the rider said it was sent 5 minutes or more after opening the text, the time
  // is counted, and said, from the opening
  const whenWords = (r, mins) => (mins == null || !isFinite(mins) ? '' : `${fmtMin(Math.abs(mins))} ${mins < 0 ? 'before' : 'after'} ${r && saidLater(r) ? `you ${openedWhat(r)}` : 'you sent it'}`);
  // every match by time and place says it may be someone else's complaint (MAYBE_OTHER)
  function matchLine(m, r) {
    const win = windowWords(r);
    if (m.sr) return `Possible match, not confirmed: city row ${m.cand.key}, which an older version of the app found by looking up your 311 number as the city's row key. That key is not a 311 number, so it may be someone else's complaint, anywhere in the city.`;
    const c = m.cand, at = `${whenWords(r, m.mins) || 'near the time you sent it'}${m.m != null ? `, ${m.m} m away` : ''}`;
    if (m.n == null) return `Possible match, not confirmed: city row ${c.key}, the nearest illegal-parking complaint in time (looked up by an older version of the app). ${MAYBE_OTHER}`;
    if (m.strong) return `Possible match, not confirmed: city row ${c.key} is the only illegal-parking complaint the city logged within ${CITY.radiusM} m ${win}, ${at}. 311 numbers are not in the city's data, so it cannot be certain. ${MAYBE_OTHER}`;
    return `Possible match, not confirmed: city row ${c.key}, the only illegal-parking complaint within ${CITY.radiusM} m ${win}, logged ${at}. ${MAYBE_OTHER}`;
  }
  function lookLine(r, x, closing) {
    const plate = x.plate === 'same' ? 'the same plate read' : x.plate === 'unread' ? 'the plate could not be read in it' : x.plate === 'nofirst' ? 'no plate on the report to compare' : '';
    return `Your photo ${fmtAt(x.at)}, ${fmtMin(x.afterMin)} after the closing, at the same spot (${Math.round(x.spot.d)} m from the report)${plate ? `, ${plate}` : ''}.`;
  }

  // ---------- the finding, in words ----------
  // 'NYPD closed this complaint as "observed no criminal violation upon their arrival". The closing does not say the
  // car had gone; a photo 23 minutes later shows the car still parked at the spot.' Only "the condition was corrected"
  // is said to be at odds with the photo; a closing with no words to quote is followed by the photo alone.
  function headline(r, ev) {
    const cl = ev.closing, x = ev.look; if (!cl || !x) return '';
    const phrase = closingPhrase(cl.label, cl.words), gap = fmtMin(x.afterMin);
    const car = x.plate === 'same' ? 'the car still parked at the spot' : `a car still parked at the same spot (${x.plate === 'unread' ? 'its plate could not be read in that photo' : 'the first photo has no plate to compare'})`;
    const photo = `a photo ${gap} later shows ${car}`;
    const rest = !phrase ? `${cap(photo)}.` : atOdds(cl) ? `${cap(photo)}, at odds with those words.` : `The closing does not say the car had gone; ${photo}.`;
    const how = phrase ? ` as "${phrase}"` : ` (${wordless(cl).why})`;
    if (cl.src === 'rider') return `Draft: the rider says 311 reported this complaint closed${how}. ${rest} The city has not published the closing yet.`;
    const pre = ev.match && ev.match.kind === 'time-place' ? 'Possible match: ' : '';
    return `${pre}NYPD closed ${pre ? 'the' : 'this'} complaint${how}. ${rest}`;
  }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------- how strong is one record? Named reasons, never a hidden score ----------
  // rec: what the record maker measured: { reads: { first: {plate, sure}, second: {plate, sure} }, firstPhoto }
  // Each reason: { code, level: 'ok' | 'minor' | 'major', text }. strong = all ok; weak = any major; else fair.
  function grade(r, ev, rec = {}) {
    const out = [], add = (code, level, text) => out.push({ code, level, text });
    const m = ev.match || { kind: 'none' }, cl = ev.closing, x = ev.look, k = x ? x.k : {};
    // A row found by time and place is a possible match until the rider picks it: never better than 'minor', so a
    // record is at most "fair" before the pick, and the line says what would settle it.
    const settle = `Matched by time and place only, so it may be someone else's complaint about the same place: it is settled when you compare it with ${hasRef(r) ? 'your 311 number on 311\'s status page' : 'what you sent'} and tap "This one is mine".`;
    if (m.kind === 'rider') add('match-rider', 'ok', 'You picked this city row as yours.');
    else if (m.kind === 'time-place' && m.strong) add('match-only-close', 'minor', `The only illegal-parking complaint the city logged within ${CITY.radiusM} m ${windowWords(r)}, ${fmtMin(Math.abs(m.mins))} ${m.mins < 0 ? 'before' : 'after'} the report and ${m.m} m away. ${settle}`);
    else if (m.kind === 'time-place' && m.sr) add('match-number', 'minor', `Found by an older version of the app by your 311 number, which is not the city's row key, so it may be someone else's complaint: it is settled when you compare it with ${hasRef(r) ? "your 311 number on 311's status page" : 'what you sent'} and tap "This one is mine".`);
    else if (m.kind === 'time-place' && m.n == null) add('match-unknown', 'minor', `Matched by time and place by an older version of the app, which did not count the other candidates. ${settle}`);
    else if (m.kind === 'time-place') add('match-only-far', 'minor', `The only candidate, but logged ${m.mins != null ? fmtMin(Math.abs(m.mins)) + (m.mins < 0 ? ' before' : ' after') + ' the report' : 'at an unknown time'}${m.m != null ? ` and ${m.m} m away` : ''}. ${settle}`);
    else add('match-none', 'major', 'No city row is matched yet.');
    // another of the rider's reports is on the same city row: never better than 'minor'
    if (ev.shared && ev.shared.length && r.city) {
      for (const o of out) if (o.code === 'match-rider') o.level = 'minor';
      add('match-shared', 'minor', `City row ${r.city.key} is also matched to another of your reports, sent ${ev.shared.map(x => fmtAt(x.at)).join(' and ')}: ${ev.shared.length === 1 ? 'one of them is not this complaint' : 'at most one of them is this complaint'}.`);
    }
    if (cl && cl.src === 'rider') add('closing-rider', 'minor', "Closing time entered by the rider from 311's message; the city has not published it yet.");
    // A car there later is at odds with "the condition was corrected" (it does not prove it false: the car may have
    // left and come back). The other closings with no ticket can be true with the car there: said as such.
    if (cl && labelKind(cl.label) === 'noticket') {
      const p = closingPhrase(cl.label, cl.words), who = cl.src === 'rider' ? 'The closing the rider noted' : "NYPD's closing";
      if (atOdds(cl)) add('label', 'ok', p ? `NYPD closed it with words ("${p}") that a car still parked at the spot is at odds with.` : `${who} ${saidAs(cl)} is at odds with a car still parked at the spot.`);
      else add('label', 'ok', p ? `NYPD closed it as "${p}". Those words do not say the car had gone; the photo after the closing shows a car still parked at the spot.` : `${who} ${saidAs(cl)} does not say the car had gone; the photo after the closing shows a car still parked at the spot.`);
    }
    if (x && x.spot && x.spot.known) {
      const a1 = x.spot.acc1, a2 = x.spot.acc2, d = Math.round(x.spot.d);
      if (a1 == null || a2 == null) add('gps-acc-unknown', 'minor', `Second photo ${d} m from the report's point; ${a1 == null && a2 == null ? 'neither point' : a1 == null ? "the report's point" : "the photo's point"} recorded no GPS accuracy.`);
      else if (Math.max(a1, a2) > SPOT.capM) add('gps-coarse', 'minor', `Second photo ${d} m from the report's point, but the GPS was only good to ±${Math.round(Math.max(a1, a2))} m.`);
      else add('spot-ok', 'ok', `Second photo ${d} m from the report's point (GPS ±${Math.round(a1)} m and ±${Math.round(a2)} m).`);
    }
    const reads = rec.reads || {}, p1 = reads.first || { plate: r.plate, sure: null }, p2 = reads.second || { plate: k.plate, sure: k.plateSure ?? null };
    const n1 = normPlate(p1.plate), n2 = normPlate(p2.plate);
    if (!n2) add('plate-unread-2', 'major', 'The plate could not be read in the second photo.');
    else if (!n1) add('plate-unread-1', 'major', 'The plate could not be read in the first photo.');
    else if (n1 !== n2) add('plate-differs', 'major', 'The app read different plates in the two photos.');
    else if (p1.sure === true && p2.sure === true) add('plate-both-sure', 'ok', 'The same plate was read in both photos, by both of the app\'s readers.');
    else add('plate-unsure', 'minor', `The same plate was read in both photos, but the readers did not both agree on it in ${p1.sure === true ? 'the second' : p2.sure === true ? 'the first' : 'either'} photo.`);
    if (rec.firstPhoto === false || (rec.firstPhoto == null && !r.photoKept)) add('first-photo-missing', 'minor', 'No first photo was kept on the phone.');
    // a record whose photos were left out (the detectors could not cover them, or a plate the app read could not be
    // found to cover): a reader sees no photo at all, or only one
    const isOut = s => !!(rec.covers && rec.covers[s] === false), why = s => (rec.why && rec.why[s]) || 'detectors';
    if (isOut('first') && isOut('second')) add('photos-left-out', 'major', why('first') === 'detectors' && why('second') === 'detectors' ? 'No photo is in this record: plates and faces could not be covered on this phone. The photos stay on the phone.' : 'No photo is in this record (the reason is in each photo\'s place). The photos stay on the phone.');
    else for (const s of SLOTS) if (isOut(s) && why(s) === 'plate') add('photo-left-out', 'minor', `The ${s} photo is left out: ${PLATE_NOT_FOUND}.`);
    else if (isOut(s) && why(s) === 'unchecked') add('photo-left-out', 'minor', UNCHECKED_OUT(s));
    if (x) {
      const exif = ms(k.exifAt), phone = ms(k.phoneAt);
      if (k.timeSource === 'exif' && isFinite(exif) && isFinite(phone)) {
        const dS = Math.abs(phone - exif) / 1e3;
        if (dS <= EXIF_AGREE_S) add('time-exif', 'ok', `The camera's own time in the photo agrees with the phone's clock (${Math.round(dS)} s apart).`);
        else add('time-exif-differs', 'major', `The camera's time in the photo and the phone's clock differ by ${fmtMin(dS / 60)}.`);
      } else add('time-phone', 'minor', "The photo carries no camera time; the phone's clock when the photo came back to the app was used.");
      const ck = k.clock;
      if (ck && isFinite(+ck.offsetMs)) {
        const off = Math.abs(+ck.offsetMs) / 1e3;
        add(off <= CLOCK.okS ? 'clock-ok' : off <= CLOCK.badS ? 'clock-off' : 'clock-wrong', off <= CLOCK.okS ? 'ok' : off <= CLOCK.badS ? 'minor' : 'major', `The phone's clock was checked against a web server ${fmtAt(ck.at)}: ${clockWords(ck)}.`);
      } else add('clock-unchecked', 'minor', "The phone's clock was not checked against a server when the photo was taken.");
      add(x.afterMin <= AFTER.closeMin ? 'gap-close' : 'gap-later', x.afterMin <= AFTER.closeMin ? 'ok' : 'minor', x.afterMin <= AFTER.closeMin ? `Taken ${fmtMin(x.afterMin)} after the closing.` : `Taken ${fmtMin(x.afterMin)} after the closing: long enough for the car to have left and come back.`);
    }
    const g = out.some(o => o.level === 'major') ? 'weak' : out.some(o => o.level === 'minor') ? 'fair' : 'strong';
    return { grade: g, reasons: out };
  }
  // "1 s apart", "phone 40 s fast"
  function clockWords(ck) {
    const s = Math.round(+ck.offsetMs / 1e3);
    if (Math.abs(s) <= 1) return '1 s apart or less';
    return `the phone was ${Math.abs(s)} s ${s > 0 ? 'fast' : 'slow'}`;
  }

  // ---------- which photo may go into a record ----------
  // When the record is made, the plate reader reads each photo again, on the very picture the record draws, and says
  // where it read the plate (`box`, in that picture's pixels: ocr-worker.js gives boxes in the pixels of the bitmap it
  // is handed). That box is covered like a detected plate (lib/redact.js planCovers, found.readBoxes).
  // A photo goes in by itself only when the plate the app read (the report's plate for the first, the look's for the
  // second; or, when none was read before, the one read now) is placed now by the reader's box and a cover, the app's
  // or the rider's, lies over all of that box. Otherwise (no plate read at all, then or now; a plate read before that
  // the reader cannot place now; or another plate read now) the app cannot check that this car's plate is covered, so
  // the photo is OUT (fail closed, per photo), with the reason on screen, and there are exactly two ways back, both
  // taken by the rider in this dialog after seeing that reason: a cover drawn on that photo now (covers kept from an
  // earlier session do not count), or a tap on "No plate shows in this photo". Either is said on the record's own lines
  // and kept in follow.record. Plates of other cars that the detectors covered never count for the reported car.
  // plateRead: the plate stored for that photo. covers: planCovers() for it, the reader's box included.
  // read: the reader's answer at record time, { plate, box } (box from readBoxOf), or null.
  // now: { drawn: the covers the rider drew on this photo in this dialog, in picture pixels, W: the picture's width,
  //   noPlate: the rider tapped "No plate shows" }. A drawn cover counts only when it is plate-sized (lib/redact.js
  //   plateSizedCover: 2% by 1% of the width): a tap or a sliver anywhere does not put the photo back.
  // -> { in, why: '' | 'plate' | 'unchecked', on, byRider, noPlate, note }
  // on: 'box' (the reader's box was tested), or why it could not be: 'none' | 'unread' | 'nobox' | 'other'
  const SLOTS = ['first', 'second'];
  const PLATE_NOT_FOUND = 'the app read a plate in it but could not find it to cover';
  const PLATE_BACK = 'Drag across the plate to cover it yourself: a cover of your own puts the photo back in.';
  const NO_PLATE = 'No plate shows in this photo';
  const UNCHECKED_BACK = `To put it back in, drag across the whole plate to cover it yourself (a cover smaller than a plate does not count), or, if no plate shows in it, tap "${NO_PLATE}".`;
  const SMALL_COVER = 'The cover you drew is smaller than a plate, so it does not count: drag across the whole plate.';
  const NOT_CHECKED = 'The plate reader did not check this photo\'s plate: before you share, look again that no plate shows.';
  const RX = () => (typeof module === 'object' && module.exports ? require('./redact.js') : root.TTRedact);
  // the reader's box for one picture W x H, kept inside it; null when there is none or it is not a box
  function readBoxOf(res, W, H) {
    const b = res && res.box; if (!b) return null;
    const v = [b.x1, b.y1, b.x2, b.y2].map(Number); if (!v.every(isFinite) || !(W > 0) || !(H > 0)) return null;
    const x1 = Math.max(0, Math.min(v[0], v[2])), y1 = Math.max(0, Math.min(v[1], v[3])), x2 = Math.min(W, Math.max(v[0], v[2])), y2 = Math.min(H, Math.max(v[1], v[3]));
    return x2 - x1 >= 2 && y2 - y1 >= 2 ? { x1, y1, x2, y2 } : null;
  }
  const GATE_WHY = {
    none: 'The app read no plate in this photo, when it was taken or now, so it could not check that a cover lies on the plate.',
    unread: 'The plate reader did not find the plate again in this photo, so the app could not check that a cover lies on it.',
    nobox: 'The plate reader read the plate but did not say where it is in this photo, so the app could not check that a cover lies on it.',
    other: 'The plate reader read another plate in this photo this time, so the app could not check that a cover lies on the plate it read before.',
  };
  function photoGate(plateRead, covers, read, now = {}) {
    const cs = covers || [], stored = normPlate(plateRead), got = normPlate(read && read.plate), box = read && read.box;
    if (box && got && (!stored || got === stored)) {
      const X = RX();
      if (X.fullyCovered(box, cs.filter(c => c.by === 'auto'))) return { in: true, why: '', on: 'box' };
      if (X.fullyCovered(box, cs)) return { in: true, why: '', byRider: true, on: 'box' };
      return { in: false, why: 'plate', on: 'box' };
    }
    const on = !got ? (stored ? 'unread' : 'none') : stored && got !== stored ? 'other' : 'nobox', why = GATE_WHY[on];
    if (now && now.noPlate) return { in: true, why: '', on, noPlate: true, note: `${why} It is in because you said no plate shows in it. ${NOT_CHECKED}` };
    const drawn = now && Array.isArray(now.drawn) ? now.drawn : [];
    if (drawn.some(b => RX().plateSizedCover(b, now.W))) return { in: true, why: '', on, byRider: true, note: `${why} It is in because you drew a cover on it now: check that the plate is under it.` };
    return { in: false, why: 'unchecked', on, note: drawn.length ? `${why} ${SMALL_COVER}` : why };
  }
  // how a photo the app could not check went in, for the record's lines: 'cover' | 'noplate' | ''
  const handOf = g => (g && g.in && g.on && g.on !== 'box' ? (g.noPlate ? 'noplate' : g.byRider ? 'cover' : '') : '');
  // ---------- how well the covers were measured (tools/bench/HIDING-RESULTS.md, seen on the data, on a laptop) ----------
  // One place, so a later measurement changes these numbers and nothing else.
  // Faces, with the covers as they are now (the size limits of the third measurement): 30 street photos the app had
  // never seen, labelled and counted by someone who did not build the covers, and the covered pictures looked through
  // by another: the covers left 2 of 69 faces visible (95% interval 0.8 to 10%), a taxi driver behind his windshield
  // and a driver behind a side window, both in shadow. On all three sets of photos (86 photos, 259 faces) every face
  // these covers leave visible is in shadow behind glass, so the rider is told where to look hardest. Before the size
  // limits: 1 of 93 on another 30 photos.
  // No picture was more than a quarter covered (the most 19%, the median 3%), so nothing is said about blacked-out area
  // (blackMedianPct 0); the second measurement's "over 12% in half of them" was before the size limits.
  // Faces behind glass, across all four face measurements with the covers as they are now (HIDING-RESULTS.md, top
  // section, 2026-12-22): 4 of 8 on the three development sets and 1 of 13 on the 35 held-out photos of the fourth, so
  // 5 of 21 faces behind a windshield or a window stayed visible, against 2 of the 307 other faces (0 of 251 and 2 of
  // 56). tuned: some of these sets were used to tune the covers. About one in four, so the warning says "sometimes"
  // and gives the figure in the next sentence. A driver behind the windshield of the reported car is this app's own
  // scene, so the warning leads with it. `faces` stays the third measurement's held-out figure.
  // Plates: all 67 plates in daylight test photos where the plate was the main subject; the plate detector was chosen
  // on those photos. Dark or rainy photos, and phone photos, were never measured.
  const HIDING = {
    faces: { left: 2, of: 69, photos: 30, unseen: true, outsider: true, missed: 'both in shadow behind glass', lookAt: '', blackMedianPct: 0 },
    glass: { left: 5, of: 21, otherLeft: 2, otherOf: 307, tuned: true },
    plates: { hidden: 67, of: 67, daylight: true, mainSubject: true, chosenOn: true },
    never: 'Dark or rainy photos, and phone photos, were never measured.',
  };
  // the notice above the two pictures: plain words, the measured figures, what was missed, where to look, what was never
  // measured. "1 of 93 faces" and "3 of 93 faces" both read right; `missed` says what was missed, in the measurement's
  // words; `lookAt` is where the rider should look hardest, because that is where the misses were. With `glass`, the
  // warning leads with faces behind glass and tells the rider to look at the car's windshield and windows.
  function hidingWarning(h = HIDING) {
    const f = h.faces, p = h.plates, g = h.glass;
    const where = `On ${f.photos} street photos${f.unseen ? ' it had never seen' : ''}${f.outsider ? ', counted by someone who did not build it' : ''}`;
    const look = f.lookAt ? ` Look hardest at ${f.lookAt}.` : '';
    const black = f.blackMedianPct ? ` Its covers also black out a lot: over ${f.blackMedianPct}% of the picture in half of them.` : '';
    const plates = p.hidden === p.of ? `all ${p.of} plates` : `${p.hidden} of ${p.of} plates`;
    const photos = `${p.daylight ? 'daylight ' : ''}test photos${p.mainSubject ? ' where the plate was the main subject' : ''}`;
    const held = `${where}, it left ${f.left} of ${f.of} faces at least partly visible${f.missed ? ` (${f.missed})` : ''}.${look}${black}`;
    const glass = g ? `In its test photos ${g.left} of ${g.of} such faces stayed visible, while ${g.otherLeft ? `${g.otherLeft} of ${g.otherOf} other faces did${g.tuned ? ' (some of those photos were used to tune it)' : ''}` : `every other face, ${g.otherOf} of them${g.tuned ? ' (most in photos it was tuned on)' : ''}, was covered`}. Before you share, look at the car's windshield and windows and cover any face you see. ` : '';
    return [g ? 'The app sometimes does not cover a face behind a windshield or a window, and it can miss a plate.' : 'The app misses some faces, and it can miss a plate.',
      glass + held,
      `It covered ${plates} in ${photos}${p.chosenOn ? ', the photos its plate detector was chosen on' : ''}. ${h.never}`];
  }
  const TICK = 'I looked at both pictures: no plate and no face shows';
  // The dialog's status line while a record's photos are covered. Covering one 1920 px photo took about 6 s on a laptop
  // (3 to 11 s) and takes several times longer on a phone, so the line says which photo it is on and that it can take a
  // minute or two: a slow phone is not a hang. Nothing is timed out for being slow. stage: 'read' (the plate reader
  // finds the plate again), 'load' (the detectors start), 'cover' (plates and faces); i of n: the photo's place.
  const SLOW = 'This can take a minute or two on a phone.';
  function coverStatus(stage, slot, i, n) {
    const which = `the ${slot} photo${n > 1 ? ` (${i} of ${n})` : ''}`;
    if (stage === 'read') return `Finding the plate in ${which} again. ${SLOW}`;
    if (stage === 'load') return `Starting the plate and face detectors, on this phone. ${SLOW}`;
    return `Covering plates and faces in ${which}, on this phone. ${SLOW}`;
  }

  // the words in a left-out photo's place, on the record and in the dialog
  const leftOutText = why => (why === 'plate' ? `Left out: ${PLATE_NOT_FOUND.replace(' in it ', ' in this photo ')}.` : why === 'unchecked' ? 'Left out: the app could not check that the plate in this photo is covered.' : 'Left out: plates and faces could not be covered on this phone.');
  // the record's line for a photo that is out because its plate cover could not be checked, or that went in by the
  // rider's own hand (handOf)
  const UNCHECKED_OUT = s => `The ${s} photo is left out: the app could not check that its plate is covered.`;
  const handLine = (s, h) => (h === 'cover' ? `The app could not check the plate cover in the ${s} photo: the person who made it covered the plate by hand.`
    : h === 'noplate' ? `The app could not check the plate cover in the ${s} photo: the person who made it says no plate shows in the ${s} photo.` : '');

  // ---------- the record's facts and its three lines (what it shows, what it rests on, what it does not show) ----------
  // extra: { reads, firstPhoto, withRef, covers: { first, second } (true when the picture is in),
  //          why: { first, second } ('detectors' | 'plate' | 'unchecked' | 'nophoto': why a photo is out),
  //          hand: { first, second } (handOf: a photo the app could not check, put in by the rider), context: { precinct, minute },
  //          checked: the rider ticked that they looked at both pictures (the record says so only then) }
  function recordFacts(r, ev, extra = {}) {
    if (!ev || !ev.record) return null;
    if (ev.demoted) { r = { ...r }; delete r.city; }
    const cl = ev.closing, x = ev.look, k = x.k, c = r.city || null, g = grade(r, ev, extra), v = R.VMAP[r.violation];
    const key = c && c.key ? String(c.key) : '';
    const reads = extra.reads || {}, n1 = normPlate((reads.first || { plate: r.plate }).plate), n2 = normPlate((reads.second || { plate: k.plate }).plate);
    const plateLine = n1 && n2 && n1 === n2 ? 'Same plate read in both photos (the plate is not printed here).' : !n2 ? 'The plate could not be read in the second photo.' : !n1 ? 'The plate could not be read in the first photo.' : 'The app read different plates in the two photos.';
    const accTxt = [x.spot.acc1, x.spot.acc2].every(a => a != null) ? `GPS ±${Math.round(x.spot.acc1)} m and ±${Math.round(x.spot.acc2)} m` : 'GPS accuracy not recorded for every point';
    const ck = k.clock && isFinite(+k.clock.offsetMs) ? k.clock : null;
    const clockLine = ck ? `Phone clock checked against a web server ${fmtAt(ck.at)}: ${clockWords(ck)}.` : 'Phone clock not checked against a server.';
    const facts = {
      headline: ev.headline,
      draft: ev.draft ? "DRAFT: the closing time was entered by the rider from 311's message. The city has not published it yet." : '',
      grade: g.grade, reasons: g.reasons,
      place: placeBlock(r),
      reported: `${v ? v.label : 'Illegal parking'}, sent to 311 ${fmtAt(r.sentAt || r.createdAt)}.`,
      // what is known, never what 311 did: no row is matched (none found, or the one found is another report's pick)
      logged: c && c.created ? `311 logged it ${fmtAt(c.created)}.` : ev.demoted ? 'No city row is matched to this report: the one the app found is picked for another of the rider\'s reports.' : 'No city row is matched to this report yet.',
      source: key ? `NYC Open Data, 311 Service Requests, unique key ${key}${ev.match && ev.match.sr ? ' (found by an older version of the app by 311 number; not confirmed)' : ev.match.kind === 'time-place' ? ' (a possible match by time and place)' : ' (chosen by the rider as theirs)'}.` : '',
      ref: extra.withRef && String(r.ref || '').trim() ? `Rider's 311 number: ${String(r.ref).trim()}.` : '',
      closed: cl.src === 'city' ? `NYPD closed it ${fmtAt(cl.at)}${c && c.created ? `, ${fmtMin(minsBetween(c.created, cl.at))} after 311 logged it` : ''}.` : `Closed ${fmtAt(cl.at)}, by the rider's note of 311's message (not yet published by the city).`,
      words: cl.words ? `"${String(cl.words).trim()}"` : (w => `${cap(w.why)}${w.label ? `; ${w.label}` : ''}.`)(wordless(cl)),
      photo1: `First photo: ${fmtAt(R.fromLocalInput(r.observedAt) || r.createdAt)}, when reported.`,
      photo2: `Second photo: ${fmtAt(x.at)}, ${fmtMin(x.afterMin)} after the closing, ${Math.round(x.spot.d)} m from the first (${accTxt}).`,
      plateLine, clockLine,
      timeLine: k.timeSource === 'exif' ? "Second photo's time from the camera's own record." : "Second photo's time from the phone's clock (the photo carries none of its own).",
      standing: 'A closing time is when NYPD entered a result. The city does not publish whether or when an officer came.',
      // never "everything is hidden": the detectors miss some faces, so the record says who checked the covers
      footer: extra.covers && extra.covers.first === false && extra.covers.second === false ? "Made on the rider's phone by TattleTale NYC. Not checked by anyone else. It holds no photo."
        : extra.checked ? "Made on the rider's phone by TattleTale NYC. Plates and faces in it were covered by the app and checked by the person who made it; no one else has checked it."
          : "Made on the rider's phone by TattleTale NYC. Plates and faces in it were covered by the app; the person who made it has not checked the covers, and no one else has.",
    };
    const out = s => !!(extra.covers && extra.covers[s] === false), why = s => (extra.why && extra.why[s]) || 'detectors';
    const noPhotos = out('first') && out('second'), secondOut = out('second'), phrase = closingPhrase(cl.label, cl.words);
    const closedTxt = phrase ? `closed by NYPD ${fmtAt(cl.at)} as "${phrase}"${cl.src === 'rider' ? " (by the rider's note)" : ''}` : cl.src === 'rider' ? `closed ${fmtAt(cl.at)} by the rider's note of 311's message (${cl.pasted ? "311's words stay on the phone" : "311's words not entered"})` : `closed by NYPD ${fmtAt(cl.at)} ${saidAs(cl)}`;
    facts.shows = `Shows: ${key ? `city row ${key}` : 'a complaint'} ${closedTxt}, and ${secondOut ? 'the facts of ' : ''}a photo ${fmtMin(x.afterMin)} later of a car still parked at the same spot${n1 && n1 === n2 ? ', with the same plate read' : ''}${secondOut ? (why('second') === 'nophoto' ? ' (no copy of the photo was kept)' : ' (the photo itself stays on the phone)') : ''}.`;
    facts.restsOn = `Rests on: ${key ? `the city's public row (NYC Open Data, 311 Service Requests, unique key ${key})` : "the rider's note of 311's closing message"}; this phone's clock (${ck ? 'checked against a server' : 'not checked'}) and GPS; the app's plate read.`;
    facts.notShown = `Does not show: whether or when an officer came; whether the car left and came back between the closing and the photo; ${ev.match && ev.match.kind === 'rider' ? "that the city row is the rider's own (the rider chose it after comparing)" : ev.match && ev.match.sr ? "that the city row is the rider's own complaint (an older version of the app found it by 311 number, which is not the city's key)" : "that the city row is the rider's own complaint (it was matched by time and place)"}.`;
    facts.context = [extra.context && extra.context.precinct ? precinctSentence(extra.context.precinct, c) : '', extra.context && extra.context.minute ? sameMinuteSentence(extra.context.minute) : ''].filter(Boolean);
    // why a photo is not in the picture ('nophoto': none was kept, said in its place and in the grade)
    facts.coverNote = [SLOTS.some(s => out(s) && why(s) === 'detectors') ? 'A photo is left out: plates and faces could not be covered on this phone.' : '',
      ...SLOTS.filter(s => out(s) && why(s) === 'plate').map(s => `The ${s} photo is left out: ${PLATE_NOT_FOUND}.`),
      ...SLOTS.filter(s => out(s) && why(s) === 'unchecked').map(UNCHECKED_OUT),
      ...SLOTS.filter(s => !out(s)).map(s => handLine(s, extra.hand && extra.hand[s]))].filter(Boolean).join(' ');
    return facts;
  }

  // ---------- context from the city's own data (D) ----------
  const q = s => String(s || '').replace(/'/g, "''");
  // bins of whole minutes from logging to closing, counted with the seconds (TTReport.SECS_SQL): '0-4' is under 300 s
  const BINS = [[5, '0-4'], [10, '5-9'], [30, '10-29'], [60, '30-59'], [120, '60-119'], [180, '120-179']];
  const binExpr = () => `case(${BINS.map(([m, l]) => `${R.SECS_SQL}<${m * 60},'${l}'`).join(',')},true,'180+')`;
  const BIN_ORDER = [...BINS.map(b => b[1]), '180+'];
  // how this precinct closed this kind of complaint over the last 12 months, by closing words and minutes to close
  function precinctQueryUrl(c, now) {
    if (!c || !c.precinct || !c.descriptor) return '';
    const since = R.toLocalInput(new Date(ms(now) - 365 * 864e5)), b = binExpr();
    const where = `complaint_type='Illegal Parking' AND descriptor='${q(c.descriptor)}' AND police_precinct='${q(c.precinct)}' AND created_date>'${since}' AND closed_date IS NOT NULL`;
    return `${R.SODA}?$select=${encodeURIComponent(`resolution_description,${b} as bin,count(*) as n`)}&$where=${encodeURIComponent(where)}&$group=${encodeURIComponent(`resolution_description,${b}`)}&$limit=500`;
  }
  // the closings are counted by the city's words in their short quoted form (closingPhrase), never by the app's labels
  function parsePrecinct(rows) {
    let total = 0; const bins = Object.fromEntries(BIN_ORDER.map(b => [b, 0])), phrases = {};
    for (const row of rows || []) {
      const n = +row.n || 0; if (!n) continue; total += n;
      if (row.bin in bins) bins[row.bin] += n;
      const p = closingPhrase('', row.resolution_description); phrases[p] = (phrases[p] || 0) + n;
    }
    let cum = 0, median = ''; for (const b of BIN_ORDER) { cum += bins[b]; if (!median && total && cum >= total / 2) median = b; }
    return { total, f5: bins['0-4'], median, phrases: Object.entries(phrases).sort((a, b) => b[1] - a[1]) };
  }
  const pct = (a, n) => { const v = n ? 100 * a / n : 0; return v > 0 && v < 1 ? '<1' : v < 10 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v)); };
  function precinctSentence(p, c) {
    if (!p || !p.total) return '';
    const who = precinctName(c && c.precinct) || 'this precinct';
    const med = p.median === '180+' ? '3 hours or more' : p.median === '0-4' ? 'under 5 minutes' : p.median ? `between ${p.median.replace('-', ' and ')} minutes` : '';
    const top = (p.phrases || []).slice(0, 4).map(([ph, n], i) => `${pct(n, p.total)}% ${i ? '' : 'closed '}${ph ? `as "${ph}"` : 'with no closing words'}`).join(', ');
    return `In the last 12 months, ${who} closed ${p.total.toLocaleString('en-US')} "${c.descriptor}" complaints: ${pct(p.f5, p.total)}% within 5 minutes of 311 logging them${med ? `, and the middle one took ${med}` : ''}${top ? `; ${top}` : ''}. (NYC Open Data)`;
  }
  // the illegal-parking complaints in the same precinct whose closing was entered within 60 seconds of this one's
  function sameMinuteQueryUrl(c) {
    if (!c || !c.precinct || !c.closed) return '';
    const t = ms(c.closed), a = R.toLocalInput(new Date(t - 60e3)), b = R.toLocalInput(new Date(t + 60e3));
    const where = `complaint_type='Illegal Parking' AND police_precinct='${q(c.precinct)}' AND closed_date between '${a}' and '${b}'`;
    return `${R.SODA}?$select=${encodeURIComponent('unique_key,closed_date,incident_address,intersection_street_1,intersection_street_2,latitude,longitude')}&$where=${encodeURIComponent(where)}&$limit=500`;
  }
  const addrOf = x => String(x.incident_address || (x.intersection_street_1 ? `${x.intersection_street_1} & ${x.intersection_street_2 || ''}` : '')).replace(/\s+/g, ' ').trim().toUpperCase();
  function parseSameMinute(rows, c) {
    const others = (rows || []).filter(x => x && String(x.unique_key) !== String(c.key));
    const addrs = new Set(others.map(addrOf).filter(Boolean));
    let maxM = null; for (const x of others) { const d = metres({ lat: x.latitude, lon: x.longitude }, c); if (d != null && (maxM == null || d > maxM)) maxM = d; }
    return { others: others.length, addresses: addrs.size, maxM: maxM == null ? null : Math.round(maxM) };
  }
  // How common that is: study table S19 (research/closed-still-there/STUDY-RESULTS.md, seen on the data, the city's
  // table as it stood on 2026-12-15). Of NYPD's closings with no ticket (the four texts of NO_TICKET: "observed no
  // criminal violation upon their arrival", "no evidence of a criminal violation at that time", "police action was not
  // necessary", "corrected without the need to issue a summons") of the eight kinds of complaint the app sends, logged
  // 2025-12-01 to 2026-11-30, with a precinct: how many had this many other illegal-parking closings entered in the
  // same precinct within 60 seconds either way (the window of sameMinuteQueryUrl). A later measurement changes only this.
  const SAME_MINUTE = { window: 'December 2025 to November 2026', of: 413606, none: 256934, one: 93395, twoThree: 48349, fourUp: 14928 };
  // "about 4 in 10" (20% or more), "about 15 in 100" (less)
  const aboutIn = (n, of) => { const v = of ? n / of : 0; return v >= 0.2 ? `about ${Math.round(v * 10)} in 10` : `about ${Math.round(v * 100)} in 100`; };
  // the base rate for a count of others: the share with that many or more (the table's bins: 0, 1, 2-3, 4+)
  function sameMinuteBase(others, b = SAME_MINUTE) {
    const [n, what] = !others ? [b.none, 'no other closing'] : others === 1 ? [b.of - b.none, 'at least one other'] : others <= 3 ? [b.twoThree + b.fourUp, 'two or more others'] : [b.fourUp, 'four or more others'];
    return `For comparison, of NYPD's closings with no ticket of the kinds of complaint this app sends, logged ${b.window}, ${aboutIn(n, b.of)} had ${what} entered within 60 seconds in their precinct.`;
  }
  function sameMinuteSentence(s) {
    if (!s) return '';
    if (!s.others) return `No other illegal-parking complaint in this precinct had its closing entered within 60 seconds of this one. ${sameMinuteBase(0)} (NYC Open Data)`;
    const far = s.maxM == null ? '' : s.maxM >= 1000 ? ` up to ${(s.maxM / 1000).toFixed(1)} km from this one` : ` up to ${s.maxM} m from this one`;
    return `NYPD's closing of this complaint was entered within 60 seconds of ${plural(s.others, 'other illegal-parking complaint', 'other illegal-parking complaints')} in the same precinct, at ${plural(s.addresses, 'address', 'addresses')}${far}. ${sameMinuteBase(s.others)} (NYC Open Data)`;
  }

  // ---------- when NYPD enters these closings, and so when a look is likely to come after one ----------
  // Study table S18 (research/closed-still-there/STUDY-RESULTS.md, seen on the data, the city's table as it stood on
  // 2026-12-15): of NYPD's closings with no ticket (the four texts of NO_TICKET) of the eight kinds of complaint the app
  // sends, logged 2025-12-01 to 2026-11-30, how many were entered within 1, 2 and 3 hours of 311 logging the complaint;
  // half took 96.5 minutes or more (bike lane 67.5). The 2-hour count is not a cell of S18: it was counted afterwards on
  // the same rows (EVIDENCE-DESIGN.md, section 5, point 6). The times run from 311's logging, which comes after the
  // send: so "usually before the closing" is, if anything, understated for a look timed from the send.
  // A later measurement changes only this.
  const CLOSED_BY = { window: 'December 2025 to November 2026', of: 415651, h1: 146627, h2: 236343, h3: 287344, medianMin: 96.5 };
  // the offer's note while no closing is known, by minutes since the send: under 90 (below the median) a look usually
  // comes before NYPD's closing; from 90 minutes to 3 hours, often after it. After 3 hours nothing is said: a look then
  // is often more than 3 hours after the closing, too late to count (AFTER.maxMin).
  const OFFER_NOTE = { usuallyBeforeMin: 90, oftenAfterMaxMin: 180 };
  function offerNote(o) {
    if (!o || o.closing) return '';
    return o.agoMin < OFFER_NOTE.usuallyBeforeMin ? "Now is usually before NYPD's closing" : o.agoMin <= OFFER_NOTE.oftenAfterMaxMin ? "Now is often after NYPD's closing" : '';
  }
  const pctOf = (n, of) => Math.round(100 * n / of);

  // ---------- the offer of a second look, on the Report screen ----------
  // pos: the phone's fix now { lat, lon, acc }. -> { r, d, agoMin, limit, closing } for the nearest report it applies
  // to, or null (closing: a closing is known for it, the city's or the rider's note)
  function offerFor(r, pos, now) {
    if (!r || r.kind === 'idling' || !R.isTracked(r) || !hasPt(r) || follow(r).dismissed) return null;
    const s = sentMs(r), age = minsBetween(s, now); if (!(age >= OFFER.minMin && age <= OFFER.hours * 60)) return null;
    const cl = closingOf(r), looks = looksOf(r);
    if (cl) {
      if (labelKind(cl.label) !== 'noticket' || minsBetween(cl.at, now) > AFTER.maxMin) return null;
      if (looks.some(x => x.at > cl.at && (x.seen === 'there' || x.seen === 'gone'))) return null;
    } else if (looks.length && minsBetween(looks[looks.length - 1].at, now) < OFFER.againMin) return null;
    const d = metres(r, pos), limit = spotLimit(r.acc, pos.acc);
    return d != null && d <= limit ? { r, d: Math.round(d), agoMin: Math.round(age), limit, closing: !!cl } : null;
  }
  function nearbyOffer(reports, pos, now) {
    if (!hasPt(pos) || !(accOf(pos.acc) != null && pos.acc <= OFFER.maxAccM)) return null;
    let best = null; for (const r of reports || []) { const o = offerFor(r, pos, ms(now)); if (o && (!best || o.d < best.d)) best = o; }
    return best;
  }
  // the rider is standing on the block: no borough, so the line stays short above the camera
  const offerLine = o => `${placeBlock({ ...o.r, borough: '' })}: you reported a car here ${fmtMin(o.agoMin)} ago. Still there?`;
  // after the send: when a look is likely to count (CLOSED_BY)
  const AFTER_SEND = 'If you pass this spot again within a day, the app offers a quick photo. A look in the first hour usually comes before NYPD closes the complaint, which by itself makes no record; one 2 to 3 hours after sending is more likely to come after the closing. If NYPD closes it with no ticket, a photo taken after the closing can show whether the car was still there.';
  // under the look buttons while no closing is known: why a look now can count, and when one is likely to
  const LOOK_NOW = `The city's data shows NYPD's closing later (about a day, seen once, not measured). A photo, or "It's gone", from this spot now counts if it turns out to be after the closing and within ${AFTER.maxMin / 60} hours of it; one before the closing makes no record by itself. Of NYPD's closings with no ticket, ${pctOf(CLOSED_BY.h1, CLOSED_BY.of)}% were entered within an hour of 311 logging the complaint, ${pctOf(CLOSED_BY.h2, CLOSED_BY.of)}% within 2 hours and ${pctOf(CLOSED_BY.h3, CLOSED_BY.of)}% within 3 (complaints logged ${CLOSED_BY.window}).`;

  // ---------- counting: records, and every later look after a closing (still there, gone, could not tell) ----------
  function tally(reports, ctx = {}) {
    const t = { reports: 0, sent: 0, ready: 0, maybe: 0, waiting: 0, choose: 0, notFound: 0, taken: 0, open: 0, closed: 0, looks: { there: 0, gone: 0, unsure: 0 }, looksNoTicket: { there: 0, gone: 0, unsure: 0 } };
    // a city row two of the rider's reports are on is one closing: counted once (the first report on it)
    const index = indexOf(ctx) || cityIndex(reports), counted = new Set();
    for (const r of reports || []) {
      if (!r || r.kind === 'idling') continue; t.reports++;
      const ev = evaluate(r, { ...ctx, cityIndex: index }); if (!ev || ev.id === 'not-sent') continue;
      t.sent++;
      // a row another report picked is not this report's (viewOf): its closing is counted on the report that picked it
      const v = viewOf(r, index).r;
      const cl0 = ev.closing, key = cl0 && cl0.key != null && String(cl0.key) !== '' ? String(cl0.key) : '', again = !!key && counted.has(key);
      if (key) counted.add(key);
      // a record-ready report whose city row was found by time and place only, not picked: counted apart
      if (ev.id === 'ready') { if (again) { /* that closing is counted already */ } else if (!ev.draft && ev.match && ev.match.kind === 'time-place') t.maybe++; else t.ready++; }
      else if (ev.id === 'ambiguous') t.choose++;
      else if (ev.id === 'not-found') t.notFound++;
      else if (ev.id === 'taken') t.taken++;
      else if (ev.id === 'open') t.open++;
      else if (['wait-city', 'not-yet'].includes(ev.id)) t.waiting++;
      const cl = closingOf(v); if (!cl || again) continue;
      t.closed++;
      for (const x of looksAfter(v, cl)) {
        if (!(x.afterMin > 0 && x.afterMin <= AFTER.maxMin) || (x.spot.known && !x.spot.same)) continue;
        t.looks[x.seen]++; if (labelKind(cl.label) === 'noticket') t.looksNoTicket[x.seen]++;
      }
    }
    return t;
  }
  // the line at the top of My reports. -> { tone, text } ('' text when there is nothing to say)
  function summaryLine(reports, ctx = {}) {
    const t = tally(reports, ctx), out = [];
    if (!t.sent) return { tone: 'warn', empty: true, text: "No report has gone to 311 yet. Once one has, this page follows it: when NYPD closes it, the city's time and words appear here, and a look at the same spot afterwards shows whether the car was still there." };
    if (t.ready) out.push(`${plural(t.ready, 'report', 'reports')} closed by NYPD with no ticket in the closing, and your photo after ${t.ready === 1 ? 'the' : 'each'} closing shows a car still parked at the spot.`);
    if (t.maybe) out.push(`${plural(t.maybe, 'possible match', 'possible matches')} (${t.maybe === 1 ? 'a city row' : 'city rows'} found by time and place, not yet picked as yours): closed by NYPD with no ticket in the closing, and your photo after ${t.maybe === 1 ? 'the' : 'each'} closing shows a car still parked at the spot.`);
    const n = t.looks.there + t.looks.gone + t.looks.unsure;
    if (n) out.push(`${plural(n, 're-check', 're-checks')} within ${AFTER.maxMin / 60} hours after a closing: ${[t.looks.there && `${t.looks.there} still there`, t.looks.gone && `${t.looks.gone} gone`, t.looks.unsure && `${t.looks.unsure} could not tell`].filter(Boolean).join(', ')}.`);
    if (t.choose) out.push(`${plural(t.choose, 'report needs', 'reports need')} you to pick its city row.`);
    if (t.waiting) out.push(`${plural(t.waiting, 'report is', 'reports are')} waiting for the city's data.`);
    if (t.taken) out.push(`${plural(t.taken, 'report has', 'reports have')} only a city row you picked for another report.`);
    if (t.notFound) out.push(`${plural(t.notFound, 'report was', 'reports were')} not found in the city's data.`);
    return { tone: t.ready ? 'bad' : 'warn', text: out.join(' ') || 'Nothing new from the city.', tally: t };
  }

  // ---------- a row that can be pooled later (E): no plate, photo, face, name, 311 number or exact coordinates ----------
  const band = (v, edges, unit) => { if (v == null || !isFinite(v)) return 'unknown'; for (let i = 0; i < edges.length; i++) if (v <= edges[i]) return `${i ? edges[i - 1] : 0}-${edges[i]} ${unit}`; return `over ${edges[edges.length - 1]} ${unit}`; };
  const distBand = d => band(d, [15, 30, 50, 100], 'm');
  const accBand = a => band(a, [10, 25, 50], 'm');
  const localMin = t => (isFinite(ms(t)) ? R.toLocalInput(new Date(ms(t))).slice(0, 16) : '');
  // one row per report with a closing and at least one look after it; ctx: { now, appVersion }
  function poolRow(r, ctx = {}) {
    if (!r || r.kind === 'idling') return null;
    // with the rider's other reports (ctx.reports or ctx.cityIndex), a row another report picked is not this one's
    const ev = evaluate(r, ctx); r = viewOf(r, indexOf(ctx)).r;
    const cl = closingOf(r); if (!ev) return null;
    if (!cl) {
      // a record was made, and the closing it rested on is no longer this report's: the record's hashes are kept,
      // with no city key (the row is another report's) and the reason
      const made = follow(r).record; if (!(made && made.madeAt)) return null;
      const h = made.hashes || {}, blank = Object.fromEntries(POOL_COLS.map(k => [k, '']));
      return { ...blank, format: FORMAT, version: VERSION, borough: R.titleCase(r.borough || ''), match: 'none', looks_after_close: [], grade: '', reasons: ['major:record-out-of-date'],
        record_made: true, sha256_record: h.record || '', sha256_photo1: h.first || '', sha256_photo2: h.second || '', app: ctx.appVersion || '' };
    }
    const looks = looksAfter(r, cl).filter(x => x.afterMin > 0 && !(x.spot.known && !x.spot.same));
    const rec = follow(r).record || null; if (!looks.length && !rec) return null;
    const first = ev.look || looks[0] || null, c = r.city || {}, m = ev.match || matchOf(r);
    const g = ev.record ? grade(r, ev, rec ? { reads: rec.reads, firstPhoto: rec.firstPhoto } : {}) : null;
    const k = first ? first.k : {}, ck = k.clock && isFinite(+k.clock.offsetMs) ? k.clock : null;
    const worstAcc = first && first.spot.known && first.spot.acc1 != null && first.spot.acc2 != null ? Math.max(first.spot.acc1, first.spot.acc2) : null;
    const plate = first ? (first.plate === 'same' ? 'yes' : first.plate === 'other' ? 'no' : 'unreadable') : 'unreadable';
    return {
      format: FORMAT, version: VERSION, event: c.key ? `nyc-311/erm2-nwe9/${c.key}` : '', city_key: c.key ? String(c.key) : '',
      descriptor: c.descriptor || (R.VMAP[r.violation] ? R.VMAP[r.violation].detail : ''), descriptor_2: c.descriptor2 || '',
      precinct: (String(c.precinct || '').match(/\d+/) || [''])[0], borough: R.titleCase(r.borough || ''),
      city_logged: c.created || '', city_closed: c.closed || '', closing_source: cl.src, closing_label: cl.label, closing_words: cl.words || '',
      match: m.kind === 'rider' ? 'rider' : m.kind === 'time-place' ? 'time-place' : 'none', candidates: m.n == null ? '' : m.n,
      seen: first ? first.seen : '', seen_at: first ? localMin(first.at) : '', seen_after_close_min: first ? Math.round(first.afterMin) : '',
      distance_band: first && first.spot.known ? distBand(first.spot.d) : 'unknown', accuracy_band: accBand(worstAcc),
      same_plate: plate, time_source: k.timeSource === 'exif' ? 'camera' : first ? 'phone' : '',
      clock_checked: ck ? 'yes' : 'no', clock_offset_s: ck ? Math.round(+ck.offsetMs / 1e3) : '',
      looks_after_close: looks.map(x => ({ seen: x.seen, after_min: Math.round(x.afterMin), distance_band: x.spot.known ? distBand(x.spot.d) : 'unknown' })),
      grade: g ? g.grade : '', reasons: g ? g.reasons.map(x => `${x.level}:${x.code}`) : [],
      record_made: !!(rec && rec.madeAt), sha256_record: rec && rec.hashes ? rec.hashes.record || '' : '',
      sha256_photo1: rec && rec.hashes ? rec.hashes.first || '' : '', sha256_photo2: rec && rec.hashes ? rec.hashes.second || '' : '',
      app: ctx.appVersion || '',
    };
  }
  // A record was made for this report and the report no longer makes one (its city row is now another report's pick,
  // or the pick or the closing it rested on is gone): the record is out of date, and the panel says so. '' otherwise.
  function recordNotice(r, ev) {
    const rec = follow(r).record; if (!rec || !rec.madeAt || !ev || ev.record) return '';
    const key = rec.closing && rec.closing.key ? String(rec.closing.key) : '', t = key && ev.taken ? ev.taken[key] : null;
    return `The record made ${fmtAt(rec.madeAt)} is out of date: ${t ? `it rests on city row ${key}, which you picked for ${ofReport(t)}` : 'the city row or the closing it rested on is no longer this report\'s'}. Do not share it.`;
  }
  // "Save my records as a file": every report's row, one city row written once (the same rule as tally: a picked
  // report holds the row; of several reports on one row, the first)
  function poolRows(reports, ctx = {}) {
    const index = indexOf(ctx) || cityIndex(reports), seen = new Set(), out = [];
    for (const r of reports || []) {
      const row = poolRow(r, { ...ctx, cityIndex: index }); if (!row) continue;
      if (row.city_key) { if (seen.has(row.city_key)) continue; seen.add(row.city_key); }
      out.push(row);
    }
    return out;
  }
  const POOL_COLS = ['format', 'version', 'event', 'city_key', 'descriptor', 'descriptor_2', 'precinct', 'borough', 'city_logged', 'city_closed', 'closing_source', 'closing_label', 'closing_words', 'match', 'candidates', 'seen', 'seen_at', 'seen_after_close_min', 'distance_band', 'accuracy_band', 'same_plate', 'time_source', 'clock_checked', 'clock_offset_s', 'looks_after_close', 'grade', 'reasons', 'record_made', 'sha256_record', 'sha256_photo1', 'sha256_photo2', 'app'];
  function poolCSV(rows) {
    const cell = v => { const s = Array.isArray(v) ? v.map(x => (typeof x === 'object' ? `${x.seen}@${x.after_min}min/${x.distance_band}` : x)).join('; ') : String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return [POOL_COLS.join(','), ...(rows || []).map(r => POOL_COLS.map(c => cell(r[c])).join(','))].join('\n');
  }

  const api = { FORMAT, VERSION, CITY, MATCH, SPOT, AFTER, OFFER, CLOCK, EXIF_AGREE_S, RIDER_DIFF_MIN, NO_TICKET, DONE, UNCLEAR_WHY, SEEN,
    labelKind, atOdds, PHRASES, closingPhrase, closedAs, saidAs, wordless, shortQuote, SLOTS, PLATE_BACK, NO_PLATE, UNCHECKED_BACK, SMALL_COVER, NOT_CHECKED, photoGate, handOf, readBoxOf, GATE_WHY, leftOutText, HIDING, hidingWarning, TICK, SLOW, coverStatus, ms, fmtAt, fmtDay, fmtClock, fmtMin, minsBetween, spotLimit, spotOf, placeBlock, plateOf, normPlate, seenOf,
    checksOf, candidates, applyCheck, choose, unchoose, matchOf, cityIndex, sharedOf, takenBy, move, viewOf, notFound, noteSaidSent, windowOf, saidLater, whenWords, MAYBE_OTHER, closingOf, riderClosed, riderClosedWhy, RIDER_CLOSED_WHY, nextCheckAt, dueForCheck, queryUrl,
    decide, evaluate, headline, grade, clockWords, recordFacts, precinctName,
    precinctQueryUrl, parsePrecinct, precinctSentence, sameMinuteQueryUrl, parseSameMinute, sameMinuteSentence, SAME_MINUTE,
    NOT_FOUND, offerFor, nearbyOffer, offerLine, offerNote, OFFER_NOTE, CLOSED_BY, AFTER_SEND, LOOK_NOW, NO_REF, hasRef, tally, summaryLine, unsettledOutcome, recordNotice, OLD_LIMIT, poolRow, poolRows, windowWords, SAID_MAX_H, poolCSV, POOL_COLS, distBand, accBand };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTFollow = api;
})(typeof self !== 'undefined' ? self : this);
