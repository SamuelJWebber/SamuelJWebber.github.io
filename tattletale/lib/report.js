/* TattleTale NYC: what a report says, when it may go out without review, and what 311 filed.
   Pure functions only (no DOM, no network). A classic script: sets window.TTReport in the browser,
   module.exports under Node, so tools/tests can check every rule without a phone. */
(function (root) {
  'use strict';

  const VIOLATIONS = [
    { key: 'bike_lane', btn: 'Blocking bike lane', label: 'Blocked bike lane', detail: 'Blocked Bike Lane', phrase: 'parked in the bike lane' },
    { key: 'double_traffic', btn: 'Double parked', label: 'Double parked, blocking traffic', detail: 'Double Parked Blocking Traffic', phrase: 'double parked, blocking traffic' },
    { key: 'hydrant', btn: 'Hydrant', label: 'Blocking a hydrant', detail: 'Blocked Hydrant', phrase: 'parked at a fire hydrant' },
    { key: 'crosswalk', btn: 'Crosswalk', label: 'Blocking a crosswalk', detail: 'Blocked Crosswalk', phrase: 'parked in the crosswalk' },
    { key: 'sidewalk', btn: 'On the sidewalk', label: 'Parked on the sidewalk', detail: 'Blocked Sidewalk', phrase: 'parked on the sidewalk' },
    { key: 'bus', btn: 'Bus stop or bus lane', label: 'In a bus stop or bus lane', detail: 'Posted Parking Sign Violation', phrase: 'parked in a bus stop or bus lane' },
    { key: 'double_vehicle', btn: 'Double parked, boxing a car in', label: 'Double parked, blocking a car', detail: 'Double Parked Blocking Vehicle', phrase: 'double parked, blocking in a parked car' },
    { key: 'permit', btn: 'Placard abuse', label: 'Placard or permit misuse', detail: 'Parking Permit Improper Use', phrase: 'parked illegally while displaying a placard or permit' },
    { key: 'posted_sign', btn: 'Other sign violation', label: 'Other posted sign violation', detail: 'Posted Parking Sign Violation', phrase: 'parked against the posted parking sign' },
  ];
  const VMAP = Object.fromEntries(VIOLATIONS.map(v => [v.key, v]));

  // ---------- New York time ----------
  function nyParts(d) { return Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value])); }
  function toLocalInput(d) { if (!d || isNaN(d)) return ''; const p = nyParts(d); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`; }
  function fromLocalInput(s) {
    if (!s) return null; if (/T.*[+-]\d\d:\d\d$/.test(s)) return new Date(s); // a city time with its offset (TTFollow.candidates)
    const [date, time = '00:00:00'] = String(s).split('T'); const [y, m, d] = date.split('-').map(Number); const [hh, mm, ss = 0] = time.split(':').map(Number);
    const guess = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
    for (let i = 0; i < 2; i++) { const p = nyParts(guess); guess.setTime(guess.getTime() - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Date.UTC(y, m - 1, d, hh, mm, ss))); }
    return guess;
  }
  const fmtShort = s => { const d = fromLocalInput(s); return d ? d.toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; };
  const fmtDate = s => { const d = fromLocalInput(s); return d ? d.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: '2-digit', day: '2-digit', year: 'numeric' }) : ''; };
  const fmtTime = s => { const d = fromLocalInput(s); return d ? d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : ''; };
  const titleCase = s => String(s || '').toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase());
  function metersBetween(a, b) { const k = Math.cos(a.lat * Math.PI / 180); return Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * k); }
  const minsBetween = (a, b) => (fromLocalInput(b) - fromLocalInput(a)) / 60e3;

  // ---------- the message ----------
  // Street names come from the city's street map (CSCL), which shortens some words in ways nobody writes them:
  // "GRAND CONC", "BCH 116 ST", "KINGS HWY". 311's own records write them out (GRAND CONCOURSE, BEACH 116 STREET).
  // Those are spelled out here. St, Ave, Pl, Rd, Blvd, E and W stay short: 311 agents and the city's address search
  // read them, and the city's records mix both forms themselves (ST EDWARDS STREET, SAINT EDWARDS STREET).
  const LONG_WORDS = { CONC: 'CONCOURSE', BCH: 'BEACH', CRES: 'CRESCENT', PLZ: 'PLAZA', ALY: 'ALLEY', EXPY: 'EXPRESSWAY', EXPWY: 'EXPRESSWAY', BRG: 'BRIDGE', BRDG: 'BRIDGE', TPKE: 'TURNPIKE', HWY: 'HIGHWAY', TUNL: 'TUNNEL', ESPL: 'ESPLANADE', PROM: 'PROMENADE', GRN: 'GREEN', VLG: 'VILLAGE', TRL: 'TRAIL', HTS: 'HEIGHTS', GDNS: 'GARDENS' };
  const streetName = s => titleCase(String(s || '').trim().split(/\s+/).map(w => LONG_WORDS[w.toUpperCase()] || w).join(' '));
  // The map names some short pieces of road "CONNECTOR", a ramp or a footpath, and leaves some ends unnamed: none of
  // these tells a 311 agent where the car is ("2260 Grand Conc, Bronx, between Connector and E 183 St").
  const NOT_A_CROSS = /^(CONNECTOR|DEAD END)\b|\b(RAMP|EXIT|ENTRANCE|EN|ET|NB|SB|EB|WB|RB|OPAS)\b|\bPED(ESTRIAN)?\b|\bBIKE (PATH|LINK)\b/;
  const crossOk = s => !!String(s || '').trim() && !NOT_A_CROSS.test(String(s).trim().toUpperCase());
  const crossesOf = r => [...new Set([r.crossFrom, r.crossTo].filter(crossOk).map(streetName))];
  function where(r) {
    const st = streetName(r.street), b = titleCase(r.borough);
    if (!st) return '';
    const xs = crossesOf(r), at = (s, tail = '') => [s, b].filter(Boolean).join(', ') + tail;
    if (r.where === 'intersection') return at(xs.length ? `${st} & ${xs[0]}` : st);
    const near = xs.length === 2 ? `, between ${xs[0]} and ${xs[1]}` : xs.length === 1 ? `, near ${xs[0]}` : '';
    return at(`${r.houseNumber ? r.houseNumber + ' ' : ''}${st}`, near);
  }
  // a place that names only a street (no house number, no usable cross street) gets the GPS point as well
  const weakPlace = r => !!r && !!String(r.street || '').trim() && !(r.where !== 'intersection' && r.houseNumber) && !crossesOf(r).length;
  const hasPoint = r => [r.lat, r.lon].every(x => x != null && x !== '' && isFinite(+x));
  const gpsNote = r => (weakPlace(r) && hasPoint(r) ? ` (GPS ${(+r.lat).toFixed(5)}, ${(+r.lon).toFixed(5)})` : '');
  // "I have a photo" only when a full-size photo is actually saved on this phone
  const photoLine = r => r.photoKept ? 'I have a photo.' : 'Photo not kept.';
  // 311 asks for the vehicle's colour, make and model with the plate (KA-01986); vehicleDesc is free text, when given
  const vehicleOf = r => [r.vehicleDesc && String(r.vehicleDesc).trim(), r.plate ? `plate ${r.plate} (${r.plateState})` : 'plate not readable'].filter(Boolean).join(', ');
  function smsBody(r) {
    const v = VMAP[r.violation] || VIOLATIONS[0];
    const lines = [`311 complaint: Illegal Parking - ${v.detail}`];
    lines.push(`Where: ${where(r) ? where(r) + gpsNote(r) : '[address]'}`);
    lines.push(`Vehicle: ${vehicleOf(r)}, ${v.phrase}`);
    lines.push(`Seen: ${fmtShort(r.observedAt)}`);
    lines.push(`Please file this with NYPD. ${photoLine(r)}`);
    return lines.join('\n');
  }
  function webDescription(r) {
    const v = VMAP[r.violation] || VIOLATIONS[0];
    const desc = r.vehicleDesc && String(r.vehicleDesc).trim();
    let s = `A vehicle${desc ? ` (${desc})` : ''}${r.plate ? ` with plate ${r.plate} (${r.plateState})` : ''} was ${v.phrase} at ${where(r)}${gpsNote(r)} on ${fmtDate(r.observedAt)} at ${fmtTime(r.observedAt)}.`;
    if (r.violation === 'bike_lane' && r.hasBikeLane) s += ` This block has a ${r.bikeLane} on the city's street map.`;
    return `${s} ${photoLine(r)}`;
  }
  // a message the user typed keeps their words, but never a photo claim that is no longer true
  function fixPhotoClaim(msg, r) {
    if (r.photoKept) return msg;
    return String(msg || '').replace(/I have a photo\./g, 'Photo not kept.');
  }

  // A detail corrected after the rider changed the text by hand. was, now: the app's own text before and after. The lines
  // the rider left as the app wrote them follow; every other word of the message is theirs and stays.
  function followEdit(msg, was, now) {
    const lines = String(msg || '').split('\n'), a = String(was).split('\n'), b = String(now).split('\n');
    a.forEach((l, i) => { const at = b[i] === l ? -1 : lines.indexOf(l); if (at >= 0) lines[at] = b[i]; });
    return lines.join('\n');
  }

  // ---------- the location gate ----------
  // One tap (or a quick pick from a photo) sends without review only on a fix that is accurate, fresh and on a street.
  const GATE = { accM: 25, ageMs: 15000, matchM: 40 };
  // fix: { acc, ts, matchM, source }  source 'live' (the phone's GPS now) or 'photo' (the photo's own EXIF GPS)
  function sendGate(r, fix, now = Date.now()) {
    const warn = [];
    if (!r || !r.street) return { ok: false, warn: ['No block yet: type the address.'] };
    if (!fix) return { ok: false, warn: ['No GPS fix: check the block.'] };
    const acc = fix.acc == null || !isFinite(fix.acc) ? null : +fix.acc;
    if (acc == null) warn.push(fix.source === 'photo' ? "The photo doesn't record how accurate its GPS was: check the block." : "GPS accuracy unknown: check the block.");
    else if (acc > GATE.accM) warn.push(`GPS is ±${Math.round(acc)} m: check the block.`);
    if (fix.source !== 'photo') {
      const age = fix.ts ? now - fix.ts : Infinity;
      if (!(age <= GATE.ageMs)) warn.push(isFinite(age) ? `GPS fix is ${Math.round(age / 1000)} s old: check the block.` : 'GPS fix time unknown: check the block.');
    }
    const m = fix.matchM == null || !isFinite(fix.matchM) ? null : +fix.matchM;
    if (m == null) warn.push('No street-map match for this point: check the block.');
    else if (m > GATE.matchM) warn.push(`Nearest street on the map is ${Math.round(m)} m away: check the block.`);
    return { ok: warn.length === 0, warn };
  }
  // the fix a report was located with, rebuilt from what the report stored
  const fixOf = r => r && r.locSource ? { acc: r.acc, ts: r.locAt ? Date.parse(r.locAt) : 0, matchM: r.locMatchM, source: r.locSource === 'photo' ? 'photo' : 'live' } : null;

  // ---------- when a plate read may go out in one tap ----------
  // res: what ocr-worker.js returned for one frame. The plate models say themselves when a read is sure (two readers
  // read the same characters, the weakest is likely enough, the format is a known one). The general text reader alone
  // (the plate models did not load) keeps its older rules: sure when it did not need the closer second look.
  const PLATE_MIN_SCORE = 3.4, PLATE_CLEAR_SCORE = 4.8;
  const plateAccepted = res => (res && res.plate && res.score >= PLATE_MIN_SCORE ? res.plate : '');
  // a still photo: there is one read and nothing to compare it with
  const plateSureAlone = res => (res && res.sure != null ? !!res.sure : !(res && res.zoomed));
  // the live camera: agree = how many recent frames read this same plate, this one included
  function plateUnsureLive(res, agree) {
    if (res.sure != null) return !(res.sure && agree >= 2);
    return (!!res.zoomed && agree < 2) || (agree < 2 && res.score < PLATE_CLEAR_SCORE);
  }
  // A one tap needs the plate read again after the photo (app.js tapReport), so the car before's plate cannot go out
  // with the next car's photo. read: the live read as app.js keeps it (cam.live). Its frameAt is when the frame it read
  // was captured (for a dim burst, the earliest frame), never when the read finished: a read takes hundreds of ms and
  // one is nearly always on its way at a tap, so by its finishing time a frame from before the tap would count as
  // "after the photo". shotAt: when the photo burst ended. A read with no frameAt never counts.
  const readAfterShot = (read, plate, shotAt) => !!(read && plate && read.plate === plate && !read.unsure
    && Number.isFinite(read.frameAt) && Number.isFinite(shotAt) && read.frameAt > shotAt);

  // ---------- status ----------
  // opened: Messages (or the 311 website) was opened; nobody saw it sent. texted/web: confirmed sent.
  const SENT = ['texted', 'web'];
  const isSent = r => SENT.includes(r && r.status);
  const isTracked = r => isSent(r) || (r && r.status === 'opened');
  // What a report already texted or filed told 311, against the same report after the rider changed it: the names of the
  // details that differ. The text itself counts only when the rider changed it by hand: the app words it anew in each release.
  const TOLD = ['violation', 'plate', 'plateState', 'vehicleDesc', 'houseNumber', 'street', 'borough', 'crossFrom', 'crossTo', 'where', 'observedAt'];
  function changedSinceSent(was, now) {
    const v = x => String(x ?? '').trim(), out = TOLD.filter(k => v(was[k]) !== v(now[k]));
    if (now.msgTouched && v(was.message) !== v(now.message)) out.push('message');
    return out;
  }
  function srDigits(ref) {
    let d = String(ref || '').trim().replace(/^311\s*[-–]\s*/, '').replace(/\D/g, '');
    if (/^311\d{8}$/.test(d)) d = d.slice(3);
    return d.length >= 6 ? d : '';
  }
  // ---------- the same car tapped twice ----------
  // A text opened in the last 30 minutes for this plate, or for a plate near it (nearPlate: the same plate misread)
  // from within 40 m of this report (both with GPS), or, when either has no GPS, on the same street in the same
  // borough: the same car, or the same car misread. It never goes out in one tap again; the check screen says so, and
  // Text 311 stays there (two cars' plates can be that close).
  // list: the saved reports; r: the report being made; now: ms.
  // -> { prev, near, edits, by } or null (near: not the same plate; edits: how many characters apart; by: 'gps' | 'street')
  const DUP_MS = 30 * 60e3, DUP_NEAR_M = 40;
  // characters to add, drop or change to turn a into b (Levenshtein)
  function plateEdits(a, b) {
    a = String(a || ''); b = String(b || '');
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // A misread of the same plate: one character added, dropped or changed (edit distance 1). Not two: the commonest
  // bike-lane blockers are fleet vans, parked together, whose plates are numbered in sequence (TST2011, TST2044), and
  // two changed characters would stop every one of them after the first; the app's own browser test, a rider
  // reporting such a row, showed it (2026-12-22). A misread of two characters is left to the check of the plate
  // against the photo. A false catch costs only a stop on the check screen.
  const nearLimit = () => 1;
  function nearPlate(a, b) {
    a = String(a || ''); b = String(b || '');
    if (!a || !b || a === b) return 0;
    const d = plateEdits(a, b);
    return d <= nearLimit(a, b) ? d : 0;
  }
  const oneCharOff = (a, b) => nearPlate(a, b) === 1;
  const offWords = n => (n === 1 ? 'one character' : `${n === 2 ? 'two' : n} characters`);
  const hasFix = x => x && x.lat != null && x.lon != null && x.lat !== '' && x.lon !== '' && Number.isFinite(+x.lat) && Number.isFinite(+x.lon);
  const streetKey = x => String((x && x.street) || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const sameStreet = (a, b) => !!streetKey(a) && streetKey(a) === streetKey(b) && (!a.borough || !b.borough || String(a.borough).toUpperCase() === String(b.borough).toUpperCase());
  function sentBefore(list, r, now) {
    if (!r || !r.plate) return null;
    const recent = (list || []).filter(x => x && x.id !== r.id && isTracked(x) && now - Date.parse(x.sentAt || x.createdAt) < DUP_MS);
    const same = recent.find(x => x.plate === r.plate);
    if (same) return { prev: same, near: false, edits: 0, by: '' };
    for (const x of recent) {
      const edits = nearPlate(x.plate, r.plate); if (!edits) continue;
      if (hasFix(r) && hasFix(x)) { if (metersBetween({ lat: +r.lat, lon: +r.lon }, { lat: +x.lat, lon: +x.lon }) <= DUP_NEAR_M) return { prev: x, near: true, edits, by: 'gps' }; }
      else if (sameStreet(r, x)) return { prev: x, near: true, edits, by: 'street' };
    }
    return null;
  }
  // also a report kept as saved only: 311's number is proof it went, whatever was tapped before
  function confirmSent(r) { if (r.status === 'opened' || r.status === 'logged') r.status = r.channel === 'web' ? 'web' : 'texted'; r.confirmedAt = r.confirmedAt || new Date().toISOString(); return r; }
  // reports saved by the old app: "texted" meant Messages opened, so only a pasted SR number proves a send
  function migrateReport(r) {
    const out = { ...r };
    if (out.status === 'texted' && !srDigits(out.ref)) { out.status = 'opened'; out.channel = 'sms'; }
    else if (out.status === 'texted') out.channel = 'sms';
    else if (out.status === 'web') out.channel = 'web';
    if (out.photoKept == null) out.photoKept = false;
    return out;
  }

  // ---------- what 311 actually filed ----------
  // Field names checked against the dataset's own column list on 2026-12-09. Its timestamps are New York wall-clock
  // time without an offset (no complaints in the 2:00 hour of 2026-03-08, a double 1:00 hour on 2025-11-02).
  const SODA = 'https://data.cityofnewyork.us/resource/erm2-nwe9.json';
  const CITY_FIELDS = 'unique_key,created_date,closed_date,status,complaint_type,descriptor,descriptor_2,resolution_description,resolution_action_updated_date,police_precinct,incident_address,cross_street_1,cross_street_2,intersection_street_1,intersection_street_2,latitude,longitude';
  // Every closing text 311 gave illegal-parking complaints from 2026-09-10 to 2026-12-08 falls in one of these but one
  // (a single complaint closed with a homeless-encampment text).
  // Each label claims no more than the city's words. "observed no criminal violation upon their arrival" and "observed
  // no evidence of a criminal violation at that time" never say the car was gone (illegal parking is a traffic
  // infraction, not a crime), and "the condition was corrected without the need to issue a summons" never says anyone
  // was moved along.
  const NO_CRIME = 'Police saw no criminal violation', CORRECTED = 'Corrected, no ticket';
  function bucket(desc, status) {
    if (!desc) return status === 'Closed' ? 'Closed, no detail' : 'Still open';
    if (/issued a summons/i.test(desc)) return 'Ticketed';
    if (/made an arrest/i.test(desc)) return 'Arrest';
    if (/tow truck to remove/i.test(desc)) return 'Towed';
    if (/corrected without the need/i.test(desc)) return CORRECTED;
    if (/upon their arrival|no evidence of a criminal violation/i.test(desc)) return NO_CRIME;
    if (/police action was not necessary/i.test(desc)) return 'Police said no action needed';
    if (/does not fall under the jurisdiction/i.test(desc)) return 'Sent to another agency';
    // "reviewed your complaint and provided additional information below": the information is not in the open data
    if (/reviewed your complaint and provided additional information/i.test(desc)) return 'Reviewed, no details';
    if (/a report was prepared/i.test(desc)) return 'Report prepared';
    if (/unable to gain entry/i.test(desc)) return 'Could not get in';
    return 'Other';
  }
  // Reports saved before 2026-12-15 hold the older labels (in outcome, city.result, follow.riderClosed.result and
  // follow.outcomeSet). They are never rewritten unasked: every place that tests or draws a label goes through labelOf,
  // which gives today's label for an old one and any other value as it is.
  const OLD_LABELS = { 'Gone when police came': NO_CRIME, 'Moved along, no ticket': CORRECTED };
  const labelOf = s => (Object.prototype.hasOwnProperty.call(OLD_LABELS, s) ? OLD_LABELS[s] : s);
  // ---------- Stats: street complaints, apart from complaints logged at police station houses ----------
  // Seconds from 311 logging a complaint to NYPD entering a result. Whole calendar days come from date_diff_d,
  // so a closing after a month end is measured like any other (an earlier form left those complaints out). The
  // seconds count: the form before 2026-12-15 compared clock minutes only, so a closing 4 minutes 20 seconds after
  // logging (10:00:50 to 10:05:10) read as 5 minutes, and "within 5 minutes" missed 1,025 of 11,684 such closings in a
  // year (research/closed-still-there/EVIDENCE-DESIGN.md, section 5, point 3). Character for character the formula
  // the closings study sent to the city's server on 2026-12-15 (research/closed-still-there/soda.py, SECS; a test
  // checks they stay the same). Compare it with seconds: <300 is "within 5 minutes".
  const SECS_SQL = '(date_diff_d(date_trunc_ymd(closed_date),date_trunc_ymd(created_date))*86400+(date_extract_hh(closed_date)-date_extract_hh(created_date))*3600+(date_extract_mm(closed_date)-date_extract_mm(created_date))*60+(date_extract_ss(closed_date)-date_extract_ss(created_date)))';
  const STATION_M = 100;
  const circle = (s, m) => `within_circle(location,${(+s.lat).toFixed(5)},${(+s.lon).toFixed(5)},${m})`;
  // true for a complaint within m metres of any listed station house
  const atStations = (stations, m = STATION_M) => (stations && stations.length ? '(' + stations.map(s => circle(s, m)).join(' OR ') + ')' : '');
  // the station houses a "near you" query can reach: within its own radius plus the station radius
  const stationsNear = (stations, lat, lon, radius, m = STATION_M) => (stations || []).filter(s => metersBetween({ lat: +lat, lon: +lon }, s) <= +radius + m);
  // o: { detail, since, lat?, lon?, radius?, stations?, stationM? }. With stations, each row carries a zone,
  // 'station' or 'street', so one request gives both the street number and the all-complaints number.
  function statsScope(o) {
    let w = `descriptor='${o.detail}' AND created_date>'${o.since}'`;
    if (o.lat != null) w += ` AND within_circle(location,${(+o.lat).toFixed(4)},${(+o.lon).toFixed(4)},${o.radius})`;
    const near = o.stations && o.lat != null ? stationsNear(o.stations, o.lat, o.lon, o.radius, o.stationM) : o.stations;
    const at = atStations(near, o.stationM);
    return { where: w, zone: at ? `case(${at},'station',true,'street')` : '', stations: near ? near.length : 0 };
  }
  function statsUrl(o) {
    const s = statsScope(o);
    return `${SODA}?$select=${encodeURIComponent((s.zone ? s.zone + ' as zone,' : '') + 'resolution_description,status,count(*) as n')}&$where=${encodeURIComponent(s.where)}&$group=${encodeURIComponent((s.zone ? s.zone + ',' : '') + 'resolution_description,status')}&$limit=400`;
  }
  function timingUrl(o) {
    const s = statsScope(o), m = SECS_SQL;
    const sel = `${s.zone ? s.zone + ' as zone, ' : ''}count(*) as n, sum(case(${m}<300,1,true,0)) as f5, sum(case(${m}<600,1,true,0)) as f10, sum(case(${m}>=3600,1,true,0)) as s1, sum(case(${m}>=10800,1,true,0)) as s3`;
    return `${SODA}?$select=${encodeURIComponent(sel)}&$where=${encodeURIComponent(s.where + ' AND closed_date IS NOT NULL')}${s.zone ? '&$group=' + encodeURIComponent(s.zone) : ''}`;
  }
  // rows -> { all, street, station }: each { total, buckets } (outcomes) or { n, f5, f10, s1, s3 } (timing).
  // Without a zone column every row is a street row: no station house was in reach of the query.
  const zoneOf = row => (row.zone === 'station' ? 'station' : 'street');
  function parseStats(rows) {
    const mk = () => ({ total: 0, b: {} }), z = { all: mk(), street: mk(), station: mk() };
    for (const row of rows || []) { const n = +row.n || 0, k = bucket(row.resolution_description, row.status); for (const t of ['all', zoneOf(row)]) { z[t].total += n; z[t].b[k] = (z[t].b[k] || 0) + n; } }
    const fin = x => ({ total: x.total, buckets: Object.entries(x.b).sort((p, q) => q[1] - p[1]) });
    return { all: fin(z.all), street: fin(z.street), station: fin(z.station) };
  }
  function parseTiming(rows) {
    const KEYS = ['n', 'f5', 'f10', 's1', 's3'], mk = () => Object.fromEntries(KEYS.map(k => [k, 0])), z = { all: mk(), street: mk(), station: mk() };
    for (const row of rows || []) for (const t of ['all', zoneOf(row)]) for (const k of KEYS) z[t][k] += +row[k] || 0;
    return z;
  }
  const share = (a, n) => (n ? a / n : 0);
  const pctText = (a, n) => { const v = 100 * share(a, n); return v < 10 ? v.toFixed(1) : String(Math.round(v)); };
  // What the split supports, and no more. t: parseTiming() result, n: station houses left out (0 = none in reach).
  function timingSentences(t, n) {
    const f = x => x.toLocaleString('en-US'), out = [];
    const who = n ? 'street complaints' : 'complaints';
    out.push(`${f(t.street.f5)} of ${f(t.street.n)} ${who} were closed within 5 minutes of 311 logging them (${pctText(t.street.f5, t.street.n)}%). ${pctText(t.street.s1, t.street.n)}% were closed an hour or more later.`);
    if (n && t.station.n) {
      const lower = share(t.street.f5, t.street.n) < share(t.all.f5, t.all.n);
      out.push(`Left out: ${f(t.station.n)} complaints logged within ${STATION_M} m of ${n} police station house${n === 1 ? '' : 's'}. ${f(t.station.f5)} of those (${pctText(t.station.f5, t.station.n)}%) were closed within 5 minutes.`
        + (lower ? ` Counting them, the figure would be ${pctText(t.all.f5, t.all.n)}%.` : ` Counting them barely moves the figure (${pctText(t.all.f5, t.all.n)}%).`));
    }
    out.push('A closing time is when NYPD entered a result. The city does not publish whether or when an officer came.');
    return out;
  }

  // s: parseStats() result. One sentence on what happened to the complaints that were left out, or '' when none were.
  function outcomeSentence(s, n) {
    if (!n || !s.station.total) return '';
    const f = x => x.toLocaleString('en-US'), tk = x => (x.buckets.find(b => b[0] === 'Ticketed') || [0, 0])[1];
    return `Left out: ${f(s.station.total)} complaint${s.station.total === 1 ? '' : 's'} logged within ${STATION_M} m of ${n} police station house${n === 1 ? '' : 's'}; ${f(tk(s.station))} of those (${pctText(tk(s.station), s.station.total)}%) were ticketed, against ${pctText(tk(s.street), s.street.total)}% of street complaints.`;
  }

  // With an SR number: the row whose unique_key is those digits. WARNING: a 311 service request number is not the
  // dataset's unique_key. A third party published one pair (311-17323508 = unique_key 60061097, 2024-01-18); the city's
  // data has 60061097 at that time and address, and unique_key=17323508 returns nothing. So this lookup finds nothing for
  // a real 311 number; nearestQueryUrl(r, { anyDescriptor: true }) with pickNearest(rows, r, { byPlace: true }) can.
  // Kept because app.js calls it.
  function srQueryUrl(digits) { return `${SODA}?$select=${CITY_FIELDS}&unique_key=${encodeURIComponent(digits)}`; }
  // Without one: the nearest complaint in time of the type sent, within 300 m and 6 h. Only ever a possible match.
  // o.anyDescriptor: any illegal-parking complaint, so one a 311 agent filed under another descriptor is found too.
  function nearestQueryUrl(r, o = {}) {
    const v = VMAP[r.violation]; if (!v || r.lat == null) return '';
    const sent = new Date(r.sentAt || r.createdAt), m = +o.radius > 0 ? Math.round(+o.radius) : 300;
    const w = `complaint_type='Illegal Parking'${o.anyDescriptor ? '' : ` AND descriptor='${v.detail}'`} AND created_date between '${toLocalInput(new Date(+sent - 15 * 60e3))}' and '${toLocalInput(new Date(+sent + 6 * 3600e3))}' AND within_circle(location,${(+r.lat).toFixed(5)},${(+r.lon).toFixed(5)},${m})`;
    return `${SODA}?$select=${CITY_FIELDS}&$where=${encodeURIComponent(w)}&$order=created_date&$limit=20`;
  }
  const s19 = x => x ? String(x).slice(0, 19) : '';
  // older rows pad the house number with spaces ("180 EAST   94 STREET")
  const oneSpace = s => String(s || '').replace(/\s+/g, ' ').trim();
  function cityRecord(row, match) {
    const lat = row.latitude != null && row.latitude !== '' ? +row.latitude : null, lon = row.longitude != null && row.longitude !== '' ? +row.longitude : null;
    const address = oneSpace(row.incident_address || (row.intersection_street_1 ? `${row.intersection_street_1} & ${row.intersection_street_2 || ''}` : ''));
    return {
      key: row.unique_key, match, created: s19(row.created_date), closed: s19(row.closed_date),
      result: row.closed_date ? bucket(row.resolution_description, row.status) : 'Still open', precinct: row.police_precinct || '',
      complaintType: row.complaint_type || '', descriptor: row.descriptor || '', descriptor2: row.descriptor_2 || '', address,
      cross1: row.cross_street_1 || '', cross2: row.cross_street_2 || '', lat: isFinite(lat) ? lat : null, lon: isFinite(lon) ? lon : null,
      // the city's own words, its status, and when the record was last updated (for closed illegal-parking complaints,
      // 2 to 12 seconds after closed_date in a sample of 60: the same event, not a later visit)
      resolution: row.resolution_description || '', status: row.status || '', updated: s19(row.resolution_action_updated_date),
    };
  }
  // the row nearest in time to the send; o.byPlace also weighs distance (20 m counts like a minute), for a search that
  // takes any descriptor and so may hold other people's complaints on the same block
  function pickNearest(rows, r, o = {}) {
    const sent = new Date(r.sentAt || r.createdAt); let best = null, bd = Infinity;
    for (const x of rows || []) {
      let d = Math.abs(fromLocalInput(s19(x.created_date)) - sent);
      if (o.byPlace && r.lat != null && x.latitude != null && x.latitude !== '') d += metersBetween({ lat: +r.lat, lon: +r.lon }, { lat: +x.latitude, lon: +x.longitude }) * 3000;
      if (d < bd) { bd = d; best = x; }
    }
    return best;
  }
  // warn lines when what 311 filed differs from what was sent
  const MISMATCH_M = 150;
  function cityMismatch(r, c) {
    if (!c) return [];
    const v = VMAP[r.violation], out = [];
    const typeOff = c.complaintType && c.complaintType !== 'Illegal Parking';
    const descOff = v && c.descriptor && c.descriptor !== v.detail;
    const far = c.lat != null && r.lat != null ? metersBetween({ lat: +r.lat, lon: +r.lon }, c) : null;
    const placeOff = far != null && far > MISMATCH_M;
    const at = [titleCase(c.address), c.cross1 && c.cross2 ? `between ${titleCase(c.cross1)} and ${titleCase(c.cross2)}` : ''].filter(Boolean).join(', ') || 'no address';
    if (typeOff || descOff || placeOff) out.push(`311 filed this as ${typeOff ? `${c.complaintType} - ` : ''}${c.descriptor || 'no descriptor'} at ${at}.`);
    if (descOff) out.push(`You sent "${v.detail}".`);
    if (placeOff) out.push(`The city's point is ${Math.round(far)} m from where you reported it.`);
    return out;
  }

  // ---------- CSV ----------
  const CSV_COLS = ['createdAt', 'sentAt', 'kind', 'violation', 'status', 'channel', 'ref', 'outcome', 'observedAt', 'plate', 'plateState', 'houseNumber', 'street', 'borough', 'zip', 'crossFrom', 'crossTo', 'bikeLane', 'lat', 'lon', 'acc', 'locSource', 'photo', 'company', 'notes', 'city_key', 'match', 'city_descriptor', 'city_address', 'city_logged', 'nypd_closed', 'minutes_to_close', 'nypd_result', 'precinct', 'rechecks', 'ai1_model', 'ai1_violation', 'ai1_p', 'ai1_plate', 'ai1_ms', 'ai2_model', 'ai2_violation', 'ai2_p', 'ai2_plate', 'ai2_ms'];
  function toCSV(rs) {
    rs = rs.map(r => ({ ...r, acc: r.acc == null ? '' : Math.round(r.acc), photo: r.photoKept ? 'yes' : 'no', outcome: labelOf(r.outcome),
      city_key: r.city?.key, match: r.city?.match || (r.city ? 'nearest' : ''), city_descriptor: r.city?.descriptor, city_address: r.city?.address,
      city_logged: r.city?.created, nypd_closed: r.city?.closed, minutes_to_close: r.city?.closed ? Math.round(minsBetween(r.city.created, r.city.closed)) : '', nypd_result: labelOf(r.city?.result), precinct: r.city?.precinct,
      rechecks: (r.rechecks || []).map(k => `${k.at}${k.plate ? ' ' + k.plate : ''}`).join('; '),
      ...Object.fromEntries((r.aiLog || []).slice(0, 2).flatMap((x, i) => [[`ai${i + 1}_model`, x.model], [`ai${i + 1}_violation`, x.v], [`ai${i + 1}_p`, x.p], [`ai${i + 1}_plate`, x.plate], [`ai${i + 1}_ms`, x.ms]])) }));
    const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return [CSV_COLS.join(','), ...rs.map(r => CSV_COLS.map(c => q(r[c])).join(','))].join('\n');
  }

  const api = { VIOLATIONS, VMAP, GATE, MISMATCH_M, SODA, SECS_SQL, STATION_M, atStations, stationsNear, statsScope, statsUrl, timingUrl, parseStats, parseTiming, pctText, timingSentences, outcomeSentence, nyParts, toLocalInput, fromLocalInput, fmtShort, fmtDate, fmtTime, titleCase, metersBetween, minsBetween,
    where, crossesOf, streetName, weakPlace, smsBody, webDescription, fixPhotoClaim, followEdit, sendGate, fixOf, PLATE_MIN_SCORE, PLATE_CLEAR_SCORE, plateAccepted, plateSureAlone, plateUnsureLive, readAfterShot, isSent, isTracked, changedSinceSent, DUP_MS, DUP_NEAR_M, oneCharOff, plateEdits, nearPlate, offWords, sentBefore, srDigits, confirmSent, migrateReport,
    bucket, NO_CRIME, CORRECTED, OLD_LABELS, labelOf, srQueryUrl, nearestQueryUrl, cityRecord, pickNearest, cityMismatch, toCSV, CSV_COLS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTReport = api;
})(typeof self !== 'undefined' ? self : this);
