/* TattleTale NYC: read the 311 service request number out of 311's reply text, and work out which report it belongs to.
   Pure functions only (no DOM, no network). A classic script: sets window.TTSms in the browser, module.exports under
   Node. The Android helper (TattleTale 311 Reader) has a Java copy of numbersIn/from311: keep the two in step, and keep
   tools/tests/fixtures/sms311-cases.json passing in both. */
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
  const GENERIC = new Set(['STREET', 'AVENUE', 'ROAD', 'PLACE', 'BOULEVARD', 'PARKWAY', 'EAST', 'WEST', 'NORTH', 'SOUTH', 'LANE', 'DRIVE', 'COURT']);
  function streetHit(r, text) {
    const T = ' ' + String(text || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' ';
    const words = String(r.street || '').toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length >= 4 && !GENERIC.has(w));
    if (!words.length || !words.every(w => T.includes(' ' + w + ' '))) return false;
    return !r.houseNumber || T.includes(' ' + String(r.houseNumber).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim() + ' ');
  }
  const sentMs = r => new Date(r.sentAt || r.createdAt).getTime();
  // reports texted to 311 that still have no number, sent before the reply and not long before it, oldest first
  function waiting(reports, at, srDigits) {
    return reports.filter(r => r && r.kind !== 'idling' && r.channel === 'sms' && ['opened', 'texted'].includes(r.status) && !srDigits(r.ref))
      .filter(r => { const s = sentMs(r); return s <= at + AHEAD_MS && at - s <= WINDOW_MS; })
      .sort((a, b) => sentMs(a) - sentMs(b));
  }
  // -> { report, how, others } ; how: 'already' | 'only' | 'plate' | 'street' | 'oldest' | 'none'
  function pick(reports, digits, msg, srDigits) {
    const have = reports.find(r => r && srDigits(r.ref) === digits);
    if (have) return { report: have, how: 'already', others: [] };
    const c = waiting(reports, msg.at, srDigits);
    if (!c.length) return { report: null, how: 'none', others: [] };
    if (c.length === 1) return { report: c[0], how: 'only', others: [] };
    const T = norm(msg.text);
    const byPlate = c.filter(r => norm(r.plate).length >= 4 && T.includes(norm(r.plate)));
    if (byPlate.length === 1) return { report: byPlate[0], how: 'plate', others: c.filter(r => r !== byPlate[0]) };
    const byStreet = c.filter(r => streetHit(r, msg.text));
    if (byStreet.length === 1) return { report: byStreet[0], how: 'street', others: c.filter(r => r !== byStreet[0]) };
    // several texts in a row and nothing in the reply to tell them apart: 311 answers them in the order they came
    return { report: c[0], how: 'oldest', others: c.slice(1) };
  }

  // Apply a batch of texts to the reports. Returns what changed; the caller saves `changed` and tells the user.
  // srDigits and confirmSent come from TTReport.
  function apply(reports, msgs, { srDigits, confirmSent }) {
    const changed = new Set(), filed = [], updates = [], unplaced = [], ignored = [];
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
            if (!r.smsUpdates.some(u => u.at === at)) { r.smsUpdates.push({ at, closed: true, text: String(msg.text).slice(0, 300) }); changed.add(r); updates.push({ report: r, digits: d, at }); }
          }
          continue;
        }
        if (!p.report) { unplaced.push({ digits: d, msg }); continue; }
        const r = p.report;
        if (r.city?.match !== 'sr') { delete r.city; delete r.cityCheckedAt; }
        r.ref = display(d); r.refFrom = 'text'; r.refAt = new Date(msg.at).toISOString();
        confirmSent(r); // 311 answering with a number is proof it went
        changed.add(r); filed.push({ report: r, digits: d, how: p.how, others: p.others });
      }
    }
    return { changed: [...changed], filed, updates, unplaced, ignored };
  }

  const api = { LINE, from311, numbersIn, display, saysClosed, speaksAs311, useful, encode, decode, waiting, pick, apply, streetHit, AHEAD_MS, WINDOW_MS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTSms = api;
})(typeof self !== 'undefined' ? self : this);
