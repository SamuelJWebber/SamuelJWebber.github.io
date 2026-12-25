/* TattleTale NYC: the screens of "Closed, and still there". lib/followup.js holds the rules and every sentence,
   lib/redact.js the covering, redact-worker.js the two detectors, lib/record.js the record's picture and text. All
   the DOM of the follow-up lives here, so app.js wires it in with a few lines:
     TTFollowUI.init(deps)          once, at start (deps below)
     TTFollowUI.panelHTML(r)        the block in the My reports editor
     TTFollowUI.chipHTML(r)         the chip on a report in the list
     TTFollowUI.summaryHTML(list)   the line at the top of My reports, with "Save my records as a file"
     TTFollowUI.afterLog(openId)    after My reports is drawn: the city look-ups that are due, the open report's context
     TTFollowUI.offer(force)        the one-line offer on the Report screen (#fu-offer): on show, on a GPS fix, on return
   Clicks are handled here, under data-fu attributes. What leaves the phone: the NYC Open Data look-ups by time and
   place (at most a handful a visit, once a day each), two small context questions for a closed report whose panel is
   open (once a day), and a HEAD request to this site to read its clock. No photo, plate or 311 number goes anywhere.
   deps: { store, read(bitmap, opts), photoMeta(file), hereNow(ms), position() -> fix | null, keepPhoto(r, canvas, key),
           savePhoto(key, name), photoName(r, suffix), toast, esc, redraw(), fetchJSON(url), canvasFrom(src, side),
           download(blob, name), outcomes, appVersion, online?(), now?(), redactWorker? } */
(function (root) {
  'use strict';
  const F = root.TTFollow, X = root.TTRedact, T = root.TTRecord, R = root.TTReport;
  const STATUS_311 = 'https://portal.311.nyc.gov/check-status/';
  let D = null, inPhoto = null, photoFor = '', formFor = '', job = null;
  const now = () => (D.now ? D.now() : Date.now());
  const online = () => (D.online ? D.online() : navigator.onLine !== false);
  const esc = s => D.esc(s);
  // the rider's reports by city row (TTFollow.cityIndex), made once per task: two reports on one row say so
  let idx = null;
  const cityIdx = () => { if (!idx) { idx = F.cityIndex(D.store.all()); Promise.resolve().then(() => { idx = null; }); } return idx; };
  const ctx = () => ({ now: now(), online: online(), cityIndex: cityIdx() });
  const within = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(() => ok(null), ms))]);
  const $ = s => document.querySelector(s);
  const test = () => root.__curbTest || null;

  const CSS = `
.fu { margin-top: 10px; border-top: 1px solid var(--line); padding-top: 10px; display: grid; gap: 8px; }
.fu h3 { margin: 0; }
.fu .fu-title { margin: 0; font: 800 1.02rem var(--font-display); }
.fu .fu-title.bad { color: var(--bad); } .fu .fu-title.ok { color: var(--ok); }
.fu .btn, .fu-offer .btn, .fu-modal .btn, .fu-zoom .btn, .fu-sum .btn { min-height: 44px; }
.fu-cands { display: grid; gap: 6px; }
.fu-cand { border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; display: grid; gap: 6px; font-size: .85rem; }
.fu-form { display: grid; gap: 8px; border: 1px solid var(--line); border-radius: 8px; padding: 10px; }
.fu-ctx { font-size: .82rem; color: var(--muted); display: grid; gap: 4px; }
.fu-ctx p { margin: 0; }
.fu-looks { display: flex; gap: 8px; overflow-x: auto; }
.fu-looks figure { margin: 0; flex: 0 0 auto; width: 112px; }
.fu-looks img, .fu-looks .ph { width: 112px; height: 82px; object-fit: cover; border-radius: 6px; display: grid; place-items: center; background: var(--paper); font-size: .8rem; color: var(--muted); }
.fu-looks figcaption { font-size: .75rem; color: var(--muted); }
/* #fu-offer lies inside the viewfinder, under its zoom buttons (index.html .vtop): it takes no room in the page */
.fu-offer { align-self: stretch; display: grid; grid-template-columns: 1fr auto auto auto; align-items: center; gap: 4px 6px; background: var(--card); color: var(--ink); border: 1px solid var(--line); border-left: 4px solid var(--warn); border-radius: 10px; padding: 6px 6px 6px 10px; margin: 0; font-size: .8rem; line-height: 1.3; box-shadow: 0 2px 10px rgba(0,0,0,.35); }
.fu-offer p { margin: 0; min-width: 0; grid-column: 1 / -1; }
.fu-offer .btn { padding: 6px 12px; }
.fu-offer .btn:first-of-type { grid-column: 2; }
@media (max-width: 16em) { .fu-offer { display: flex; flex-wrap: wrap; } }
.fu-offer .x { min-width: 44px; padding: 0; }
/* when a look now is likely to fall (TTFollow.offerNote): in the free cell left of the buttons, so the line grows no taller */
.fu-offer .fu-when { grid-column: 1; grid-row: 2; min-width: 0; font-size: .72rem; line-height: 1.2; color: var(--muted); }
.fu-sum { display: grid; gap: 8px; }
.fu-sum p { margin: 0; }
.fu-modal .card { max-width: 640px; display: flex; flex-direction: column; padding: 0; gap: 0; overflow: hidden; }
.fu-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px 6px 14px; border-bottom: 1px solid var(--line); flex: none; }
.fu-head h2 { margin: 0; font-size: 1.1rem; }
.fu-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 10px 14px 14px; display: grid; gap: 10px; }
.fu-scroll > p { margin: 0; }
#fu-rec-body { display: grid; gap: 10px; }
.fu-warn { display: grid; gap: 6px; font-size: .95rem; line-height: 1.4; }
.fu-warn p { margin: 0; }
label.fu-tick { font-size: .95rem; font-weight: 700; padding: 10px; border: 2px solid var(--warn); border-radius: 8px; }
label.fu-tick input { width: 24px; height: 24px; margin-top: 0; }
.fu-zoom { position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; background: #000; }
.fu-zoom .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px; background: var(--card); flex: none; }
.fu-zoom .bar p { margin: 0; flex: 1 1 100%; font-size: .85rem; }
.fu-ring { position: absolute; border: 3px solid #ffd400; box-shadow: 0 0 0 2px #000; pointer-events: none; }
.fu-zoom .pan { position: relative; flex: 1 1 auto; min-height: 0; overflow: auto; touch-action: pan-x pan-y pinch-zoom; overscroll-behavior: contain; }
.fu-zoom canvas { display: block; max-width: none; height: auto; cursor: crosshair; }
.fu-pics { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
@media (max-width: 420px) { .fu-pics { grid-template-columns: 1fr; } }
.fu-pic { display: grid; gap: 4px; font-size: .8rem; color: var(--muted); }
.fu-pic .notice { color: var(--ink); }
.fu-pic canvas { width: 100%; height: auto; display: block; border-radius: 6px; touch-action: none; cursor: crosshair; background: #000; }
.fu-reasons { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .85rem; }
.fu-reasons li { display: grid; grid-template-columns: 22px 1fr; gap: 6px; }
.fu-reasons .major { color: var(--bad); } .fu-reasons .i { font-weight: 800; text-align: center; }
.fu-grade { font: 800 1rem var(--font-display); }
.fu-grade.strong { color: var(--ok); } .fu-grade.fair { color: var(--warn); } .fu-grade.weak { color: var(--bad); }
.fu-out img { width: 100%; display: block; border: 1px solid var(--line); border-radius: 6px; }
.fu-out pre { white-space: pre-wrap; font: .8rem/1.4 var(--font-body); background: var(--paper); border-radius: 6px; padding: 8px; margin: 0; max-height: 220px; overflow: auto; }
`;

  function init(deps) {
    D = deps;
    if (!document.getElementById('fu-style')) { const st = document.createElement('style'); st.id = 'fu-style'; st.textContent = CSS; document.head.appendChild(st); }
    // the second photo: the phone's own camera through a file input, as the old "Still there? Take a photo" did
    inPhoto = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true, id: 'fu-photo-in' });
    inPhoto.setAttribute('capture', 'environment'); document.body.appendChild(inPhoto);
    inPhoto.addEventListener('change', () => { const f = inPhoto.files[0] || null, id = photoFor; inPhoto.value = ''; photoFor = ''; if (f && id) addLook(id, f, 'there'); });
    document.addEventListener('click', onClick);
    window.addEventListener('online', () => autoCheck());
  }

  // ---------- My reports: the panel, the chip, the summary ----------
  const icon = t => (t === 'ok' ? '✓' : t === 'warn' ? '!' : '✕');
  const li = ([t, x]) => `<li class="${t}"><span class="i">${icon(t)}</span><span>${esc(x)}</span></li>`;
  const btn = (k, id, label, cls = '', extra = '') => `<button class="btn small${cls ? ' ' + cls : ''}" type="button" data-fu="${k}" data-id="${esc(id)}"${extra}>${label}</button>`;
  const SEEN_WORD = { there: 'still there', gone: 'gone', unsure: "couldn't tell" };
  // a record made before the closing it rests on changed (the city's replaced the rider's note, or the row or the
  // rider's choice of it changed): said, so a draft is not taken for the finished record
  function staleRecord(r, ev, rec) {
    const c = rec && rec.closing; if (!c || !ev.closing) return '';
    const key = String((r.city || {}).key || '');
    if (c.src === 'rider' && ev.closing.src === 'city') return "it was a draft from your note of 311's message, and the city has now published its own closing";
    if (c.src !== ev.closing.src || c.at !== ev.closing.at || String(c.key || '') !== key || c.match !== (ev.match || {}).kind) return "the city's closing, or the city row it rests on, has changed since";
    return '';
  }
  function panelHTML(r) {
    if (!r || r.kind === 'idling' || !R.isTracked(r)) return '';
    const ev = F.evaluate(r, ctx()); if (!ev) return '';
    const f = r.follow || {}, A = ev.actions, id = r.id;
    let h = `<div class="fu" data-fu-panel="${esc(id)}" data-state="${esc(ev.id)}"><h3>After 311</h3><p class="fu-title ${ev.tone}">${esc(ev.title)}</p>`;
    h += `<ul class="checks">${ev.lines.map(li).join('')}</ul>`;
    // what 311 filed, when it differs from what was sent: only for the row the rider said is theirs
    if (ev.match && ev.match.kind === 'rider' && r.city) { const w = R.cityMismatch(r, r.city); if (w.length) h += `<ul class="checks">${w.map(t => li(['warn', t])).join('')}</ul>`; }
    // a pick can be taken back (a wrong "This one is mine"): the choices come back
    if (r.city && (r.city.match === 'rider' || r.city.match === 'sr')) h += `<div class="row">${btn('unpick', id, r.city.match === 'sr' ? 'Not mine' : 'Not mine: show the choices again')}</div>`;
    // a look at the spot is time-limited: its buttons come straight after the lines that say whether it would count
    const look = [];
    if (A.includes('photo')) look.push(btn('photo', id, 'Still there: take a photo', 'primary'));
    if (A.includes('gone')) look.push(btn('gone', id, "It's gone"), btn('unsure', id, "Can't tell"));
    if (look.length) h += `<div class="row">${look.join('')}</div>${ev.closing ? '' : `<p class="tip">${esc(F.LOOK_NOW)}</p>`}`;
    if (ev.id === 'ambiguous' || ev.id === 'taken' || (ev.match && ev.match.kind === 'time-place')) h += candsHTML(r, ev);
    // a record made earlier that this report no longer makes (its row went to another report): never dropped silently
    { const gone = F.recordNotice(r, ev); if (gone) h += `<div class="notice warn small" data-fu-stale>${esc(gone)}</div>`; }
    if (ev.record) {
      const rec = f.record, stale = rec && rec.madeAt ? staleRecord(r, ev, rec) : '';
      h += `<div class="row">${btn('record', id, stale ? 'Make the record again' : 'Make the record', 'primary')}</div>`;
      if (stale) h += `<div class="notice warn small" data-fu-stale>The record made ${esc(F.fmtAt(rec.madeAt))} is out of date: ${esc(stale)}. Make it again before you share it.</div>`;
      else if (rec && rec.madeAt) h += `<p class="small muted">Record made ${esc(F.fmtAt(rec.madeAt))}${rec.grade ? `, strength: ${esc(rec.grade)}` : ''}${rec.textOnly ? ', text only' : ''}. Making it again keeps the covers you added.</p>`;
    }
    const looks = (r.rechecks || []).map((k, i) => ({ k, i })).filter(x => x.k && x.k.at);
    if (looks.length) h += `<div class="fu-looks">${looks.map(({ k, i }) => `<figure>${k.thumb ? `<img src="${esc(k.thumb)}" alt="Later look">` : `<span class="ph">${esc(SEEN_WORD[F.seenOf(k)])}</span>`}<figcaption>${esc(F.fmtAt(k.at))} · ${esc(SEEN_WORD[F.seenOf(k)])}${k.photo ? ` ${btn('kphoto', id, 'Save photo', '', ` data-k="${i}"`)}` : ''}</figcaption></figure>`).join('')}</div>`;
    const cx = f.ctx && r.city && String(f.ctx.key) === String(r.city.key) ? f.ctx : null;
    if (cx) { const s = [F.precinctSentence(cx.precinct, r.city), F.sameMinuteSentence(cx.minute)].filter(Boolean); if (s.length) h += `<div class="fu-ctx"><h3>From the city's data</h3>${s.map(x => `<p>${esc(x)}</p>`).join('')}</div>`; }
    const row = [];
    if (A.includes('check')) row.push(online() ? btn('check', id, "Look in the city's data") : btn('check', id, "Look in the city's data (needs a connection)", '', ' disabled'));
    if (A.includes('closed311') && formFor !== id) row.push(btn('closed311', id, "311 told me it's closed"));
    if (row.length) h += `<div class="row">${row.join('')}</div>`;
    if (formFor === id) h += closedFormHTML(r);
    return h + '</div>';
  }
  function candsHTML(r, ev) {
    // a row another of the rider's reports holds as picked (ev.taken) is shown as taken, with which report took it:
    // never "This one is mine", only "Move it to this report" (which takes the other report's pick back)
    const f = r.follow || {}, taken = ev.taken || {};
    const list = ev.id === 'ambiguous' ? (f.cands || []) : ev.id === 'taken' ? [...(f.cands || []), r.city].filter((c, i, a) => c && taken[String(c.key)] && a.findIndex(x => x && String(x.key) === String(c.key)) === i) : [r.city];
    const one = c => {
      const when = F.whenWords(r, c.mins), t = taken[String(c.key)];
      const fact = [`${c.descriptor || 'Illegal parking'}, logged ${F.fmtAt(c.created)}${when ? ` (${when})` : ''}`, c.address ? R.titleCase(c.address) : '', c.m != null ? `${c.m} m from your report` : c.noPoint ? "the city's row has no map point, so its distance cannot be said" : '', c.closed ? `closed ${F.fmtAt(c.closed)} ${F.closedAs(c.result, c.resolution)}` : 'not closed'].filter(Boolean).join('; ');
      if (t) return `<div class="fu-cand" data-fu-taken="${esc(c.key)}"><div><b>City row ${esc(c.key)}</b>: ${esc(fact)}.</div><p class="small"><b>Taken:</b> you picked it for your report of ${esc(F.fmtAt(t.at))}${t.plate ? `, ${esc(t.plate)}` : ''}.</p>${t.movable ? `<div class="row">${btn('move', r.id, 'Move it to this report', '', ` data-key="${esc(c.key)}"`)}</div>` : ''}</div>`;
      return `<div class="fu-cand"><div><b>City row ${esc(c.key)}</b>: ${esc(fact)}.</div><div class="row">${btn('pick', r.id, 'This one is mine', '', ` data-key="${esc(c.key)}"`)}</div></div>`;
    };
    const how = F.hasRef(r)
      ? `Compare with your 311 number on <a href="${STATUS_311}" target="_blank" rel="noopener">311's status page</a>: it shows the address and status 311 gave your complaint.`
      : `No 311 number on this report: compare the time, address and type with what you sent. If 311 texts you a number, paste it in the 311 number box above and check it on <a href="${STATUS_311}" target="_blank" rel="noopener">311's status page</a>.`;
    return `<div class="fu-cands">${list.filter(Boolean).map(one).join('')}<p class="small" data-fu-how>${how}</p></div>`;
  }
  function closedFormHTML(r) {
    // nothing chosen for the rider: the time starts empty and the list on "Choose..." (Save says what is missing)
    const opts = [...F.NO_TICKET, ...F.DONE, 'Other'];
    return `<div class="fu-form" data-fu-form="${esc(r.id)}">
      <label class="f" for="fu-cl-at">When 311's message said it was closed (New York time)<input type="datetime-local" id="fu-cl-at" value=""></label>
      <label class="f" for="fu-cl-label">What it said<select id="fu-cl-label"><option value="" selected>Choose...</option>${opts.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select></label>
      <label class="f" for="fu-cl-text">311's words, if you paste them (optional)<textarea id="fu-cl-text" rows="3"></textarea></label>
      <p class="tip">Kept as your note, and marked so everywhere, until the city publishes its own closing time, which then replaces it.</p>
      <p class="notice warn small" id="fu-cl-why" role="status" hidden></p>
      <div class="row">${btn('closed311-save', r.id, 'Save the closing', 'primary')}${btn('closed311-cancel', r.id, 'Cancel')}</div></div>`;
  }
  // the chip on a report in the list
  function chipHTML(r) {
    if (!r || r.kind === 'idling' || !R.isTracked(r)) return '';
    const ev = F.evaluate(r, ctx()); if (!ev) return '';
    const chip = (cls, t) => `<span class="chip${cls ? ' ' + cls : ''}" data-fu-chip="${esc(ev.id)}">${esc(t)}</span>`;
    // a city row found by time and place is only a possible match until the rider picks it
    if (ev.id === 'ready') return ev.draft ? chip('bad', 'Closed, still there (draft)') : ev.match && ev.match.kind === 'time-place' ? chip('warn', 'Possible match: closed, still there') : chip('bad', 'Closed, and still there');
    if (ev.id === 'ambiguous') return chip('warn', 'Pick your city row');
    if (ev.id === 'not-found') return chip('warn', F.NOT_FOUND);
    if (ev.id === 'taken') return chip('warn', 'City row picked for another report');
    if (ev.id === 'open') return chip('warn', 'NYPD: open');
    if (['wait-city', 'not-yet'].includes(ev.id)) return chip('', 'City data: not yet');
    const c = r.city, cl = ev.closing;
    if (cl && c && c.closed && cl.src === 'city') {
      const m = F.minsBetween(c.created, c.closed), maybe = ev.match && ev.match.kind === 'time-place' ? '?' : '';
      return chip(F.labelKind(cl.label) === 'done' ? 'ok' : F.labelKind(cl.label) === 'noticket' || m < 10 ? 'bad' : 'warn', `NYPD closed in ${F.fmtMin(m)}${maybe}`);
    }
    if (cl) return chip('warn', `Closed (your note): ${R.labelOf(cl.label)}`);
    return '';
  }
  // what "Save my records as a file" holds, said as it is: each row carries the city's row key, and the city's public
  // row for that key shows the address 311 gave the complaint
  const ROWS_HOLD = "No plate, photo, name or 311 number, and no GPS point. Each row holds the city's row key, and the city's public row for that key shows the address 311 gave the complaint.";
  const ROWS_WHAT = n => `${n} row${n === 1 ? '' : 's'}. ${ROWS_HOLD}`;
  const poolRows = list => F.poolRows(list || [], { now: now(), appVersion: D.appVersion });
  function summaryHTML(list) {
    const s = F.summaryLine(list, ctx()), n = poolRows(list).length;
    return `<div class="notice ${s.empty ? 'warn' : s.tone} fu-sum" id="fu-sum"><p>${esc(s.text)}</p>${n ? `<div class="row"><button class="btn small" type="button" data-fu="rows">Save my records as a file</button><span class="small" data-fu-rows-what>${esc(ROWS_WHAT(n))}</span></div>` : ''}</div>`;
  }

  // ---------- the city's data: due look-ups, one at a time; a failed one rests 10 minutes ----------
  let checking = false; const failedAt = new Map();
  async function checkOne(id) {
    const r = D.store.get(id), url = r && F.queryUrl(r); if (!url) return false;
    let rows; try { rows = await D.fetchJSON(url); } catch { failedAt.set(id, Date.now()); return false; }
    const r2 = D.store.get(id); if (!r2) return false;
    F.applyCheck(r2, rows, now()); settleOutcome(r2);
    await D.store.save(r2); return true;
  }
  // only a city row the rider said is theirs may fill in "What happened"; what it filled in is noted, so taking the
  // pick back can undo it (and nothing the rider chose themselves). A row saved with an older label fills in today's.
  function settleOutcome(r) {
    const c = r.city, label = c && R.labelOf(c.result);
    if (!(c && c.match === 'rider' && c.closed && (!r.outcome || r.outcome === 'Waiting') && (D.outcomes || []).includes(label))) return;
    // a row another of the rider's reports is on fills in nothing: one closing must not count twice (Stats, ticketed)
    if (F.sharedOf(r, F.cityIndex(D.store.all())).length) return;
    r.outcome = label; r.follow = r.follow && typeof r.follow === 'object' ? r.follow : { v: F.VERSION }; r.follow.outcomeSet = label;
  }
  async function autoCheck() {
    if (checking || !online()) return; checking = true; let changed = false;
    try {
      const due = F.dueForCheck(D.store.all().filter(r => !(Date.now() - (failedAt.get(r.id) || 0) < 10 * 60e3)), now());
      for (const r of due) { if (!online()) break; changed = (await checkOne(r.id)) || changed; }
    } finally { checking = false; }
    if (changed) D.redraw();
  }
  // how this precinct closes this kind of complaint, and what was closed in the same minute: once a day, panel open
  let ctxBusy = false; const ctxTried = new Map();
  async function loadContext(id) {
    const r = D.store.get(id), c = r && r.city; if (!c || !c.closed || !c.precinct || !online() || ctxBusy) return;
    const cx = (r.follow || {}).ctx;
    if (cx && String(cx.key) === String(c.key) && now() - Date.parse(cx.at) < 864e5) return;
    if (Date.now() - (ctxTried.get(id) || 0) < 60 * 60e3) return;
    ctxBusy = true; ctxTried.set(id, Date.now());
    try {
      const out = { key: c.key, at: new Date(now()).toISOString(), precinct: null, minute: null };
      try { out.precinct = F.parsePrecinct(await D.fetchJSON(F.precinctQueryUrl(c, now()))); } catch {}
      try { out.minute = F.parseSameMinute(await D.fetchJSON(F.sameMinuteQueryUrl(c)), c); } catch {}
      if (!out.precinct && !out.minute) return;
      const r2 = D.store.get(id); if (!r2) return;
      r2.follow = r2.follow && typeof r2.follow === 'object' ? r2.follow : { v: F.VERSION }; r2.follow.ctx = out;
      await D.store.save(r2); D.redraw();
    } finally { ctxBusy = false; }
  }
  function afterLog(openId) { autoCheck(); if (openId) loadContext(openId); }

  // ---------- the phone's clock against this site's Date header ----------
  // A HEAD request with cache: 'no-store'. The service worker answers only GET, so a HEAD goes to the network. The
  // header counts whole seconds, so its middle (+500 ms) is compared with the middle of the round trip.
  let clock = null;
  async function clockCheck() {
    if (!online()) return null;
    if (clock && Date.now() - clock.t < 10 * 60e3) return clock.v;
    try {
      const t0 = Date.now(), res = await within(fetch(D.clockUrl || location.href.split('#')[0], { method: 'HEAD', cache: 'no-store' }), 5000), t1 = Date.now();
      const d = res && res.headers ? Date.parse(res.headers.get('date') || '') : NaN; if (!isFinite(d)) return null;
      const v = { offsetMs: Math.round((t0 + t1) / 2 - (d + 500)), rttMs: t1 - t0, at: new Date(t1).toISOString(), via: "HEAD request to this site, its Date header" };
      clock = { t: Date.now(), v }; return v;
    } catch { return null; }
  }

  // ---------- a later look: a photo through the camera, or "it's gone" / "can't tell" in one tap ----------
  async function addLook(id, file, seen) {
    if (!D.store.get(id)) return;
    const phoneAt = new Date(now());
    let at = phoneAt, exif = null, pos = null, plate = '', sure = null, c = null;
    if (file) {
      D.toast('Reading the photo…');
      const meta = await D.photoMeta(file).catch(() => ({})) || {};
      const e = meta.when ? R.fromLocalInput(meta.when) : null; if (e && isFinite(e)) { exif = e; at = e; }
      if (meta.lat != null && meta.lon != null) pos = { lat: meta.lat, lon: meta.lon, acc: meta.acc ?? null, src: 'exif' };
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
      if (!bmp) { D.toast('Could not open that photo.'); return; }
      c = D.canvasFrom(bmp, 1920);
      try { const res = await within(D.read(await createImageBitmap(bmp), { maxSide: 1600, zoom: true }), 20000); if (res && res.plate && res.score >= 3.4) { plate = res.plate; sure = !!res.sure; } } catch {}
    }
    if (!pos) { const p = await D.hereNow(file ? 6000 : 4000); if (p) pos = { lat: p.lat, lon: p.lon, acc: p.acc ?? null, src: 'current' }; }
    const ck = await clockCheck();
    const r = D.store.get(id); if (!r) return;
    const n = (r.rechecks || []).length + 1, key = `${r.id}#k${n}`;
    const kept = c ? await D.keepPhoto({ ...r, plate, observedAt: R.toLocalInput(at) }, c, key) : false;
    const k = { at: at.toISOString(), phoneAt: phoneAt.toISOString(), exifAt: exif ? exif.toISOString() : '', timeSource: exif ? 'exif' : 'phone',
      lat: pos ? pos.lat : null, lon: pos ? pos.lon : null, acc: pos ? pos.acc : null, locSource: pos ? pos.src : '',
      plate, plateSure: sure, seen, clock: ck, thumb: c ? D.canvasFrom(c, 240).toDataURL('image/jpeg', 0.6) : '', photo: kept ? key : '' };
    // the report as it is now, not as it was before the photo was kept: 311's number can have arrived in between
    const now2 = D.store.get(id); if (!now2) return;
    now2.rechecks = [...(now2.rechecks || []), k];
    await D.store.save(now2);
    const ev = F.evaluate(now2, ctx());
    D.toast(seen === 'gone' ? `Noted: gone at ${F.fmtAt(at)}` : seen === 'unsure' ? `Noted: couldn't tell, ${F.fmtAt(at)}` : ev && ev.id === 'ready' ? `${ev.title}: the record can be made` : plate && F.normPlate(plate) === F.normPlate(r.plate) ? `Same plate read, ${F.fmtAt(at)}` : plate ? `Read another plate, ${F.fmtAt(at)}` : `Saved, ${F.fmtAt(at)}; the plate could not be read`);
    if (test()) test().look = { id, k: { ...k, thumb: !!k.thumb } };
    D.redraw(); offer(true);
  }

  // ---------- the offer of a second look, on the Report screen ----------
  // Worked out again on every GPS fix (a pass over the reports, no network); the line is only redrawn when it changes,
  // so a fix never moves a button under the rider's thumb.
  let offerKey = '';
  function offer(force) {
    const el = document.getElementById('fu-offer'); if (!el || !D) return;
    const pos = D.position ? D.position() : null, o = pos ? F.nearbyOffer(D.store.all(), pos, now()) : null;
    if (!o) { el.hidden = true; el.innerHTML = ''; offerKey = ''; return; }
    const key = `${o.r.id}:${Math.floor(o.agoMin / 5)}`; if (!force && key === offerKey && !el.hidden) return; offerKey = key;
    el.className = 'fu-offer'; el.hidden = false;
    const note = F.offerNote(o);
    el.innerHTML = `<p>${esc(F.offerLine(o))}</p>${btn('photo', o.r.id, 'Photo', 'primary')}${btn('gone', o.r.id, 'Gone')}${btn('dismiss', o.r.id, '✕', 'x', ' aria-label="Not now, for this report"')}${note ? `<span class="fu-when" data-fu-when>${esc(note)}</span>` : ''}`;
  }

  // ---------- clicks ----------
  async function onClick(e) {
    const b = e.target.closest('[data-fu]'); if (!b || !D) return;
    const k = b.dataset.fu, id = b.dataset.id;
    if (k === 'photo') { photoFor = id; inPhoto.click(); return; }
    if (k === 'gone' || k === 'unsure') { b.disabled = true; await addLook(id, null, k); return; }
    if (k === 'dismiss') { const r = D.store.get(id); if (r) { r.follow = r.follow && typeof r.follow === 'object' ? r.follow : { v: F.VERSION }; r.follow.dismissed = new Date(now()).toISOString(); await D.store.save(r); } offer(true); return; }
    if (k === 'check') { b.disabled = true; b.textContent = 'Looking…'; const ok = await checkOne(id); if (!ok) D.toast("Couldn't reach NYC Open Data."); D.redraw(); return; }
    // a row picked for another report is refused here (F.choose with the list): it can only be moved
    if (k === 'pick') { const r = D.store.get(id); if (r && F.choose(r, b.dataset.key, D.store.all())) { settleOutcome(r); await D.store.save(r); D.toast('Saved as yours'); } else if (r && F.takenBy(D.store.all(), b.dataset.key, id)) D.toast('That city row is picked for another report'); D.redraw(); return; }
    if (k === 'move') {
      const r = D.store.get(id), from = r && F.move(D.store.all(), r, b.dataset.key);
      if (from) {
        // the report it came from loses what the pick filled in, as when a pick is taken back
        if (from.follow.outcomeSet && R.labelOf(from.outcome) === R.labelOf(from.follow.outcomeSet)) from.outcome = 'Waiting'; delete from.follow.outcomeSet;
        await D.store.save(from); settleOutcome(r); await D.store.save(r); D.toast('Moved to this report');
      }
      D.redraw(); return;
    }
    if (k === 'unpick') {
      const r = D.store.get(id);
      if (r && F.unchoose(r)) { if (r.follow.outcomeSet && R.labelOf(r.outcome) === R.labelOf(r.follow.outcomeSet)) r.outcome = 'Waiting'; delete r.follow.outcomeSet; await D.store.save(r); D.toast('Taken back: pick again, or none'); }
      D.redraw(); return;
    }
    if (k === 'closed311') { formFor = id; D.redraw(); return; }
    if (k === 'closed311-cancel') { formFor = ''; D.redraw(); return; }
    if (k === 'closed311-save') {
      const r = D.store.get(id), at = ($('#fu-cl-at') || {}).value || '', text = (($('#fu-cl-text') || {}).value || '').trim(), pick = ($('#fu-cl-label') || {}).value || '';
      const why = F.riderClosedWhy(at, text, pick);
      if (why) { D.toast(F.RIDER_CLOSED_WHY[why]); const p = $('#fu-cl-why'); if (p) { p.textContent = F.RIDER_CLOSED_WHY[why]; p.hidden = false; } return; }
      if (!r || !F.riderClosed(r, at, text, pick, now())) return;
      await D.store.save(r); formFor = ''; D.toast('Saved as your note of 311\'s message'); D.redraw(); return;
    }
    if (k === 'kphoto') { const r = D.store.get(id), x = r && (r.rechecks || [])[+b.dataset.k]; if (x && x.photo) D.savePhoto(x.photo, D.photoName(r, `-recheck${+b.dataset.k + 1}`)); return; }
    if (k === 'rows') { saveRows(); return; }
    if (k === 'record') { openRecord(id); return; }
    if (k === 'rec-close') { closeRecord(); return; }
    if (k === 'rec-undo') { undoCover(); return; }
    if (k === 'rec-noplate') { if (job && SLOTS.includes(b.dataset.slot)) { job.noPlate[b.dataset.slot] = !job.noPlate[b.dataset.slot]; drawRecordBody(); } return; }
    if (k === 'zoom-close') { closeZoom(); return; }
    if (k === 'rec-make') { makeRecord(); return; }
    if (k === 'rec-share') { shareRecord(); return; }
  }

  // ---------- "Save my records as a file": the rows that could be pooled later (no upload, no import) ----------
  async function saveRows() {
    const rows = poolRows(D.store.all());
    if (!rows.length) { D.toast('Nothing to save yet: no closing with a later look.'); return; }
    const when = new Date(now()), csv = F.poolCSV(rows), jsonl = rows.map(x => JSON.stringify(x)).join('\n') + '\n';
    const readme = `Rows of "closed, and still there" made by TattleTale NYC on one rider's phone (${F.FORMAT} version ${F.VERSION}).\nOne row per report that has a closing and a later look. No plate, photo, face, name or 311 number, and no GPS point.\ncity_key is the unique key of a row in NYC Open Data's 311 Service Requests: anyone can look it up, and that public row shows the address 311 gave the complaint.\nmatch "time-place" means the app matched that row by time and place only; "rider" means the rider said it is theirs.\nThe sha256 columns are commitments to pictures that stay on the phone.\n`;
    const blob = await root.TTBackup.zipStore([{ name: 'records.jsonl', data: jsonl }, { name: 'records.csv', data: csv }, { name: 'README.txt', data: readme }], when);
    const name = `tattletale-records-${R.toLocalInput(when).slice(0, 10)}.zip`;
    if (test()) test().rows = { rows, csv, jsonl, name, readme };
    D.download(blob, name);
    D.toast(`Saved ${rows.length} row${rows.length === 1 ? '' : 's'} as ${name}`);
  }

  // ---------- the record: covers, the rider's look, the picture ----------
  function modal(html) { const root2 = $('#modal-root'); root2.innerHTML = `<div class="modal fu-modal" role="dialog" aria-modal="true" aria-label="The record"><div class="card">${html}</div></div>`; }
  const status = t => { const s = $('#fu-rec-status'); if (s) s.textContent = t; };
  function startWorker() {
    return new Promise((ok, no) => {
      let w; try { w = new Worker(D.redactWorker || 'redact-worker.js'); } catch (err) { no(err); return; }
      const pend = new Map(); let seq = 0, dead = null;
      // A worker that dies, before or after loading, or a detect that errors: every detect still waiting is rejected
      // (and any later one at once), so the dialog fails closed to the text-only record with the reason instead of
      // staying on "Covering plates and faces..." for good.
      const die = err => { if (!dead) dead = err; clearTimeout(timer); w.terminate(); no(dead); for (const p of pend.values()) p.rej(dead); pend.clear(); };
      const api = { end: () => w.terminate(), detect: bitmap => new Promise((res, rej) => { if (dead) { rej(dead); return; } const id = ++seq; pend.set(id, { res, rej }); w.postMessage({ type: 'detect', id, bitmap }, [bitmap]); }) };
      const timer = setTimeout(() => die(new Error('the detectors took over a minute to load')), 60000);
      w.onmessage = e => {
        const m = e.data;
        if (m.type === 'ready') { clearTimeout(timer); api.loadMs = m.ms; ok(api); }
        else if (m.type === 'error') die(new Error(m.message || 'the detectors failed'));
        else { const p = pend.get(m.id); if (p) { pend.delete(m.id); p.res(m); } }
      };
      w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); die(new Error((e && e.message) || 'the detector worker stopped')); };
      w.onmessageerror = () => die(new Error('the detector worker sent a message that could not be read'));
      w.postMessage({ type: 'init' });
    });
  }
  // a stored photo with its caption strip cut off exactly; { canvas, blob } or { why }
  async function loadPhoto(key) {
    const blob = key ? await D.store.getPhoto(key) : null; if (!blob) return { why: 'No photo is kept on this phone for it.' };
    const bmp = await createImageBitmap(blob).catch(() => null); if (!bmp) return { why: 'The photo could not be opened.', blob };
    const h = X.imageHeight(bmp.height); if (h == null) return { why: 'Its caption strip could not be found, so the plate printed under it could not be cut off.', blob };
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = h; c.getContext('2d').drawImage(bmp, 0, 0, bmp.width, h, 0, 0, bmp.width, h);
    bmp.close && bmp.close();
    return { canvas: c, blob, stored: { w: bmp.width, h: h + X.stripRows(h) } };
  }
  const SLOTS = ['first', 'second'];
  // every cover of a picture: the detectors' plates and faces, the plate reader's own box (readBoxes), the rider's
  const coversOf = slot => { const p = job.pics[slot]; return p && p.canvas && job.found[slot] ? X.planCovers(job.found[slot], p.canvas.width, p.canvas.height, { rider: job.rider[slot] }) : []; };
  // whether a photo goes into the record, and why not: the detectors failed (every photo out), none is kept, no cover
  // lies on where the reader read the plate, or the app could not check the plate cover (F.photoGate). A photo the
  // app could not check comes back only by the rider's hand in this dialog: a cover drawn on it now (job.stack holds
  // the covers drawn since the dialog opened; those kept from before do not count), or "No plate shows in this photo".
  function gateOf(s) {
    const p = job.pics[s];
    if (job.fail) return { in: false, why: 'detectors' };
    if (!p || !p.canvas) return { in: false, why: 'nophoto' };
    // the covers drawn on this photo since the dialog opened, in its pixels (the last n of job.rider[s]); only a
    // plate-sized one counts (F.photoGate, X.plateSizedCover)
    const n = job.stack.filter(x => x === s).length, drawn = n ? job.rider[s].slice(-n).map(c => X.fromNorm(c, p.canvas.width, p.canvas.height)) : [];
    return F.photoGate(s === 'first' ? job.plate1 : job.k.plate, coversOf(s), job.readAt[s], { drawn, W: p.canvas.width, noPlate: !!job.noPlate[s] });
  }
  const gates = () => Object.fromEntries(SLOTS.map(s => [s, gateOf(s)]));
  const leftOutWhy = (s, g) => (g.why === 'nophoto' ? `Left out. ${job.pics[s].why}` : F.leftOutText(g.why));
  function covered(slot, outline) {
    const p = job.pics[slot], c = document.createElement('canvas'); c.width = p.canvas.width; c.height = p.canvas.height;
    const g = c.getContext('2d'); g.drawImage(p.canvas, 0, 0); g.fillStyle = '#111';
    const cs = coversOf(slot); for (const b of cs) g.fillRect(Math.floor(b.x1), Math.floor(b.y1), Math.ceil(b.x2 - b.x1) + 1, Math.ceil(b.y2 - b.y1) + 1);
    if (outline) { g.lineWidth = Math.max(3, c.width / 300); g.strokeStyle = '#ffd400'; for (const b of cs.filter(x => x.by === 'rider')) g.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1); }
    return c;
  }
  async function openRecord(id) {
    const r = D.store.get(id), ev = r && F.evaluate(r, ctx()); if (!ev || !ev.record) { D.toast('No record can be made for this report yet.'); return; }
    if (job && job.worker) job.worker.end();
    const rec = (r.follow && r.follow.record) || {}, rc = rec.covers || {};
    job = { id, k: ev.look.k, plate1: r.plate || '', rider: { first: [...(rc.first || [])], second: [...(rc.second || [])] }, stack: [], noPlate: { first: false, second: false }, withRef: !!rec.withRef, pics: {}, found: {}, readAt: {}, fail: '', t0: performance.now(), times: {} };
    const my = job;
    modal(`<div class="fu-head"><h2>Make the record</h2>${btn('rec-close', id, 'Close')}</div><div class="fu-scroll"><p class="small" id="fu-rec-status" role="status">${esc(`Covering plates and faces, on this phone. ${F.SLOW}`)}</p><div id="fu-rec-body"></div></div>`);
    for (const s of SLOTS) my.pics[s] = await loadPhoto(s === 'first' ? r.id : my.k.photo);
    // the status line says which photo the phone is on, and that it can take a minute or two (F.coverStatus); a slow
    // phone is not a failure, so nothing here drops a photo for taking long
    const have = SLOTS.filter(s => my.pics[s].canvas), say = (stage, s) => { if (job === my) status(F.coverStatus(stage, s, have.indexOf(s) + 1, have.length)); };
    // Each photo is read again, on the very picture the record draws: the reader says where it read the plate (its
    // box, in that picture's pixels), and that is covered whatever the detectors find. The first photo's read also
    // tells whether both of the app's readers agree on its plate.
    const rd = {}; my.readAt = {};
    for (const s of SLOTS) {
      const c = my.pics[s].canvas; if (c) say('read', s);
      // a reader that gives nothing within 45 s leaves the earlier rule for that photo (F.photoGate), never a bare plate
      rd[s] = c ? await within(D.read(await createImageBitmap(c), { maxSide: 1600, zoom: true }).catch(() => null), 45000) : null;
      my.readAt[s] = rd[s] ? { plate: rd[s].plate || '', box: F.readBoxOf(rd[s], c.width, c.height) } : null;
    }
    const first = rd.first;
    my.reads = { first: { plate: r.plate, sure: first ? !!(first.plate && F.normPlate(first.plate) === F.normPlate(r.plate) && first.sure) : null }, second: { plate: my.k.plate || '', sure: my.k.plateSure ?? null } };
    // the detectors: any failure leaves every photo out (fail closed); the record is then text only and says why
    const t1 = performance.now();
    try {
      if (have.length) say('load', have[0]);
      my.worker = await startWorker(); my.times.load = Math.round(performance.now() - t1);
      for (const s of SLOTS) {
        const p = my.pics[s]; if (!p.canvas) continue;
        say('cover', s);
        const res = await my.worker.detect(await createImageBitmap(p.canvas)), rb = my.readAt[s] && my.readAt[s].box;
        my.found[s] = { plates: res.plates || [], faces: res.faces || [], readBoxes: rb ? [rb] : [] }; my.times[s] = res.ms;
      }
    } catch (err) { my.fail = String(err && err.message || err || 'unknown error'); my.found = {}; }
    finally { if (my.worker) { my.worker.end(); my.worker = null; } }
    my.times.ready = Math.round(performance.now() - my.t0);
    if (job !== my) return;
    drawRecordBody();
  }
  function closeRecord() { if (job && job.worker) job.worker.end(); if (job && job.url) URL.revokeObjectURL(job.url); job = null; $('#modal-root').innerHTML = ''; D.redraw(); }
  // the record's photos hold at least one picture: the rider must say they looked before it can be shared
  const needTick = () => !!job && !job.fail && SLOTS.some(s => gateOf(s).in);
  function factsNow(r) {
    const ev = F.evaluate(r, ctx()); if (!ev || !ev.record) return null;
    const cx = (r.follow || {}).ctx, g = gates();
    return F.recordFacts(r, ev, { reads: job.reads, firstPhoto: !!job.pics.first.blob, withRef: job.withRef, covers: { first: g.first.in, second: g.second.in }, why: { first: g.first.why, second: g.second.why }, hand: { first: F.handOf(g.first), second: F.handOf(g.second) },
      checked: needTick() && job.checked, context: cx && r.city && String(cx.key) === String(r.city.key) ? { precinct: cx.precinct, minute: cx.minute } : null });
  }
  // The dialog, top to bottom in the order a rider needs it: the warning and the two pictures, the covers, the tick,
  // Make, the record with Share above it, and the long reasons last. Close stays at the top (.fu-head). Drawn again
  // after every cover or undo: that clears the tick (it is never stored) and any record made before the change.
  function drawRecordBody() {
    job.checked = false; job.out = null; if (job.url) { URL.revokeObjectURL(job.url); job.url = ''; }
    const r = D.store.get(job.id), facts = r && factsNow(r), body = $('#fu-rec-body'); if (!facts || !body) return;
    let h = '';
    if (job.fail) h += `<div class="notice bad" id="fu-rec-fail"><b>Plates and faces could not be covered on this phone</b> (${esc(job.fail)}). No photo goes into this record: it is made of text only.</div>`;
    else {
      const w = F.hidingWarning();
      h += `<div class="notice warn fu-warn" id="fu-rec-warn"><p><b>${esc(w[0])}</b> ${esc(w[1])} ${esc(w[2])}</p><p><b>Check both pictures yourself.</b> Tap a picture to see it full size. Drag across anything the app missed to cover it.</p></div><div class="fu-pics">`;
      const g = gates();
      for (const s of SLOTS) {
        const p = job.pics[s], label = s === 'first' ? 'First photo, when reported' : 'Second photo, after the closing';
        const out = p.canvas && !g[s].in ? `<div class="notice bad small" data-fu-out="${s}">${esc(F.leftOutText(g[s].why))} ${esc(g[s].why === 'unchecked' ? F.UNCHECKED_BACK : F.PLATE_BACK)}</div>` : '';
        // the app could not check the plate cover: the photo's line says why, and how it went in if it did
        const note = p.canvas && g[s].note ? `<div class="notice warn small" data-fu-note="${s}">${esc(g[s].note)}</div>` : '';
        // the second way back, and the way to take it back
        const np = p.canvas && ((!g[s].in && g[s].why === 'unchecked') || g[s].noPlate) ? `<div class="row">${btn('rec-noplate', job.id, job.noPlate[s] ? 'Take that back: a plate may show' : esc(F.NO_PLATE), '', ` data-slot="${s}"`)}</div>` : '';
        // the label first: at 375 px the pictures stack, and a label under its picture reads as the next one's heading
        h += `<div class="fu-pic" data-fu-pic="${s}"><span class="fu-pic-label">${label}</span>${p.canvas ? `<canvas data-fu-slot="${s}" role="button" tabindex="0" aria-label="${label}, covered. Tap to see it full size; drag to cover."></canvas>` : `<div class="notice warn small">${esc(p.why)}</div>`}${note}${out}${np}</div>`;
      }
      h += `</div><div class="row">${btn('rec-undo', job.id, 'Undo my last cover', '', job.stack.length ? '' : ' disabled')}<span class="small muted" id="fu-rec-count">${coverCount()}</span></div>`;
      if (needTick()) h += `<label class="cb fu-tick" for="fu-rec-ok"><input type="checkbox" id="fu-rec-ok"><span>${esc(F.TICK)}</span></label>`;
    }
    h += `<label class="cb small" for="fu-rec-ref"><input type="checkbox" id="fu-rec-ref"${job.withRef ? ' checked' : ''}><span>Print my 311 number on it (off: the city's own row key is printed, and anyone can look that up)</span></label>`;
    h += `<div class="row">${btn('rec-make', job.id, job.fail ? 'Make the text-only record' : 'Make the record', 'primary')}</div><div class="fu-out" id="fu-rec-out"></div>`;
    h += `<div><h3>How strong it is</h3><span class="fu-grade ${esc(facts.grade)}" id="fu-rec-grade">Strength: ${esc(facts.grade)}</span><ul class="fu-reasons" id="fu-rec-reasons">${facts.reasons.map(x => `<li class="${x.level}"><span class="i">${x.level === 'ok' ? '✓' : x.level === 'major' ? '✕' : '!'}</span><span>${esc(x.text)}</span></li>`).join('')}</ul></div>`;
    h += `<div class="fu-ctx" id="fu-rec-lines"><p>${esc(facts.shows)}</p><p>${esc(facts.restsOn)}</p><p>${esc(facts.notShown)}</p></div>`;
    if (D.draw) D.draw(body, h); else body.innerHTML = h; // draw keeps the keyboard on the button just pressed
    status(job.fail ? 'Text only: the reason is below.' : `Covered: ${coverCount()}. Ready ${(job.times.ready / 1000).toFixed(1)} s after you tapped.`);
    $('#fu-rec-ref').onchange = e => { job.withRef = e.target.checked; if (job.out) makeRecord(); };
    // a tick or untick makes the picture again (it says who checked): Share is off at once until the new one is made
    const ok = $('#fu-rec-ok'); if (ok) ok.onchange = e => { job.checked = e.target.checked; if (job.out) makeRecord(); else shareState(); };
    for (const cv of document.querySelectorAll('canvas[data-fu-slot]')) paintPreview(cv), bindDrag(cv);
    paintZoom();
    if (test()) test().recordJob = { fail: job.fail, gates: gates(), reads: JSON.parse(JSON.stringify(job.readAt)), needTick: needTick(), times: { ...job.times }, found: JSON.parse(JSON.stringify(job.found)), sizes: Object.fromEntries(SLOTS.map(s => [s, job.pics[s].canvas ? { w: job.pics[s].canvas.width, h: job.pics[s].canvas.height, stored: job.pics[s].stored } : null])), covers: Object.fromEntries(SLOTS.map(s => [s, coversOf(s)])) };
  }
  const coverCount = () => SLOTS.map(s => { const cs = coversOf(s), a = cs.filter(x => x.by === 'auto').length, m = cs.length - a; return `${s === 'first' ? 'first photo' : 'second photo'} ${a} by the app${m ? ` + ${m} by you` : ''}`; }).join(', ');
  function paintPreview(cv) { const c = covered(cv.dataset.fuSlot, true); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); }
  // a cover of the rider's own, in picture pixels: kept as fractions, so it is redrawn at any size
  function addCover(s, box, W, H) { job.rider[s].push(X.toNorm(box, W, H)); job.stack.push(s); drawRecordBody(); }
  // On a preview a drag covers and a tap opens the picture at full size. A finger that moves under 10 px is a tap.
  function bindDrag(cv) {
    let from = null, start = null, moved = false;
    const at = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; };
    cv.addEventListener('pointerdown', e => { from = at(e); start = [e.clientX, e.clientY]; moved = false; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); e.preventDefault(); });
    cv.addEventListener('pointermove', e => {
      if (!from) return;
      if (!moved && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 10) return;
      moved = true; const [x, y] = at(e); paintPreview(cv);
      const g = cv.getContext('2d'); g.lineWidth = Math.max(3, cv.width / 300); g.strokeStyle = '#ffd400'; g.strokeRect(from[0], from[1], x - from[0], y - from[1]);
    });
    const end = e => {
      if (!from) return; const s = cv.dataset.fuSlot;
      if (!moved) { from = null; openZoom(s); return; }
      const [x, y] = at(e), W = cv.width, H = cv.height;
      const box = X.dragRect(from[0], from[1], x, y, W, H, Math.max(12, Math.round(W / 60))); from = null;
      addCover(s, box, W, H);
    };
    cv.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openZoom(cv.dataset.fuSlot); } });
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', () => { from = null; paintPreview(cv); });
  }
  function undoCover() { if (!job || !job.stack.length) return; const s = job.stack.pop(); job.rider[s].pop(); drawRecordBody(); }

  // ---------- one picture at full size: a finger moves around it (or pinches), a tap covers what the app missed ----------
  // At 375 px a preview is about 340 px wide, so a face 20 px high in a 1600 px photo is 4 px on screen. Here the
  // picture is shown one picture pixel to one screen pixel (CSS), at least twice the screen's width.
  function openZoom(s) {
    closeZoom(true);
    const p = job && job.pics[s], root2 = $('#modal-root'); if (!p || !p.canvas || !root2) return;
    const z = document.createElement('div'); z.className = 'fu-zoom'; z.id = 'fu-zoom'; z.dataset.slot = s;
    z.setAttribute('role', 'dialog'); z.setAttribute('aria-modal', 'true'); z.setAttribute('aria-label', `${s === 'first' ? 'First' : 'Second'} photo at full size`);
    z.innerHTML = `<div class="bar">${btn('zoom-close', job.id, 'Back to the record', 'primary')}${btn('rec-undo', job.id, 'Undo my last cover')}<p>${s === 'first' ? 'First' : 'Second'} photo, full size. Move around it with a finger. Tap anything the app missed to cover it.</p></div><div class="pan"><canvas role="button" tabindex="0" aria-label="The photo at full size, covered. Tap to cover. On a keyboard the arrow keys move a ring and Enter covers what is in it."></canvas><div class="fu-ring" hidden></div></div>`;
    root2.appendChild(z);
    const cv = z.querySelector('canvas');
    const half = () => Math.max(20, Math.round(Math.min(cv.width, cv.height) / 40));
    const coverAt = (x, y) => addCover(s, X.dragRect(x - half(), y - half(), x + half(), y + half(), cv.width, cv.height), cv.width, cv.height);
    cv.addEventListener('click', e => { if (!job) return; const b = cv.getBoundingClientRect(); coverAt((e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height); });
    // the same without a finger: the arrow keys move a ring, half its width at a time, and Enter covers what is in it
    const ring = z.querySelector('.fu-ring'); let at = null;
    cv.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!job || (!d && e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); const h = half(), k = cv.clientWidth / cv.width;
      if (at && !d) coverAt(...at);
      at = at ? [0, 1].map(i => Math.max(h, Math.min((i ? cv.height : cv.width) - h, at[i] + (d ? d[i] * h : 0)))) : [cv.width / 2, cv.height / 2];
      Object.assign(ring.style, { left: `${(at[0] - h) * k}px`, top: `${(at[1] - h) * k}px`, width: `${2 * h * k}px`, height: `${2 * h * k}px` }); ring.hidden = false;
      ring.scrollIntoView({ block: 'center', inline: 'center' });
    });
    paintZoom();
  }
  function paintZoom() {
    const z = $('#fu-zoom'); if (!z || !job) return;
    const s = z.dataset.slot, cv = z.querySelector('canvas'), c = covered(s, true), pan = z.querySelector('.pan');
    cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0);
    cv.style.width = `${Math.max(c.width, 2 * (pan.clientWidth || 375))}px`;
    const u = z.querySelector('[data-fu="rec-undo"]'); if (u) u.disabled = !job.stack.length;
    if (test()) test().zoom = { slot: s, w: c.width, cssW: Math.round(cv.getBoundingClientRect().width), viewW: pan.clientWidth, riders: job.rider[s].length };
  }
  function closeZoom(quiet) {
    const z = $('#fu-zoom'); if (!z) return; const s = z.dataset.slot; z.remove();
    if (test()) test().zoom = null;
    if (!quiet) { const cv = document.querySelector(`canvas[data-fu-slot="${s}"]`); if (cv) { cv.closest('.modal').inert = false; cv.scrollIntoView({ block: 'center' }); cv.focus({ preventScroll: true }); } }
  }

  // the Share button and the reason it is off, from the tick
  function shareState() {
    const b = $('[data-fu="rec-share"]'), why = $('#fu-rec-sharewhy'); if (!b || !job || !job.out) return;
    // stale: being made again (or that failed): what is on screen is not what would be shared
    const off = !!job.out.stale || (job.out.needTick && !job.out.checked); b.disabled = off; if (why) why.hidden = !(job.out.needTick && !job.out.checked);
  }
  let makeSeq = 0;
  async function makeRecord() {
    if (!job) return; const my = job, r = D.store.get(my.id), facts = r && factsNow(r); if (!facts) return;
    const seq = ++makeSeq, checked = needTick() && my.checked;
    // the record made before is out of date from this moment: Share off now, and it stays off if this one fails
    if (my.out) { my.out.stale = true; shareState(); }
    const b = $('[data-fu="rec-make"]'); if (b) b.disabled = true; status('Making the picture…');
    const t0 = performance.now();
    const imgs = {}, missing = {}, g = gates();
    for (const s of SLOTS) { if (g[s].in) imgs[s] = covered(s, false); else missing[s] = leftOutWhy(s, g[s]); }
    const madeAt = new Date(now()), { canvas, plan } = T.render(facts, imgs, { missing, madeAt: F.fmtAt(madeAt) });
    const blob = await T.toJpeg(canvas, 0.9), bytes = new Uint8Array(await blob.arrayBuffer());
    if (!T.exifFree(bytes)) { status('The picture came out carrying metadata it must not carry, so it was not kept and nothing can be shared.'); return; }
    const hashes = { record: await T.sha256Hex(bytes), first: my.pics.first.blob ? await T.sha256Hex(my.pics.first.blob) : '', second: my.pics.second.blob ? await T.sha256Hex(my.pics.second.blob) : '' };
    if (job !== my || seq !== makeSeq) return; // closed, or made again since (a tick or untick while this one was made)
    const r2 = D.store.get(my.id); if (!r2) return;
    r2.follow = r2.follow && typeof r2.follow === 'object' ? r2.follow : { v: F.VERSION };
    const ev2 = F.evaluate(r2, ctx()), cl2 = ev2 && ev2.closing; // what the record rests on, to tell later when it is out of date
    r2.follow.record = { madeAt: madeAt.toISOString(), closing: cl2 ? { src: cl2.src, at: cl2.at, key: String((r2.city || {}).key || ''), match: (ev2.match || {}).kind || '' } : null, look: my.k.at, withRef: my.withRef, covers: { first: my.rider.first, second: my.rider.second }, reads: my.reads, firstPhoto: !!my.pics.first.blob, textOnly: !imgs.first && !imgs.second, why: my.fail || '', left: { first: g.first.why, second: g.second.why }, hand: { first: F.handOf(g.first), second: F.handOf(g.second) }, grade: facts.grade, hashes, app: D.appVersion || '' };
    await D.store.save(r2);
    if (job !== my || seq !== makeSeq) return;
    my.times.make = Math.round(performance.now() - t0);
    if (my.url) URL.revokeObjectURL(my.url);
    const need = !!(imgs.first || imgs.second);
    my.url = URL.createObjectURL(blob); my.out = { blob, name: T.fileName(facts, madeAt), text: T.textLines(facts), needTick: need, checked };
    $('#fu-rec-out').innerHTML = `<div class="row">${btn('rec-share', my.id, 'Share or save the record', 'primary')}</div>${need ? `<p class="notice warn small" id="fu-rec-sharewhy">To share it, tick "${esc(F.TICK)}" above.</p>` : ''}<p class="small"><b>The record</b>: ${esc(my.out.name)}, ${Math.round(blob.size / 1024)} KB, ${canvas.width} x ${canvas.height} px. Nothing has left the phone.</p><img id="fu-rec-img" src="${my.url}" alt="The record as a picture"><pre id="fu-rec-text">${esc(my.out.text)}</pre>`;
    shareState();
    const sb = $('[data-fu="rec-share"]'); if (sb && sb.scrollIntoView) sb.scrollIntoView({ block: 'nearest' });
    status(`Made in ${(my.times.make / 1000).toFixed(1)} s.`);
    if (b) { b.disabled = false; b.textContent = 'Make it again'; b.classList.remove('primary'); } // Share is the next step now
    if (test()) test().record = { blob, name: my.out.name, text: my.out.text, facts, plan: { width: plan.width, height: plan.height, photos: plan.photos }, size: blob.size, times: { ...my.times }, hashes, textOnly: !imgs.first && !imgs.second, exifFree: true, needTick: need, checked };
  }
  async function shareRecord() {
    if (!job || !job.out || job.out.stale || (job.out.needTick && !job.out.checked)) return; // the button is off until the rider ticks
    const how = await T.shareOrSave(job.out.blob, job.out.name, job.out.text, { navigator: test() ? {} : navigator, File, download: D.download });
    D.toast(how === 'shared' ? 'Shared' : how === 'downloaded' ? `Saved as ${job.out.name}` : 'Not shared');
  }

  // true while a look-up or a context question is on its way (tests wait for the panel to settle)
  const busy = () => checking || ctxBusy;
  const api = { init, panelHTML, chipHTML, summaryHTML, afterLog, autoCheck, offer, clockCheck, loadContext, checkOne, busy, STATUS_311 };
  root.TTFollowUI = api;
})(typeof self !== 'undefined' ? self : this);
