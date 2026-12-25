/* TattleTale NYC: read the 311 service request number out of 311's reply text, and work out which report it belongs to.
   Pure functions only (no DOM, no network). A classic script: sets window.TTSms in the browser, module.exports under
   Node. The Android helper (TattleTale 311 Reader) has a Java copy of numbersIn/from311: keep the two in step, and keep
   tools/tests/sms311-cases.json passing in both. */
(function (root) {
  'use strict';

  const LINE = '311692'; // 311-692, NYC311's text line
  const from311 = sender => { const d = String(sender || '').replace(/\D/g, ''); return d === LINE || d === '1' + LINE; };

  // 311 numbers are "311-" and eight digits. A bare eight-digit number counts only right after words like
  // "service request" or "SR #", so a date, a phone number or a plate is never read as one.
  const PREFIXED = /(?<![\d-])311\s?[-–—.]?\s?(\d{8})(?!\d)/g;
  const LABELLED = /\b(?:service\s+request|SR|request|complaint|reference|ref|confirmation|ticket)\b[^\d\n]{0,25}?(\d{8})(?!\d)/gi;
  function numbersIn(text) {
    const t = String(text || ''), out = [];
    for (const re of [PREFIXED, LABELLED]) for (const m of t.matchAll(re)) if (!out.includes(m[1])) out.push(m[1]);
    return out;
  }
  const display = digits => `311-${digits}`;
  // a status text about a request already filed (closed or resolved): the time it says so is worth keeping
  const saysClosed = text => /\b(closed|resolved|has been completed)\b/i.test(String(text || ''));
  // a text from someone other than 311-692 counts only if it plainly speaks as 311 (a status update from another
  // number, or a forward of 311's reply)
  const speaksAs311 = text => /\bNYC\s?311\b|nyc\.gov\/311|portal\.311|\bservice request\b/i.test(String(text || ''));
  function useful(msg) {
    const nums = numbersIn(msg && msg.text);
    if (!nums.length) return [];
    return !msg.from || from311(msg.from) || speaksAs311(msg.text) ? nums : [];
  }

  // ---------- the link the helper opens: #sms=<JSON>, kept in the fragment so it never reaches a server ----------
  function encode(payload) { return '#sms=' + encodeURIComponent(JSON.stringify(payload)); }
  function decode(hash) {
    const m = /^#sms=(.*)$/s.exec(String(hash || ''));
    if (!m) return null;
    try {
      const p = JSON.parse(decodeURIComponent(m[1]));
      if (!p || typeof p !== 'object') return null;
      const msgs = (Array.isArray(p.m) ? p.m : []).slice(0, 50).map(x => ({
        at: Number(x && x.at) || Date.now(),
        from: String((x && x.from) || '').slice(0, 40),
        text: String((x && x.text) || '').slice(0, 2000),
      }));
      return { test: !!p.test, msgs };
    } catch { return null; }
  }

  // ---------- which report a number belongs to ----------
  const AHEAD_MS = 2 * 60e3;     // the phone's clock and the text's time can disagree a little
  const WINDOW_MS = 24 * 3600e3; // 311 answers in minutes, but a question back and forth can take hours
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // does the text name this report's address? The house number and the whole street name, side by side ("88 Grand Street",
  // but not "88 West Grand Street" or "188 Grand Street"); a report with no house number needs its street and a cross street
  const WORD = { ST: 'STREET', STR: 'STREET', AV: 'AVENUE', AVE: 'AVENUE', RD: 'ROAD', PL: 'PLACE', BLVD: 'BOULEVARD', PKWY: 'PARKWAY', LN: 'LANE', DR: 'DRIVE', CT: 'COURT', SQ: 'SQUARE', TER: 'TERRACE', E: 'EAST', W: 'WEST', N: 'NORTH', S: 'SOUTH' };
  const words = s => ' ' + (String(s || '').toUpperCase().match(/\d+(?:-\d+)+|[A-Z0-9]+/g) || []).map(w => WORD[w] || w.replace(/^(\d+)(?:ST|ND|RD|TH)$/, '$1')).join(' ') + ' ';
  function streetHit(r, text) {
    const T = words(text), has = s => words(s).trim() && T.includes(words(s));
    if (!has(r.street)) return false;
    return r.houseNumber ? T.includes(words(`${r.houseNumber} ${r.street}`)) : !!(has(r.crossFrom) || has(r.crossTo));
  }
  const sentMs = r => new Date(r.sentAt || r.createdAt).getTime();
  // reports texted to 311 that still have no number, sent before the reply and not long before it, oldest first
  function waiting(reports, at, srDigits) {
    return reports.filter(r => r && r.kind !== 'idling' && r.channel === 'sms' && ['opened', 'texted'].includes(r.status) && !srDigits(r.ref))
      .filter(r => { const s = sentMs(r); return s <= at + AHEAD_MS && at - s <= WINDOW_MS; })
      .sort((a, b) => sentMs(a) - sentMs(b));
  }
  // the plates a text names: anything that follows the word "plate", and the usual shapes on their own
  const SHAPES = /(?<![A-Z0-9-])(?!NYC-?311|(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) ?20\d\d)(?:[A-Z]{3}[ -]?\d{4}|[A-Z]{3}-?\d{3}|\d{5}-?[A-Z]{2}|\d{3}-?[A-Z]{3})(?![A-Z0-9])/g;
  function platesIn(text) {
    const t = String(text || ''), out = new Set();
    for (const m of t.matchAll(/\bplates?\b(?:\s*(?:numbers?\b|no\b\.?|is\b|[#:-]))*\s*([A-Za-z0-9-]+)(?:[ \t]+([A-Za-z0-9-]+))?/gi)) {
      const [, a, b] = m;
      if (/\d/.test(a)) out.add(norm(a));
      else if (/^[A-Z]{1,4}$/.test(a) && b && /\d/.test(b)) out.add(norm(a + b));
      else if (/^[A-Z]{4,8}$/.test(a)) out.add(a);
    }
    for (const m of t.matchAll(SHAPES)) out.add(norm(m[0]));
    return [...out];
  }
  // does the text name this report's plate? A text that names plates names this one only if it is one of them. A plate of
  // digits only, or letters only, counts only after the word "plate": it could be part of a number, or a word
  function namesPlate(r, text) {
    const p = norm(r.plate), named = platesIn(text);
    return !!p && (named.length ? named.includes(p) : /\d/.test(p) && /[A-Z]/.test(p) && p.length >= 4 && new RegExp(`(?<![A-Z0-9])${[...p].join('[ -]?')}(?![A-Z0-9])`).test(String(text || '').toUpperCase()));
  }
  // -> { report, how, others } ; how: 'already' | 'only' | 'plate' | 'street' | 'corner' | 'several' | 'none', or 'other-plate':
  // the text names a plate and no waiting report has it. With 'only' (one waits, and the text names neither its plate nor
  // its address), 'corner' (the report has no house number, and the text names its street and a cross street: any reply
  // about that corner does), 'several' (more than one waits and the text does not say which) and 'other-plate', report is
  // only the one to show the rider first, never one to put the number on
  function pick(reports, digits, msg, srDigits) {
    const have = reports.find(r => r && srDigits(r.ref) === digits);
    if (have) return { report: have, how: 'already', others: [] };
    const c = waiting(reports, msg.at, srDigits);
    if (!c.length) return { report: null, how: 'none', others: [] };
    const byPlate = c.filter(r => namesPlate(r, msg.text));
    if (!byPlate.length && platesIn(msg.text).length) return { report: c[0], how: 'other-plate', others: c.slice(1) };
    if (byPlate.length === 1) return { report: byPlate[0], how: 'plate', others: c.filter(r => r !== byPlate[0]) };
    const same = byPlate.length ? byPlate : c, byStreet = same.filter(r => streetHit(r, msg.text));
    if (byStreet.length === 1) return { report: byStreet[0], how: byStreet[0].houseNumber ? 'street' : 'corner', others: c.filter(r => r !== byStreet[0]) };
    // nothing in the reply says which car it is about: one report waiting, or any of several, may never have been sent
    // (the rider can have texted 311 by hand), so none is picked
    return { report: same[0], how: c.length === 1 ? 'only' : 'several', others: c.filter(r => r !== same[0]) };
  }

  // ---------- a number on a report, and off it again ----------
  // Putting a number on keeps what the report said before (beforeRef, saved with the report), so "Move it" and "Clear it
  // here" both bring back that same state, also after a reload.
  function attach(r, digits, at, confirmSent) {
    r.beforeRef = { ref: r.ref || '', status: r.status, confirmedAt: r.confirmedAt || '', saidSentAt: (r.follow && r.follow.saidSentAt) || '', follow: !!r.follow };
    // the city's row stays: it is found by time and place (lib/followup.js), a 311 number is not its key
    r.ref = display(digits); r.refFrom = 'text'; r.refAt = new Date(at).toISOString();
    confirmSent(r); // 311 answering with a number is proof it went
    return r;
  }
  // returns what 311 texted about that number (its "closed" texts), which leaves with it
  function detach(r) {
    const p = r.beforeRef, d = (numbersIn(r.ref) || [])[0], mine = u => !!d && (u.ref === d || numbersIn(u.text).includes(d));
    const gone = (r.smsUpdates || []).filter(mine), kept = (r.smsUpdates || []).filter(u => !mine(u));
    if (kept.length) r.smsUpdates = kept; else delete r.smsUpdates;
    r.ref = ''; delete r.refFrom; delete r.refAt; delete r.beforeRef;
    if (!p) return gone;
    r.ref = p.ref;
    if (['texted', 'web'].includes(r.status)) r.status = p.status; // a report opened again since (resent) stays as it is now
    if (p.confirmedAt) r.confirmedAt = p.confirmedAt; else delete r.confirmedAt;
    if (r.follow) {
      if (p.saidSentAt) r.follow.saidSentAt = p.saidSentAt; else delete r.follow.saidSentAt;
      if (!p.follow && Object.keys(r.follow).every(k => k === 'v')) delete r.follow;
    }
    return gone;
  }
  // the rider's own "I sent it" while a number is on the report: that stays true when the number leaves
  function riderSaidSent(r, at) { if (r.beforeRef) Object.assign(r.beforeRef, { status: r.status, confirmedAt: r.confirmedAt || '', saidSentAt: new Date(at).toISOString() }); return r; }
  // -> '' when moved, or why not, with neither report touched: 'taken' (the other report has a number by now), 'gone'
  // (this number is no longer on the first report)
  function move(from, to, digits, { srDigits, confirmSent }) {
    if (srDigits(from.ref) !== digits) return 'gone';
    if (srDigits(to.ref)) return 'taken';
    const at = Date.parse(from.refAt) || Date.now(), about = detach(from);
    attach(to, digits, at, confirmSent);
    if (about.length) to.smsUpdates = [...(to.smsUpdates || []), ...about];
    return '';
  }

  // Why a number may not go on a report by itself, or '' when it may. A number on a report says the complaint was
  // filed, so every doubt is the rider's to settle: 'numbers' (the text names two, or speaks of a duplicate), 'sender'
  // (no sender, or not 311-692: a shared text, a forward, any #sms= link), 'plate' (it names another car),
  // 'only' or 'several' (it names neither the plate nor the address of a report that waits), 'corner' (it names only the
  // corner of a report with no house number). So a number goes on a report without asking only when 311's reply names that
  // report's plate, or its house number and street.
  function doubt(msg, nums, how) {
    if (nums.length > 1 || /\bduplicate/i.test(String(msg.text || ''))) return 'numbers';
    if (!from311(msg.from)) return 'sender';
    return how === 'other-plate' ? 'plate' : ['several', 'only', 'corner'].includes(how) ? how : '';
  }

  // Apply a batch of texts to the reports. Returns what changed; the caller saves `changed` and tells the user.
  // `ask`: numbers that were put nowhere, each with the reason (doubt) and the likeliest report; the caller asks.
  // srDigits and confirmSent come from TTReport.
  function apply(reports, msgs, { srDigits, confirmSent }) {
    const changed = new Set(), filed = [], updates = [], unplaced = [], ask = [], ignored = [];
    const list = reports.slice();
    for (const msg of msgs.slice().sort((a, b) => a.at - b.at)) {
      const nums = useful(msg);
      if (!nums.length) { ignored.push(msg); continue; }
      for (const d of nums) {
        const p = pick(list, d, msg, srDigits);
        if (p.how === 'already') {
          const r = p.report;
          if (saysClosed(msg.text)) {
            r.smsUpdates = r.smsUpdates || [];
            const at = new Date(msg.at).toISOString();
            if (!r.smsUpdates.some(u => u.at === at)) { r.smsUpdates.push({ at, ref: d, closed: true, text: String(msg.text).slice(0, 300) }); changed.add(r); updates.push({ report: r, digits: d, at }); }
          }
          continue;
        }
        const why = doubt(msg, nums, p.how);
        if (why) { ask.push({ digits: d, msg, why, guess: p.report }); continue; }
        if (!p.report) { unplaced.push({ digits: d, msg }); continue; }
        const r = p.report;
        attach(r, d, msg.at, confirmSent);
        changed.add(r); filed.push({ report: r, digits: d, how: p.how, others: p.others });
      }
    }
    return { changed: [...changed], filed, updates, unplaced, ask, ignored };
  }

  const api = { LINE, from311, numbersIn, display, saysClosed, speaksAs311, useful, encode, decode, waiting, platesIn, attach, detach, move, riderSaidSent, doubt, pick, apply, streetHit, AHEAD_MS, WINDOW_MS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTSms = api;
})(typeof self !== 'undefined' ? self : this);
