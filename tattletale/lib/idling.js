/* TattleTale NYC: the idling report for DEP. What only the rider can answer, what may be written from their answers, and
   what DEP turns down. Pure functions only (no DOM, no network). Sets window.TTIdling, or module.exports under Node.

   The rider swears to DEP's form ("I further affirm that all statements on this form are true and accurate"; a false one is
   a Class A misdemeanor). So the app answers nothing for them: a question is open until they tap an answer, what the reader
   read or the file holds is shown as read and to be checked, and the description says only what was answered or read.
   DEP's words: its instructions for the form (April 2023) and its program page, both read on 2026-12-25. */
(function (root) {
  'use strict';
  const R = typeof module === 'object' && module.exports ? require('./report.js') : root.TTReport;
  const YN = [['yes', 'Yes'], ['no', 'No']];
  // DEP's four qualifying questions, in its order. A Yes ends the form there: "Your submission can not be accepted by DEP."
  // of: the vehicles the question is about. The others are not asked it here, and the field list says so without an answer.
  const QUESTIONS = [
    { key: 'vehicleType', ask: 'What is it?', note: 'DEP counts a van that carries goods as a truck.', options: [['TRUCK', 'Truck'], ['BUS', 'Bus'], ['VAN', 'Van']] },
    { key: 'small', of: ['BUS', 'VAN'], qualify: true, field: 'Bus or van for 15 passengers or less, driver included?', ask: 'Is it for 15 people or fewer, driver included?', options: YN, stop: 'DEP takes buses with 15 or more seats besides the driver\'s.' },
    { key: 'boarding', of: ['BUS', 'VAN'], qualify: true, field: 'Bus or van loading or unloading passengers?', ask: 'Were passengers getting on or off while it idled?', options: YN, stop: 'A bus or van may idle while passengers get on or off.' },
    { key: 'process', of: ['TRUCK', 'VAN'], qualify: true, field: 'Truck or van in a "process" activity?', ask: 'Was it doing equipment work while it idled?', note: 'DEP names refrigeration, ice cream, cement and armored trucks, lift gates in use and garbage trucks collecting.', options: YN, stop: 'A truck may run its engine for such work.' },
    { key: 'private', of: ['TRUCK', 'BUS', 'VAN'], qualify: true, field: 'Private vehicle?', ask: 'Is it a private vehicle?', note: 'DEP takes no complaint from the public about a passenger car.', options: YN, stop: 'DEP does not take complaints about private vehicles.' },
    { key: 'beside', of: ['TRUCK', 'BUS', 'VAN'], ask: 'Was it next to a school or a park?', note: 'Pre-K to 12, or a city park: the limit is then 1 minute, not 3.', options: [['school', 'School'], ['park', 'Park'], ['no', 'Neither']] },
  ];
  const Q = Object.fromEntries(QUESTIONS.map(q => [q.key, q]));
  const answerOf = (f, k) => (f && Q[k].options.some(o => o[0] === f[k]) ? f[k] : '');
  // the questions this vehicle gets; before the rider says what it is, only that one
  const asked = f => { const t = answerOf(f, 'vehicleType'); return QUESTIONS.filter(q => !q.of || (t && q.of.includes(t))); };
  const open = f => asked(f).filter(q => !answerOf(f, q.key));
  // the Yes that ends DEP's form, if there is one
  const stopped = f => asked(f).find(q => q.qualify && answerOf(f, q.key) === 'yes') || null;
  const oneMinute = f => ['school', 'park'].includes(answerOf(f, 'beside'));
  // "at least three (3) minutes and 4 seconds", or one minute and 4 seconds next to a school or park
  const needSec = f => (oneMinute(f) ? 64 : 184);

  // a report as it starts: every field empty. Nothing here is a guess the rider would have to notice and correct.
  const blank = () => ({ vehicleType: '', small: '', boarding: '', process: '', private: '', beside: '', signShown: false, exhaust: false, audible: false, unbroken: false,
    plate: '', plateState: '', company: '', coHouse: '', coStreet: '', coCity: '', coState: '', coZip: '', dateFrom: '', dateTo: '', where: '', houseNumber: '', street: '', borough: '', crossFrom: '', crossTo: '', zip: '',
    locFrom: '', timeFrom: '', stamp: '', usdot: '', description: '', descTouched: false });

  // Where it stood. DEP's form asks for it in the rider's words ("In front of", "Between" or "Intersection", then the
  // house number, the street and the borough), and they swear to it. A video's or a phone's GPS is a point on a map, some
  // metres off, and the house number is worked out from it. So it is only offered (offers), and fill never writes it.
  const PLACE_KEYS = ['where', 'houseNumber', 'street', 'borough', 'zip', 'crossFrom', 'crossTo', 'locFrom'];
  // what the app read or found, put only where the rider has not typed: a slow read must not overwrite them
  function fill(f, touched, read) { for (const [k, v] of Object.entries(read)) if (!touched.has(k) && !PLACE_KEYS.includes(k)) f[k] = v; return f; }
  // p: the block the map finds at the point (lib/geocode.js); corner: its cross street there
  // -> [{ where, text, set }]: what the rider can say with one tap, the likeliest first
  function offers(p, corner = '') {
    if (!p || !p.street) return [];
    const at = { street: p.street, borough: p.borough || '', zip: p.zip || '' }, from = p.crossFrom || '', to = p.crossTo || '', out = [];
    const put = set => { const x = { houseNumber: '', crossFrom: '', crossTo: '', ...at, ...set }; out.push({ where: x.where, text: `${{ front: 'In front of', between: 'On', intersection: 'At the corner of' }[x.where]} ${placeOf(x)}`, set: x }); };
    if (p.atIntersection && corner) put({ where: 'intersection', crossFrom: corner });
    if (p.houseNumber) put({ where: 'front', houseNumber: String(p.houseNumber), crossFrom: from, crossTo: to });
    const mid = { where: 'between', crossFrom: from, crossTo: to }; if (crosses({ ...at, ...mid }) === 2) put(mid);
    return out;
  }
  // the rider tapped one of them: now it is their answer. from: 'video' or 'here' (where the phone is now)
  function accept(f, offer, from) { return Object.assign(f, offer.set, { locFrom: from }); }
  // the rider typed in a field. A new street has other corners: cross streets that came with the old one are dropped, typed ones stay.
  function typed(f, touched, k, v) {
    touched.add(k);
    f[k] = k === 'plate' ? String(v).toUpperCase().replace(/[^A-Z0-9]/g, '') : v;
    if (PLACE_KEYS.includes(k) && k !== 'where') f.locFrom = 'typed';
    if (k === 'street') for (const p of ['crossFrom', 'crossTo', 'zip']) if (!touched.has(p)) f[p] = '';
    if (k === 'dateFrom' || k === 'dateTo') { touched.add('timeFrom'); f.timeFrom = 'typed'; }
    if (k === 'description') f.descTouched = true;
    return f;
  }

  const placeOf = f => R.where(f.where === 'between' ? { ...f, houseNumber: '' } : f);
  // how many of its cross streets can be named (a ramp or a dead end is none, as in lib/report.js)
  const crosses = f => R.crossesOf(f).length;
  // the time as the form's field holds it, or null when it is empty or no time at all
  const timeOf = v => { const d = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(String(v || '')) ? R.fromLocalInput(v) : null; return d && isFinite(d) ? d.getTime() : null; };
  function description(f) {
    const type = answerOf(f, 'vehicleType').toLowerCase() || 'vehicle', beside = answerOf(f, 'beside');
    const s = [`${f.company ? f.company + ' ' : ''}${type}, plate ${f.plate || '[plate]'}${f.plateState ? ` (${f.plateState})` : ''}, idled at ${placeOf(f) || '[location]'} from ${R.fmtTime(f.dateFrom) || '[start]'} to ${R.fmtTime(f.dateTo) || '[end]'} on ${R.fmtDate(f.dateFrom) || '[date]'}, recorded on video.`];
    if (f.unbroken) s.push('The video shows it idling the whole time, without a cut.');
    const ev = [f.exhaust && 'exhaust is visible', f.audible && 'the engine is audible, recorded from the front'].filter(Boolean);
    if (ev.length) s.push(`In the video ${ev.join(' and ')}.`);
    if (asked(f).includes(Q.process) && f.process === 'no') s.push('It was not running work equipment such as a refrigeration unit, a lift gate or a mixer.');
    if (oneMinute(f)) s.push(`It stood next to a ${beside}${f.signShown ? ', shown in the video with its sign' : ''}.`);
    return s.join(' ');
  }

  // DEP's fields in DEP's order: { k: the field, v: what to put, note: shown when there is nothing to put, pick: chosen there, not pasted }
  function fields(f) {
    const type = answerOf(f, 'vehicleType'), yn = v => ({ yes: 'Yes', no: 'No' }[v] || ''), out = [];
    const put = (k, v, note = '', pick = false) => out.push({ k, v: v || '', note: v ? '' : note, pick });
    for (const q of QUESTIONS.filter(q => q.qualify)) put(q.field, asked(f).includes(q) ? yn(answerOf(f, q.key)) : '', type && !q.of.includes(type) ? `Not asked here: you said it is a ${type.toLowerCase()}. Answer it on DEP's form.` : 'You answer this, above', true);
    put('Company name', f.company); put('Company house number', f.coHouse); put('Company street', f.coStreet); put('Company city', f.coCity); put('Company state', f.coState); put('Company ZIP', f.coZip);
    const at = d => (d ? `${R.fmtDate(d)} ${R.fmtTime(d)}` : '');
    put('Occurrence date from', at(f.dateFrom)); put('Occurrence date to', at(f.dateTo));
    put('Location type', { front: 'In front of', between: 'Between', intersection: 'Intersection' }[f.where], 'You choose this, above', true);
    put('House number', f.where === 'front' ? f.houseNumber : '', f.where ? '' : 'Only for "In front of": you choose that, above'); put('Street name', R.titleCase(f.street)); put('Borough', f.borough, '', true);
    put('Vehicle type', type, 'You answer this, above', true); put('License plate', f.plate); put('License state', f.plateState, 'You choose this, above', true);
    // the form has this field for a school, and none for a park
    put('In front of school', { school: 'Yes', park: 'No', no: 'No' }[answerOf(f, 'beside')], 'You answer this, above', true);
    put('Description', f.description);
    return out;
  }

  // What DEP asks of the video and the form: ['ok' | 'warn' | 'bad', text]. bad: missing, or against DEP's rules; warn: the
  // rider must look. Only a list that is all 'ok' may say that DEP's requirements are met (app.js). now and dur (seconds to
  // "3:04") come from the app.
  const AHEAD_MS = 60e3; // a clock a few seconds off is not a time in the future
  function checks(f, { now = Date.now(), dur = s => String(s) } = {}) {
    const out = [], need = needSec(f), len = f.duration, add = (l, t) => out.push([l, t]);
    const stop = stopped(f); if (stop) add('bad', `DEP's form ends at your Yes to "${stop.ask}" ${stop.stop}`);
    if (len == null) add('warn', 'Could not read the video length'); else add(len >= need ? 'ok' : 'bad', `Video is ${dur(len)}; DEP needs at least ${dur(need)}`);
    if (!f.plate) add('bad', 'DEP rejects complaints without a readable plate'); else add(f.plateState ? 'ok' : 'bad', `Plate ${f.plate}${f.plateState ? ` (${f.plateState}). Check it against the video.` : ': the state was not read. Choose it below.'}`);
    if (f.company) add('ok', `Company name: ${f.company}. Check it against the video.`); else add('bad', 'DEP needs the company name readable on the vehicle. Type it if the reader missed it.');
    if (f.stamp) add('ok', `Timestamp on the video: "${f.stamp}"`); else add('warn', `No date/time stamp found in the frames. DEP requires one burned into the video.${f.timeFrom === 'file' ? ' The times below come from the file: check them.' : ''}`);
    const from = timeOf(f.dateFrom), to = timeOf(f.dateTo), apart = from != null && to != null ? (to - from) / 1000 : null;
    for (const [t, k] of [[from, 'Idling from'], [to, 'Idling to']]) if (t == null) add('bad', `"${k}" has no time. DEP asks for both, with the date.`); else if (t - now > AHEAD_MS) add('bad', `"${k}" is in the future: correct it below.`);
    if (apart != null && apart <= 0) add('bad', 'The times below are in the wrong order.');
    else if (apart != null && apart <= need - 4) add('bad', `The times below are ${dur(apart)} apart${len != null ? `, and the video is ${dur(len)} long` : ''}. It must idle for more than ${dur(need - 4)}: check them.`);
    else if (apart != null && len != null && Math.abs(apart - len) > 5) add('warn', `The times below are ${dur(apart)} apart, and the video is ${dur(len)} long: check them.`);
    if (from != null && from - now <= AHEAD_MS) { const days = (now - from) / 864e5; if (days > 90) add('bad', 'Older than 90 days. DEP may reject it.'); else add('ok', `Recorded ${Math.max(0, Math.floor(days))} days ago (limit 90)`); }
    const place = placeOf(f), missing = [];
    if (!place) add('bad', f.locNote || (f.offers && f.offers.length ? 'No location yet. Tap below where it stood, or type the address.' : 'No location yet. Type the address.'));
    else {
      if (!['front', 'between', 'intersection'].includes(f.where)) missing.push('where on the street it stood');
      if (f.where === 'front' && !/\d/.test(String(f.houseNumber || ''))) missing.push('the house number');
      if (!String(f.borough || '').trim()) missing.push('the borough');
      if (f.where === 'between' && crosses(f) < 2) missing.push('both cross streets');
      if (f.where === 'intersection' && crosses(f) < 1) missing.push('the cross street');
      if (missing.length) add('bad', `The location is not complete: DEP's form needs ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]}.`);
      else if (f.locFrom === 'here') add('warn', `Location: ${place}. This is where your phone was when you chose the video, not from the video: check it.`);
      else add('ok', `Location: ${place}${f.locFrom === 'video' ? " (from the video's GPS, tapped by you: check the house number against the door)" : ''}`);
    }
    if (!f.exhaust && !f.audible) add('bad', 'Tick above what the video shows: exhaust, or the engine heard from the front');
    if (!f.unbroken) add('bad', 'DEP needs a video that shows it idling the whole time. Tick that above if yours does.');
    if (oneMinute(f) && !f.signShown) add('warn', `DEP asks that the video show the ${f.beside} and its sign`);
    if (f.descTouched) add('warn', 'You changed the description by hand, so it no longer follows your answers: read it once more.');
    return out;
  }

  const api = { QUESTIONS, answerOf, asked, open, stopped, oneMinute, needSec, blank, fill, offers, accept, typed, placeOf, description, fields, checks };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTIdling = api;
})(typeof self !== 'undefined' ? self : this);
