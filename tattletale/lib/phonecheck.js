/* TattleTale NYC: "Check this phone" (About > Check this phone, or the address #check). The app has been measured on a
   laptop only; what decides whether it works is what a real phone gives it. This screen turns the first opening on a
   phone into figures the owner can pass on: how long a live plate read takes against the 1.8 s a tap waits, what the
   camera gives, how long covering a record's photo takes, how much the browser lets the app keep, whether Messages
   opens with a filled-in text, and what the browser says about itself.
   Every check runs only when its button is pressed and uses only the invented test plate shipped with the app
   (check/test-plate.png, TST4567, drawn, never photographed) or a picture drawn on the phone. Nothing is sent: the
   results stay on the screen until the rider copies them, and the copy holds figures only (no place, no photo, no
   plate but the test plate, nothing from a report).
   A classic script: window.TTPhoneCheck in the browser, module.exports under Node (the pure parts, tools/tests). */
(function (root) {
  'use strict';

  const TEST_PLATE = 'TST4567';
  const TEST_IMAGE = 'check/test-plate.png';
  const TAP_WAIT_MS = 1800; // app.js TAP_WAIT_MS: how long a tap waits for a sure read of a frame taken after the photo
  const READS = 10;
  const TEST_SMS = 'TattleTale test, do not send';
  const PHOTO_SIDE = 1920; // app.js PHOTO_SIDE: a kept photo is at most this on its long side; a record covers that
  const LAPTOP_COVER = '11 to 14 s'; // two photos on the laptop (HANDOFF.md)
  const COVER_LOAD_MAX = 60000, COVER_READ_MAX = 45000; // lib/followup-ui.js: the detectors' load limit, a read's limit
  const REPORT_MB = 1; // a report and its full-size photo, roughly, for "room for about N reports"
  const MODEL_FILES = ['vendor/ort-wasm-simd-threaded.wasm', 'models/plate-det.onnx', 'models/plate-rec.onnx', 'models/det.onnx', 'models/rec.onnx'];
  const MODEL_CACHE = 'tt-models-1';
  const READ_LIVE_MS = 10000; // app.js READ_TIMEOUT_MS.live: a live read not back by then restarts the reader

  // ---------- the pure parts ----------
  const finite = x => typeof x === 'number' && Number.isFinite(x);
  // median, fastest and slowest of a list of times in ms (the median of an even count is the mean of the middle two)
  function stats(list) {
    const v = (list || []).filter(finite).slice().sort((a, b) => a - b), n = v.length;
    if (!n) return { n: 0, median: null, fastest: null, slowest: null, p90: null };
    const median = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
    return { n, median: Math.round(median), fastest: Math.round(v[0]), slowest: Math.round(v[n - 1]), p90: Math.round(v[Math.ceil(0.9 * n) - 1]) }; // p90 of 10: the second slowest
  }
  // The part of a camera frame the viewfinder shows (app.js visibleRegion, unzoomed): a 3:4 upright box filled.
  function regionSize(vw, vh, aspect = 3 / 4) {
    if (!(vw > 0 && vh > 0)) return null;
    return vw / vh > aspect ? { w: Math.round(vh * aspect), h: vh } : { w: vw, h: Math.round(vw / aspect) };
  }
  // the size a kept photo has (app.js keepPhoto: the frame, at most PHOTO_SIDE on its long side), the size a record covers
  function photoSize(vw, vh) {
    if (!(vw > 0 && vh > 0)) return null;
    const k = Math.min(1, PHOTO_SIDE / Math.max(vw, vh));
    return { w: Math.round(vw * k), h: Math.round(vh * k) };
  }
  const sec = ms => (finite(ms) ? (ms < 10000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000))) : '?');
  const mb = b => (finite(b) ? (b / 1e6 < 10 ? (b / 1e6).toFixed(1) : String(Math.round(b / 1e6))) : '?');

  // The reader. A tap waits up to TAP_WAIT_MS for a sure read of a frame captured after the photo; a read already under
  // way at the tap does not count. So at worst a tap waits for the rest of that read and one whole read more: about two
  // reads. Judged on a high read (the 90th percentile: of 10, the second slowest), not the median: a phone whose reads
  // are mostly quick but often slow stops often. Two high reads inside the wait: one tap usually works. The median
  // inside it: often stops. The median longer than the wait: usually stops. A read that did not come back within the
  // live limit (READ_LIVE_MS) counts as over the wait. And the test frame is the best case (one large plate on plain
  // grey, the camera off): on a street reads are slower by an amount not measured, so the verdict says so.
  // r: { loaded, full, failed, stopped, reads: [{ ms, sure, correct, failed }], tapWaitMs }
  const BEST_CASE = 'This is the best case: one large drawn plate, the camera off. On a street (a smaller plate, a bigger frame, the camera running) reads are slower by an amount not measured.';
  const keepWaiting = (o, ms) => !o.failed && !o.stopped && !o.done && ms < 240000; // the wait for the reader's download
  function readerVerdict(r) {
    const wait = (r && r.tapWaitMs) || TAP_WAIT_MS, reads = (r && r.reads) || [];
    if (r && r.stopped) return { level: 'bad', text: 'The plate reader stopped on this phone (it failed twice): no tap can open a text until the app is reloaded.' };
    if (!r || r.failed) return { level: 'bad', text: 'The plate reader could not start on this phone: plates would have to be typed.' };
    if (!r.loaded) return { level: 'bad', text: 'The plate reader had not loaded when the check gave up waiting. Run it again once the download is in.' };
    const s = stats(reads.map(x => x.ms)), good = reads.filter(x => x.sure && x.correct).length, right = reads.filter(x => x.correct).length, lost = reads.filter(x => x.failed).length;
    if (!s.n) return { level: 'bad', text: 'No read finished.' };
    if (right * 2 < s.n) return { level: 'bad', text: `The invented test plate was misread in ${s.n - right} of ${s.n} reads (the laptop reads it right every time): this phone's reader does not answer as the laptop's does, so its speed says nothing about one tap.` };
    const out = [];
    let level;
    if (s.median > wait) { level = 'bad'; out.push(`One tap will usually stop on the check screen: a read takes ${s.median} ms, longer than the ${wait} ms a tap waits for the plate to be read again after the photo.`); }
    else if (2 * s.p90 > wait || s.slowest > wait || lost) { level = 'warn'; out.push(`One tap will often stop on the check screen: a read takes ${s.median} ms, and 1 in 10 takes ${s.p90} ms or more; a tap waits ${wait} ms for a read of a frame taken after the photo, which at worst means the rest of one read and a whole read more.`); }
    else { level = 'ok'; out.push(`One tap will usually work on the test plate: even a slow read (${s.p90} ms, 1 in 10) twice over lands inside the ${wait} ms a tap waits.`); }
    if (lost) out.push(`${lost} of ${s.n} reads did not come back within ${READ_LIVE_MS / 1000} s; the live camera's reader restarts after such a read.`);
    if (right < s.n) { // a misread of a clean drawn plate: the reader itself answers differently here
      out.push(`The invented test plate was misread in ${s.n - right} of ${s.n} reads (the laptop reads it right every time): this phone's reader does not answer as the laptop's does.`);
      if (level === 'ok') level = 'warn';
    } else if (good < s.n) { // right but not sure: the two readers disagreed on this one drawn picture
      out.push(`The test plate was read right every time but sure in only ${good} of ${s.n} (the laptop: 10 of 10). Being sure is fragile on this drawn plate, so this alone does not show what real plates do; it does show this phone's reader answering differently from the laptop's.`);
      if (level === 'ok') level = 'warn';
    }
    if (!r.full) { out.push('The second reader is not in yet: until it is, every plate stops on the check screen.'); if (level === 'ok') level = 'warn'; }
    out.push(BEST_CASE);
    return { level, text: out.join(' ') };
  }
  // c: { error, width, height, fps, rear }
  function cameraVerdict(c) {
    if (!c) return { level: 'bad', text: 'Not run.' };
    if (c.unfinished || (!c.error && !(c.width > 0))) return { level: 'warn', text: 'Not finished: the screen was left before the camera check ended. The camera was turned off; run it again.' };
    if (c.error === 'NotAllowedError' || c.error === 'SecurityError') return { level: 'bad', text: 'The camera was not allowed: the app can only read photos. Allow the camera for this site in the browser\'s site settings.' };
    if (c.error) return { level: 'bad', text: 'No camera could be opened: the app can only read photos on this phone.' };
    const long = Math.max(c.width || 0, c.height || 0), out = []; let level;
    if (long >= 3000) { level = 'ok'; out.push('4K, what the app asks for first: a plate 5 m away is about 130 px wide.'); }
    else if (long >= 1900) { level = 'warn'; out.push('1080p, not the 4K the app asks for first: a plate is half as wide, so step closer or zoom for far plates.'); }
    else { level = 'bad'; out.push('Low resolution: only close plates will read.'); }
    if (!c.rear) { out.push('The browser did not choose a rear camera.'); if (level === 'ok') level = 'warn'; }
    return { level, text: out.join(' ') };
  }
  // c: { error, loadMs, readMs, detectMs, coverMs }; a record covers two photos and loads the detectors once
  const coverTwo = c => (c && [c.loadMs, c.readMs, c.detectMs, c.coverMs].every(finite) ? c.loadMs + 2 * (c.readMs + c.detectMs + c.coverMs) : null);
  function coverVerdict(c) {
    if (!c) return { level: 'bad', text: 'Not run.' };
    if (c.error) return { level: 'bad', text: 'Covering failed on this phone: a record would leave its photos out.' };
    if (c.loadMs > COVER_LOAD_MAX) return { level: 'bad', text: `The detectors took ${sec(c.loadMs)} s to load: a record gives up after a minute and leaves its photos out.` };
    if (c.readMs > COVER_READ_MAX) return { level: 'bad', text: `Reading the plate in the photo again took ${sec(c.readMs)} s: a record stops waiting at 45 s.` };
    const two = coverTwo(c);
    if (two <= 30000) return { level: 'ok', text: `A record's two photos would be covered in about ${sec(two)} s (the laptop: ${LAPTOP_COVER}).` };
    if (two <= 120000) return { level: 'warn', text: `A record's two photos would take about ${sec(two)} s: slow, but inside the "minute or two" the record screen tells the rider.` };
    return { level: 'bad', text: `A record's two photos would take about ${sec(two)} s: longer than the "minute or two" the record screen tells the rider.` };
  }
  // s: { quota, usage, persisted, reports, photos }
  function storageVerdict(s) {
    if (!s) return { level: 'bad', text: 'Not run.' };
    if (!finite(s.quota)) return { level: 'warn', text: 'The browser did not say how much it lets the app keep.' };
    const free = s.quota - (s.usage || 0), room = Math.floor(free / (REPORT_MB * 1e6));
    if (free < 100e6) return { level: 'bad', text: `Under 100 MB left for the app (${mb(free)} MB): new photos may be refused.` };
    if (!s.persisted) return { level: 'warn', text: `Room for about ${room.toLocaleString('en-US')} reports with their photos, but the browser has not agreed to keep them: it may clear them if the phone runs low on space.` };
    return { level: 'ok', text: `Room for about ${room.toLocaleString('en-US')} reports with their photos, and the browser has agreed not to clear them on its own.` };
  }
  // m: { tried, hid (the page went to the background within a few seconds of the tap), filled: 'yes' | 'no' | null }
  function messagesVerdict(m) {
    if (!m || !m.tried) return { level: 'warn', text: 'Not tried.' };
    if (m.filled === 'yes') return { level: 'ok', text: 'You saw the messages app open with the test text filled in and no number. Not tested: a text to 311\'s number itself, or whether it is delivered.' };
    if (m.filled === 'no') return { level: 'bad', text: 'Messages did not open with the text filled in: the rider would have to copy the text across.' };
    if (!m.hid) return { level: 'bad', text: 'Nothing seemed to open: the page stayed in front.' };
    return { level: 'warn', text: 'Something opened. Say below whether the test text was filled in.' };
  }
  function browserVerdict(b) {
    if (!b) return { level: 'warn', text: 'Not run.' };
    const out = [b.standalone ? 'Runs installed, from the home screen.' : 'Runs in a browser tab, not installed.', b.online ? 'Online.' : 'Offline.'];
    out.push(b.isolated ? `The reader may use up to ${Math.min(4, b.cores || 1)} cores.` : 'The reader uses one core (the page is not cross-origin isolated).');
    return { level: 'ok', text: out.join(' ') };
  }

  // The plain-text summary the rider copies. Built from numbers, yes/no and the app's own fixed words only: no place,
  // no photo, no plate but the test plate, no report, no error text. The user agent is the browser's own.
  const yn = x => (x == null ? '?' : x ? 'yes' : 'no');
  const n0 = x => (finite(x) ? String(Math.round(x)) : '?');
  const ERRORS = ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError', 'AbortError', 'NotSupportedError', 'NotSupported'];
  const errName = e => (ERRORS.includes(e) ? e : 'an error');
  // The user agent, cut to the browser's family and major version and the system's: never the device model, its
  // build, locale or carrier (Samsung Internet, Android WebView and in-app browsers put those in it).
  function uaShort(ua) {
    ua = String(ua || '');
    const os = (m => m && `Android ${m[1]}`)(ua.match(/Android (\d+)/)) || (m => m && `iOS ${m[1]}`)(ua.match(/(?:iPhone|CPU) OS (\d+)/))
      || (/Windows NT/.test(ua) && 'Windows') || (/Mac OS X/.test(ua) && 'macOS') || (/CrOS/.test(ua) && 'ChromeOS') || (/Linux/.test(ua) && 'Linux') || 'an unknown system';
    const fam = [['SamsungBrowser', 'Samsung Internet'], ['EdgA', 'Edge'], ['EdgiOS', 'Edge'], ['Edg', 'Edge'], ['CriOS', 'Chrome'], ['FxiOS', 'Firefox'], ['Firefox', 'Firefox'], ['Chrome', 'Chrome']];
    let browser = 'an unknown browser';
    for (const [k, name] of fam) { const m = ua.match(new RegExp('\\b' + k + '/(\\d+)')); if (m) { browser = `${name} ${m[1]}`; break; } }
    if (browser === 'an unknown browser') { const m = ua.match(/Version\/(\d+)[^]*Safari/); if (m) browser = `Safari ${m[1]}`; }
    const inApp = /FBAN|FBAV|Instagram|; wv\)/.test(ua);
    return `${browser} on ${os}${inApp ? ', inside another app' : ''}`;
  }
  function summaryText(res, o = {}) {
    res = res || {};
    const lines = [`TattleTale phone check${o.version ? ', ' + String(o.version).replace(/[^\w.-]/g, '') : ''}${o.date ? ', ' + String(o.date).replace(/[^\d-]/g, '').slice(0, 10) : ''}. Figures only; nothing was sent.`];
    const r = res.reader;
    if (r) {
      const s = stats((r.reads || []).map(x => x.ms)), good = (r.reads || []).filter(x => x.sure && x.correct).length;
      lines.push(`Reader: ${r.stopped ? 'stopped' : r.failed ? 'could not start' : r.loaded ? 'loaded' : 'not loaded'}; second reader in: ${yn(r.full)}; files kept on the phone ${n0(r.keptFiles)} of ${MODEL_FILES.length} (${mb(r.keptBytes)} MB)${finite(r.waitedMs) && r.waitedMs > 0 ? `; waited ${sec(r.waitedMs)} s for it to load` : ''}; first read ${n0(r.firstMs)} ms; ${s.n} reads of the test plate ${TEST_PLATE} (frame ${n0(r.frameW)}x${n0(r.frameH)}): median ${n0(s.median)} ms, 1 in 10 over ${n0(s.p90)} ms, slowest ${n0(s.slowest)} ms, not back within 10 s ${(r.reads || []).filter(x => x.failed).length}, sure and right ${good} of ${s.n}; a tap waits ${n0(r.tapWaitMs || TAP_WAIT_MS)} ms. ${readerVerdict(r).text}`);
    } else lines.push('Reader: not run.');
    const c = res.camera;
    if (c && (c.unfinished || (!c.error && !(c.width > 0)))) lines.push(`Camera: not finished. ${cameraVerdict(c).text}`);
    else if (c) lines.push(c.error ? `Camera: ${errName(c.error)}. ${cameraVerdict(c).text}` : `Camera: allowed${c.asked ? ' (asked now)' : ''}; ${n0(c.width)}x${n0(c.height)}, ${n0(c.fps)} fps reported, ${n0(c.measuredFps)} frames counted in a second; the reader would be given ${n0(c.regionW)}x${n0(c.regionH)} of each; rear camera: ${yn(c.rear)}; ${n0(c.lenses)} rear lenses listed; opened in ${n0(c.openMs)} ms, first frame ${n0(c.firstFrameMs)} ms after that. ${cameraVerdict(c).text}`);
    else lines.push('Camera: not run.');
    const v = res.cover;
    if (v) lines.push(v.error ? `Covering: failed. ${coverVerdict(v).text}` : `Covering one drawn test picture of ${n0(v.w)}x${n0(v.h)} (speed only, not accuracy): detectors loaded in ${sec(v.loadMs)} s; plate read again ${sec(v.readMs)} s, plates and faces found ${sec(v.detectMs)} s, covers drawn ${sec(v.coverMs)} s; two photos about ${sec(coverTwo(v))} s. ${coverVerdict(v).text}`);
    else lines.push('Covering: not run.');
    const st = res.storage;
    if (st) lines.push(`Storage: ${mb(st.usage)} MB used of ${mb(st.quota)} MB allowed; kept for good: ${yn(st.persisted)}. ${storageVerdict(st).text}`); // the rider's own counts stay on the screen, out of the copy
    else lines.push('Storage: not run.');
    const m = res.messages;
    lines.push(m && m.tried ? `Messages: test link (no number) opened something: ${yn(m.hid)}; text filled in: ${m.filled || 'not answered'}. ${messagesVerdict(m).text}` : 'Messages: not tried.');
    const b = res.browser;
    if (b) lines.push(`Browser: memory ${b.memory == null ? 'not said' : n0(b.memory) + ' GB'}; ${n0(b.cores)} cores; installed: ${yn(b.standalone)}; online: ${yn(b.online)}; cross-origin isolated: ${yn(b.isolated)}; screen ${n0(b.screenW)}x${n0(b.screenH)} at ${finite(b.dpr) ? b.dpr.toFixed(2) : '?'}x. Browser: ${uaShort(b.ua)}.`);
    else lines.push('Browser: not run.');
    return lines.join('\n');
  }
  // the test text's link: no number, so the composer opens addressed to nobody (iOS wants & where Android wants ?)
  const testSmsHref = ios => `sms:${ios ? '&' : '?'}body=${encodeURIComponent(TEST_SMS)}`;

  // ---------- the screen (browser only) ----------
  // deps: { ocr, store, misses, sureOf(res), openStream(), isIOS(), copyText(text), esc, toast, appVersion, tapWaitMs }
  function create(deps) {
    const D = deps || {}, esc = D.esc || (s => String(s)), $ = s => document.querySelector(s);
    const res = {}; let el = null, stream = null, busy = '', visit = 0; // visit: bumped when the rider leaves the screen
    const testing = () => root.__curbTest;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const now = () => performance.now();
    const say = (id, t) => { const p = $('#pc-' + id + '-out'); if (p) p.textContent = t; };
    const bar = (id, pct) => { const b = $('#pc-' + id + '-bar'); if (!b) return; b.hidden = pct == null; if (pct != null) b.firstElementChild.style.width = Math.max(2, Math.min(100, pct)) + '%'; };

    const CHECKS = [
      ['reader', 'The plate reader', 'Time the plate reader', `Reads an invented test plate (${TEST_PLATE}, drawn, shipped with the app) ${READS} times the way the live camera does, in the same 540x720 frame on every phone, and compares the time with the ${D.tapWaitMs || TAP_WAIT_MS} ms a tap waits. If the reader is still downloading (about 28 MB, once), this waits for it.`],
      ['camera', 'The camera', 'Check the camera', 'Opens the rear camera the way the app does (4K first), for about two seconds, and notes what the browser gives. Asks for permission only if it was not given before. Nothing is recorded or kept.'],
      ['cover', 'Covering a record\'s photo', 'Time covering', 'Covers plates and faces in one picture drawn on this phone, the size a kept photo has, through the same detectors a record uses. It measures speed, not how well faces are found.'],
      ['storage', 'Storage', 'Check storage', 'How much this browser lets the app keep, whether it has agreed not to clear it, and how many reports and photos are saved (counts only).'],
      ['messages', 'Messages', 'Open Messages with a test text to nobody', `Opens your messages app with the text "${TEST_SMS}" and no number, the way the app opens a text to 311. Do not send it: go back to TattleTale and say what you saw.`],
      ['browser', 'The browser', 'Check the browser', 'What the browser says about itself: its name and version, memory, cores, whether the app is installed, online or offline.'],
    ];
    function html() {
      return `<div class="card"><h2>Check this phone</h2>
        <p class="small">What only a real phone can show: how fast it reads a plate, what its camera gives, how long covering a record takes, how much it can keep, whether Messages opens with the text filled in. Each check runs when you press its button. <b>Nothing is sent anywhere</b>: the results stay on this screen until you copy them, and the copy holds figures only, with no place, no photo and no plate but the invented test plate.</p>
        <div class="row"><a class="btn small" href="#about">Back to About</a></div></div>
        ${CHECKS.map(([id, h, b, tip]) => `<div class="card" id="pc-${id}"><h3>${esc(h)}</h3><p class="small">${esc(tip)}</p>
          <div class="row"><button class="btn${id === 'reader' ? ' primary' : ''}" type="button" id="pc-run-${id}">${esc(b)}</button></div>
          ${id === 'camera' ? '<video id="pc-cam" playsinline muted hidden style="width:120px;border-radius:6px;background:#000"></video>' : ''}
          ${id === 'messages' ? '<div class="row" id="pc-sms-ask" hidden><button class="btn small" type="button" id="pc-sms-yes">It opened with the test text</button><button class="btn small" type="button" id="pc-sms-no">It opened empty, or nothing opened</button></div>' : ''}
          <div class="progress" id="pc-${id}-bar" hidden><span></span></div><p class="small" id="pc-${id}-out" role="status"></p></div>`).join('')}
        <div class="card" id="pc-results"><h2>Results</h2><ul class="checks" id="pc-list"></ul>
          <div class="row"><button class="btn primary" type="button" id="pc-copy">Copy results</button></div>
          <p class="small">Copy puts the figures on this phone's clipboard, to paste where you choose. Nothing is sent by this screen.</p></div>`;
    }
    const VERDICT = { reader: readerVerdict, camera: cameraVerdict, cover: coverVerdict, storage: storageVerdict, messages: messagesVerdict, browser: browserVerdict };
    function renderList() {
      const list = $('#pc-list'); if (!list) return;
      list.innerHTML = CHECKS.map(([id, h]) => {
        const v = id === 'messages' ? messagesVerdict(res.messages) : res[id] ? VERDICT[id](res[id]) : { level: 'warn', text: 'Not run yet.' };
        return `<li class="${v.level}" data-check="${id}"><span class="i">${v.level === 'ok' ? '✓' : v.level === 'warn' ? '!' : '✕'}</span><span><b>${esc(h)}.</b> ${esc(v.text)}</span></li>`;
      }).join('');
      if (testing()) testing().phoneCheck = { results: JSON.parse(JSON.stringify(res)), summary: summary() };
    }
    const summary = () => summaryText(res, { version: D.appVersion, date: new Date().toISOString().slice(0, 10) });
    async function run(id, fn) {
      if (busy) { say(id, `Wait for the ${busy} check to finish.`); return; }
      const btn = $('#pc-run-' + id); busy = id; if (btn) btn.disabled = true;
      try { await fn(); } catch (e) { say(id, `The check stopped: ${e && e.message || e}`); } finally { busy = ''; if (btn) btn.disabled = false; bar(id, null); renderList(); }
    }

    // (a) the reader: as the live camera reads (app.js scanLoop: refine, live), on the test plate in a frame the size the
    // viewfinder gives; the wall time from grabbing the frame to the answer, as a tap experiences it
    let plateImg = null;
    // The reader is timed on one fixed frame, the same on every phone: 540x720 (a 3:4 view) with the test picture drawn
    // 700 px wide in the middle (the plate 280 px). Seen in headless Chromium 2026-12-22: read right at every size tried,
    // but "sure" only at some (drawn 700 and 760 px wide: sure, score 5.2; 790 and 800: right, not sure, 4.9; enlarged
    // into a camera-sized frame: right, not sure). So a phone that is right but not sure here may only be resampling
    // the picture differently: the verdict says so and does not call it a real plate's result.
    const FRAME = { w: 540, h: 720, panel: 700 };
    async function testImage() { if (!plateImg) plateImg = await createImageBitmap(await (await fetch(TEST_IMAGE)).blob()); return plateImg; }
    function scene(w, h, panel) { // the test plate's panel on a plain grey background, drawn at the given size
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.fillStyle = '#6d7379'; g.fillRect(0, 0, w, h);
      const pw = Math.round(w * panel), ph = Math.round(pw * plateImg.height / plateImg.width);
      g.drawImage(plateImg, Math.round((w - pw) / 2), Math.round((h - ph) / 2), pw, ph);
      return c;
    }
    async function keptModels() {
      let files = 0, bytes = 0;
      try {
        const c = await caches.open(MODEL_CACHE);
        for (const f of MODEL_FILES) { const r = await c.match(new URL(f, location.href).href); if (!r) continue; files++; bytes += Number(r.headers.get('content-length')) || (await r.blob()).size; }
      } catch {}
      return { files, bytes };
    }
    async function checkReader() {
      const o = D.ocr, r = { tapWaitMs: D.tapWaitMs || TAP_WAIT_MS, reads: [] }; res.reader = r;
      o.init(); const t0 = now(); let waited = false;
      // the reader downloads once when the app opens (about 28 MB); the check waits for both parts, at most 4 minutes
      while (keepWaiting(o, now() - t0)) {
        waited = true; const pct = o.total ? Math.round(100 * o.loaded / o.total) : 0;
        say('reader', `Waiting for the plate reader to load: part ${o.part || 1} of 2, ${pct}%.`); bar('reader', ((o.part === 2 ? 50 : 0) + pct / 2));
        await sleep(250);
      }
      r.waitedMs = waited ? Math.round(now() - t0) : 0; r.failed = !!o.failed; r.stopped = !!o.stopped; r.loaded = !!o.ready; r.full = !!o.full;
      const kept = await keptModels(); r.keptFiles = kept.files; r.keptBytes = kept.bytes;
      if (o.stopped || !o.ready) { say('reader', o.stopped ? 'The plate reader stopped (it failed twice). Reload the app.' : o.failed ? 'The plate reader could not start.' : 'The plate reader had not loaded after 4 minutes.'); return; }
      await testImage();
      const frame = scene(FRAME.w, FRAME.h, FRAME.panel / FRAME.w); r.frameW = FRAME.w; r.frameH = FRAME.h;
      // The live camera's read (refine), without the live flag: with it a read slower than 10 s would restart the app's
      // reader, and a second would stop it. For a plate the plate models find, the worker does the same work either way.
      // A read not back within READ_LIVE_MS is kept as a failed read at its time (counted over the wait), never dropped.
      const one = async () => {
        const a = now(), bmp = await createImageBitmap(frame);
        const x = await Promise.race([o.read(bmp, { refine: true }).catch(e => ({ error: e })), sleep(READ_LIVE_MS).then(() => ({ late: true }))]);
        if (x.late || x.error) return { ms: Math.round(now() - a), sure: false, correct: false, failed: true };
        return { ms: Math.round(now() - a), sure: !!(D.sureOf ? D.sureOf(x) : x.sure), correct: x.plate === TEST_PLATE, score: finite(x.score) ? +x.score.toFixed(2) : null };
      };
      say('reader', 'First read…'); bar('reader', 5);
      const first = await one(); r.firstMs = first.ms;
      for (let i = 0; i < READS && !o.stopped; i++) {
        say('reader', `Read ${i + 1} of ${READS}…`); bar('reader', 10 + 90 * i / READS);
        const x = await one(); r.reads.push(x); if (x.failed && (o.stopped || !o.running || !o.running())) break; // a reader that is gone answers nothing more
      }
      r.stopped = !!o.stopped;
      const s = stats(r.reads.map(x => x.ms));
      say('reader', `First read ${first.ms} ms. ${READS} reads: median ${s.median} ms, slowest ${s.slowest} ms; sure and right ${r.reads.filter(x => x.sure && x.correct).length} of ${READS}.`);
    }

    // (b) the camera, opened as the app opens it, then closed
    function stopStream() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }
    async function checkCamera() {
      const c = {}; res.camera = c;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { c.error = 'NotSupported'; say('camera', 'This browser offers no camera to web pages.'); return; }
      try { const p = await navigator.permissions.query({ name: 'camera' }); c.asked = p.state !== 'granted'; } catch { c.asked = null; }
      say('camera', 'Opening the camera…');
      const t0 = now(), my = visit, gone = () => my !== visit; // the rider left #check: stop at once, judge nothing
      let s;
      try { s = await (D.openStream ? D.openStream() : navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })); }
      catch (e) { if (gone()) { c.unfinished = true; return; } c.error = (e && e.name) || 'NotSupported'; say('camera', c.error === 'NotAllowedError' ? 'The camera was not allowed.' : `No camera could be opened (${c.error}).`); return; }
      // the stream arrived after the rider left (the permission prompt was still up): every track off, nothing judged
      if (gone()) { s.getTracks().forEach(t => t.stop()); c.unfinished = true; return; }
      stream = s;
      const t1 = now(); c.openMs = Math.round(t1 - t0);
      try {
        const v = $('#pc-cam'); v.muted = true; v.playsInline = true; v.srcObject = s; v.hidden = false; // on the page: a video off it may never be drawn, so its frames would not be counted
        const first = new Promise(ok => { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => ok()); else v.addEventListener('loadeddata', () => ok(), { once: true }); });
        v.play().catch(() => {});
        await Promise.race([first, sleep(8000)]);
        if (gone()) { c.unfinished = true; return; } // the finally below turns every track off
        c.firstFrameMs = Math.round(now() - t1);
        const track = s.getVideoTracks()[0], st = track && track.getSettings ? track.getSettings() : {};
        c.width = st.width || v.videoWidth; c.height = st.height || v.videoHeight; c.fps = st.frameRate || null;
        const reg = regionSize(c.width, c.height); if (reg) { c.regionW = reg.w; c.regionH = reg.h; } // what the reader is given of each frame (app.js visibleRegion)
        c.rear = st.facingMode ? st.facingMode === 'environment' : /back|rear|environment/i.test((track && track.label) || '');
        if (v.requestVideoFrameCallback) { // frames that actually arrive in one second
          let n = 0; const end = now() + 1000;
          await new Promise(ok => { const f = () => { n++; if (now() < end) v.requestVideoFrameCallback(f); else ok(); }; v.requestVideoFrameCallback(f); setTimeout(ok, 1500); });
          c.measuredFps = n;
        }
        try { c.lenses = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && /back|rear|environment/i.test(d.label)).length; } catch {}
        if (gone()) { c.unfinished = true; return; }
      } finally { s.getTracks().forEach(t => t.stop()); if (stream === s) stream = null; const v = $('#pc-cam'); if (v && v.srcObject === s) { v.srcObject = null; v.hidden = true; } }
      say('camera', `${c.width}x${c.height}, ${c.fps ? Math.round(c.fps) : '?'} fps reported${c.measuredFps != null ? `, ${c.measuredFps} frames counted in a second` : ''}, rear camera: ${c.rear ? 'yes' : 'no'}, opened in ${c.openMs} ms, first frame ${c.firstFrameMs} ms after that. The camera is off again.`);
    }

    // (c) covering: one picture the size of a kept photo, drawn here, through redact-worker.js as a record does it
    function detectors() {
      return new Promise((ok, no) => {
        let w; try { w = new Worker('redact-worker.js'); } catch (e) { no(e); return; }
        const pend = new Map(); let seq = 0; const t0 = now();
        const timer = setTimeout(() => { w.terminate(); no(new Error('the detectors took over 90 s to load')); }, 90000);
        const api = { end: () => w.terminate(), detect: bmp => new Promise((res2, rej) => { const id = ++seq; pend.set(id, { res2, rej }); w.postMessage({ type: 'detect', id, bitmap: bmp }, [bmp]); }) };
        w.onmessage = e => {
          const m = e.data;
          if (m.type === 'ready') { clearTimeout(timer); api.loadMs = Math.round(now() - t0); ok(api); }
          else if (m.type === 'error' && m.id == null) { clearTimeout(timer); w.terminate(); no(new Error(m.message || 'the detectors failed')); }
          else { const p = pend.get(m.id); if (p) { pend.delete(m.id); m.type === 'error' ? p.rej(new Error(m.message)) : p.res2(m); } }
        };
        w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); clearTimeout(timer); w.terminate(); no(new Error((e && e.message) || 'the detector worker stopped')); };
        w.postMessage({ type: 'init' });
      });
    }
    async function checkCover() {
      const v = {}; res.cover = v;
      const cam = res.camera && !res.camera.error ? res.camera : null, size = (cam && photoSize(cam.width, cam.height)) || { w: 1080, h: 1920 };
      v.w = size.w; v.h = size.h;
      await testImage();
      const pic = scene(size.w, size.h, 0.5), g = pic.getContext('2d');
      for (let i = 0; i < 12; i++) { g.fillStyle = `hsl(${i * 30},25%,${30 + (i % 4) * 10}%)`; g.fillRect((i * 97) % size.w, (i * 211) % Math.round(size.h / 3), size.w / 6, size.h / 12); } // some shapes, so the detectors have a scene to search
      let det = null;
      try {
        say('cover', 'Loading the plate and face detectors…'); bar('cover', 10);
        det = await detectors(); v.loadMs = det.loadMs;
        say('cover', 'Reading the plate again, as a record does…'); bar('cover', 35);
        let t = now(); await D.ocr.read(await createImageBitmap(pic), { maxSide: 1600, zoom: true }); v.readMs = Math.round(now() - t);
        say('cover', 'Finding plates and faces…'); bar('cover', 60);
        t = now(); const found = await det.detect(await createImageBitmap(pic)); v.detectMs = Math.round(now() - t);
        v.plates = (found.plates || []).length; v.faces = (found.faces || []).length;
        t = now();
        const covers = root.TTRedact ? root.TTRedact.planCovers(found, size.w, size.h) : [];
        const out = document.createElement('canvas'); out.width = size.w; out.height = size.h; const o2 = out.getContext('2d'); o2.drawImage(pic, 0, 0); o2.fillStyle = '#111';
        for (const b of covers) o2.fillRect(Math.floor(b.x1), Math.floor(b.y1), Math.ceil(b.x2 - b.x1) + 1, Math.ceil(b.y2 - b.y1) + 1);
        await new Promise(ok => out.toBlob(ok, 'image/jpeg', 0.9)); // a record encodes its picture too
        v.coverMs = Math.round(now() - t); v.covers = covers.length;
      } catch (e) { v.error = true; say('cover', `Covering failed: ${e && e.message || e}`); return; }
      finally { if (det) det.end(); }
      say('cover', `${v.w}x${v.h}: detectors loaded in ${sec(v.loadMs)} s; plate read again ${sec(v.readMs)} s; plates and faces found ${sec(v.detectMs)} s; covers drawn ${sec(v.coverMs)} s. Two photos: about ${sec(coverTwo(v))} s.`);
    }

    // (d) storage: the browser's figures and counts of what is saved
    async function checkStorage() {
      const e = await D.store.estimate(), s = { usage: e.usage, quota: e.quota, persisted: e.persisted, reports: e.reports };
      try { s.photos = (await D.store.photoKeys()).length; } catch { s.photos = null; }
      try { s.misses = D.misses ? await D.misses.count() : null; } catch { s.misses = null; }
      res.storage = s;
      say('storage', `${mb(s.usage)} MB used of ${mb(s.quota)} MB this browser allows; kept for good: ${yn(s.persisted)}; ${s.reports} reports, ${s.photos ?? '?'} photos.`);
    }

    // (e) Messages: a test text to nobody, opened only by the rider's press; the page notices if it went to the background
    function checkMessages() {
      const m = { tried: true, hid: false, filled: null }; res.messages = m;
      const ios = D.isIOS ? D.isIOS() : false, href = testSmsHref(ios);
      const onHide = () => { if (document.visibilityState === 'hidden') m.hid = true; };
      document.addEventListener('visibilitychange', onHide);
      setTimeout(() => { document.removeEventListener('visibilitychange', onHide); renderList(); }, 5000);
      $('#pc-sms-ask').hidden = false;
      say('messages', `Opening your messages app with the test text and no number (${href.slice(0, 10)}…, the form the app's texts to 311 use, without the number). Do not send it: come back here and say what you saw.`);
      if (testing()) { testing().checkSms = href; return; }
      const a = document.createElement('a'); a.href = href; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    }
    function answer(filled) { if (!res.messages) return; res.messages.filled = filled; say('messages', filled === 'yes' ? 'Noted: it opened with the test text. Do not send it.' : 'Noted: no filled-in text.'); renderList(); }

    // (f) the browser
    function checkBrowser() {
      const n = navigator, b = { ua: n.userAgent, memory: n.deviceMemory ?? null, cores: n.hardwareConcurrency ?? null, online: n.onLine, isolated: !!root.crossOriginIsolated, dpr: root.devicePixelRatio, screenW: screen.width, screenH: screen.height };
      try { b.standalone = matchMedia('(display-mode: standalone)').matches || n.standalone === true; } catch { b.standalone = null; }
      res.browser = b;
      say('browser', `${b.ua}. Memory ${b.memory == null ? 'not said' : b.memory + ' GB'}, ${b.cores ?? '?'} cores, installed: ${yn(b.standalone)}, ${b.online ? 'online' : 'offline'}.`);
    }

    function show(section) {
      el = section;
      if (!el.firstElementChild) {
        el.innerHTML = html();
        $('#pc-run-reader').onclick = () => run('reader', checkReader);
        $('#pc-run-camera').onclick = () => run('camera', checkCamera);
        $('#pc-run-cover').onclick = () => run('cover', checkCover);
        $('#pc-run-storage').onclick = () => run('storage', checkStorage);
        $('#pc-run-messages').onclick = () => { checkMessages(); renderList(); };
        $('#pc-sms-yes').onclick = () => answer('yes');
        $('#pc-sms-no').onclick = () => answer('no');
        $('#pc-run-browser').onclick = () => run('browser', async () => checkBrowser());
        $('#pc-copy').onclick = () => (D.copyText ? D.copyText(summary()) : navigator.clipboard.writeText(summary()));
      }
      renderList();
    }
    function leave() { visit++; stopStream(); const v = $('#pc-cam'); if (v) { v.srcObject = null; v.hidden = true; } }
    return { show, leave, results: res, summary };
  }

  const api = { TEST_PLATE, TEST_IMAGE, TEST_SMS, TAP_WAIT_MS, READ_LIVE_MS, BEST_CASE, READS, PHOTO_SIDE, MODEL_FILES, stats, uaShort, keepWaiting, regionSize, photoSize, readerVerdict, cameraVerdict, coverVerdict, coverTwo, storageVerdict, messagesVerdict, browserVerdict, summaryText, testSmsHref, create };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTPhoneCheck = api;
})(typeof self !== 'undefined' ? self : this);
