'use strict';
/* TattleTale NYC — photo to 311 complaint, entirely on the phone. */

// ---------- constants ----------
// violations, message text, the send gate, status and city matching live in lib/report.js (tested in tools/tests)
const { VIOLATIONS, VMAP, SODA, nyParts, toLocalInput, fromLocalInput, fmtShort, fmtDate, fmtTime, titleCase, metersBetween, minsBetween, where, smsBody, webDescription } = TTReport;
const PHONE_311 = '311692';
const LINK_311 = 'https://portal.311.nyc.gov/article/?kanumber=KA-01986';
const LINK_DEP = 'https://nycidling.azurewebsites.net/';
const LINK_OATH = 'https://a820-ecbticketfinder.nyc.gov/searchHome.action';
const STATES = ['NY', 'NJ', 'PA', 'CT', 'MA', 'FL', 'VA', 'MD', 'DE', 'RI', 'VT', 'NH', 'ME', 'NC', 'SC', 'GA', 'OH', 'MI', 'IL', 'TX', 'CA', 'IN', 'TN', 'AL', 'AZ', 'AR', 'CO', 'DC', 'HI', 'ID', 'IA', 'KS', 'KY', 'LA', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NM', 'ND', 'OK', 'OR', 'SD', 'UT', 'WA', 'WV', 'WI', 'WY', 'AK', 'QC', 'ON'];
const BOROUGHS = ['MANHATTAN', 'BROOKLYN', 'QUEENS', 'BRONX', 'STATEN ISLAND'];
// "What happened": labels that claim no more than the city's closing words (TTReport.bucket). A report saved with an
// older label shows it as today's label (TTReport.labelOf) and is written with today's only when the rider saves it.
const OUTCOMES = ['Waiting', 'Ticketed', TTReport.CORRECTED, TTReport.NO_CRIME, 'Police said no action needed', 'Other'];
const IDLE_OUTCOMES = ['Waiting', 'Rejected by DEP', 'Summons issued', 'Upheld at OATH', 'Dismissed', 'Reward paid'];

// ---------- helpers ----------
const $ = s => document.querySelector(s);
// "After 311" (lib/followup.js, lib/redact.js, lib/record.js, lib/followup-ui.js) is an extra. If any one of its files
// fails to load (a server error half-way through a new release), reporting, My reports and the saved copy must still
// open: these stand-ins then do nothing, and My reports says that part did not load. All four or none: followup-ui.js
// loads without the others and only throws later, when a screen is drawn.
const FU = (window.TTFollowUI && window.TTFollow && window.TTRedact && window.TTRecord) ? window.TTFollowUI : { missing: true, STATUS_311: 'https://portal.311.nyc.gov/check-status/', init() {}, offer() {}, afterLog() {}, summaryHTML: () => '', chipHTML: () => '', panelHTML: () => '' };
const FU_AFTER_SEND = (window.TTFollow && window.TTFollow.AFTER_SEND) || '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2800); }
const fmtWhen = s => { const d = fromLocalInput(s); return d ? d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; };
const fmtDur = sec => { if (sec == null || !isFinite(sec)) return '?'; const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return `${m}:${String(s).padStart(2, '0')}`; };
const exifStamp = raw => { const m = String(raw || '').match(/(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}` : ''; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
async function copyText(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); return true; } catch { showCopyModal(text); return false; } }
function showCopyModal(text) {
  $('#modal-root').innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="Copy text"><div class="card"><h2>Copy this</h2><label class="f" for="copy-area">Press and hold to select, then copy<textarea id="copy-area" readonly>${esc(text)}</textarea></label><button class="btn" id="copy-close" type="button">Close</button></div></div>`;
  $('#copy-area').select(); $('#copy-close').onclick = () => { $('#modal-root').innerHTML = ''; };
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
function canvasFrom(src, maxSide) {
  const w0 = src.videoWidth || src.width, h0 = src.videoHeight || src.height, k = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c;
}
const toBlob = (c, q = 0.85) => new Promise(r => c.toBlob(r, 'image/jpeg', q));

// ---------- saved reports and settings (on this phone only) ----------
// Reports and their photos live in IndexedDB (lib/store.js); store.init() moves the old localStorage log in once.
const SKEY = 'curb.settings.v1';
// plates the reader got wrong, kept on this phone for replaying later (lib/misses.js); never sent anywhere
const misses = TTMisses.create({ indexedDB: self.indexedDB });
const store = TTStore.create({ indexedDB: self.indexedDB, localStorage: (() => { try { return localStorage; } catch { return null; } })(), storage: navigator.storage, migrate: TTReport.migrateReport, onFull: () => toast('Phone storage is full. Delete old reports in My reports.') });
const settings = (() => { try { return JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch { return {}; } })();
const saveSettings = () => { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch {} };

// ---------- street map lookup (bundled city centerline tiles) ----------
let geoIndex = null; const tileCache = {};
async function reverseGeocode(lat, lon) {
  if (lat == null || lat < 40.47 || lat > 40.93 || lon < -74.27 || lon > -73.68) return null;
  try {
    if (!geoIndex) geoIndex = await (await fetch('geo/index.json')).json();
    const name = tileName(lat, lon, geoIndex.tile);
    if (!geoIndex.tiles.includes(name)) return null;
    if (!tileCache[name]) tileCache[name] = await (await fetch('geo/' + name)).json();
    const r = locate(tileCache[name], lat, lon);
    return r && r.distanceM < 120 ? r : null;
  } catch { return null; }
}
// placeAt is the fix (lat, lon, acc, ts) that here.place was looked up from; the send gate judges that fix
const here = { lat: null, lon: null, acc: null, ts: 0, place: null, placeAt: null, watching: false, denied: false };
let geoSeq = 0;
// the map names some short pieces of road CONNECTOR and leaves some ends blank: a corner is named after the other end
const noCross = s => !String(s || '').trim() || /^(CONNECTOR|DEAD END)\b/i.test(String(s).trim());
const cornerOf = p => { const a = p.nearestCross, b = a === p.crossFrom ? p.crossTo : p.crossFrom; return noCross(a) && !noCross(b) ? b : a; };
function placeLine(p) { if (!p) return ''; const st = TTReport.streetName(p.street), b = titleCase(p.borough); return p.atIntersection ? (noCross(cornerOf(p)) ? `${st}, ${b}` : `${st} & ${TTReport.streetName(cornerOf(p))}, ${b}`) : `${p.houseNumber ? p.houseNumber + ' ' : ''}${st}, ${b}`; }
function startLocation() {
  if (here.watching || !navigator.geolocation) return;
  here.watching = true;
  navigator.geolocation.watchPosition(async pos => {
    const { latitude: lat, longitude: lon, accuracy: acc } = pos.coords;
    const ts = Math.min(Date.now(), pos.timestamp || Date.now());
    Object.assign(here, { lat, lon, acc, ts, denied: false });
    // every newer fix refreshes the block, so the place never lags behind a better or later fix
    const seq = ++geoSeq, place = await reverseGeocode(lat, lon);
    if (seq === geoSeq) { here.place = place; here.placeAt = { lat, lon, acc, ts }; }
    updateChips();
    if (currentView === 'report') FU.offer(); // a report sent from here earlier: offer the second photo
  }, err => { here.denied = err.code === 1; here.watching = false; updateChips(); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}

function hereNow(ms = 8000) {
  startLocation();
  const cur = () => here.lat != null ? { lat: here.lat, lon: here.lon, acc: here.acc, ts: here.ts } : null;
  if (here.lat != null && Date.now() - here.ts < 60000) return Promise.resolve(cur());
  if (!navigator.geolocation) return Promise.resolve(null);
  return new Promise(res => {
    const t = setTimeout(() => res(cur()), ms);
    navigator.geolocation.getCurrentPosition(p => { clearTimeout(t); res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, ts: Math.min(Date.now(), p.timestamp || Date.now()) }); }, () => { clearTimeout(t); res(null); }, { enableHighAccuracy: true, maximumAge: 60000, timeout: ms });
  });
}

// ---------- plate reader (web worker) ----------
// The reader arrives in two parts (ocr-worker.js). ready: plates can be read. full: the second reader is in too, so
// a plate can be sure. done: everything that is going to load has loaded.
// A reader that dies (worker onerror) or a read that never comes back (READ_TIMEOUT_MS, counted only once the reader
// is in, so never during the download) fails every read on its way and starts a new worker, once. A second failure
// stops the reader: READER_STOPPED shows where the reader's status shows, and no tap opens a text (ocr.running()).
const READ_TIMEOUT_MS = { live: 10000, other: 60000 };
const READER_STOPPED = 'The plate reader stopped. Reload the app.';
const ocr = {
  w: null, ready: false, full: false, done: false, textFailed: false, failed: false, part: 1, loaded: 0, total: 0, seq: 0, pend: new Map(), restarts: 0, stopped: false,
  init() {
    if (this.w || this.stopped) return; try { this.w = new Worker('ocr-worker.js'); } catch { this.failed = true; return; }
    this.w.onmessage = e => {
      const m = e.data;
      if (m.type === 'progress') { this.part = m.part || 1; this.loaded = m.loaded; this.total = m.total; updateOcrProgress(); }
      else if (m.type === 'ready') {
        this.ready = true;
        if ((m.part || 2) === 2) { this.done = true; this.full = m.textReader !== false; this.textFailed = m.textReader === false; }
        updateOcrProgress(); updateChips();
      }
      else if (m.type === 'result' || (m.type === 'error' && m.id != null)) { const p = this.pend.get(m.id); this.pend.delete(m.id); if (p) { clearTimeout(p.timer); m.type === 'result' ? p.ok(m) : p.no(new Error(m.message)); } }
      else if (m.type === 'error') { this.failed = true; updateOcrProgress(); }
    };
    this.w.onerror = () => this.crash();
    this.w.postMessage({ type: 'init' });
  },
  crash() {
    const w = this.w; this.w = null; try { w && w.terminate(); } catch {}
    const pend = [...this.pend.values()]; this.pend.clear();
    pend.forEach(p => { clearTimeout(p.timer); p.no(new Error(READER_STOPPED)); });
    this.ready = this.full = this.done = false; this.part = 1; this.loaded = this.total = 0;
    if (this.restarts++ < 1) this.init(); else this.stopped = true;
    updateOcrProgress(); updateChips();
  },
  // the reader is in and answering: the only state in which a tap may open a text
  running() { return !!this.w && this.ready && !this.stopped; },
  // opts.frames: more frames of the same scene, for the reader to line up and average (a dim camera)
  read(bitmap, opts = {}) {
    this.init();
    if (!this.w) { bitmap?.close?.(); (opts.frames || []).forEach(f => f.close?.()); return Promise.reject(new Error(this.stopped ? READER_STOPPED : 'The plate reader could not start.')); }
    const id = ++this.seq;
    return new Promise((ok, no) => {
      const p = { ok, no };
      if (this.ready) p.timer = setTimeout(() => { if (this.pend.get(id) === p) this.crash(); }, opts.live ? READ_TIMEOUT_MS.live : READ_TIMEOUT_MS.other);
      this.pend.set(id, p); this.w.postMessage({ type: 'read', id, bitmap, ...opts }, [bitmap, ...(opts.frames || [])]);
    });
  },
};
// Each part of the reader is about 14 MB as GitHub Pages sends it; the worker reports progress in those bytes.
const READER_MB = 14;
const ocrPct = () => (ocr.total ? Math.min(100, Math.round(100 * ocr.loaded / ocr.total)) : 0);
function updateOcrProgress() {
  const bar = $('#ocr-progress'), note = $('#ocr-note');
  if (ocr.stopped) { bar.hidden = true; note.textContent = READER_STOPPED; return; }
  if (ocr.failed) { bar.hidden = true; note.textContent = 'The plate reader could not start on this phone. You can still type the plate.'; return; }
  if (ocr.done) { bar.hidden = true; note.textContent = ocr.textFailed ? 'The second plate reader did not download, so every plate will stop for a check. Reload the page to try again.' : ''; return; }
  if (!ocr.total) return;
  bar.hidden = false; bar.firstElementChild.style.width = ocrPct() + '%';
  note.textContent = !ocr.ready
    ? `Getting the plate reader: ${ocrPct()}% of about ${READER_MB} MB, once only. The camera reads plates as soon as this is in.`
    : `Plates can be read now. Getting the second reader that double-checks them: ${ocr.part === 2 ? ocrPct() : 0}% of about ${READER_MB} MB. Until it is in, every plate stops for a check.`;
}

// ---------- camera and live plate scanning ----------
// mono: the clock the one-tap rule compares (frame, photo, read and tap times). performance.now() never steps back or
// jumps when the phone sets its clock (a network time fix); Date.now() does, so it is kept for what is stored or shown.
const mono = () => performance.now();
// The reader is only as good as the frame it is given, so the camera is asked for all the detail it has, the reader
// looks only at what the viewfinder shows, smeared frames are skipped, and the rider can zoom and light the plate.
const video = $('#cam'), vf = $('#vf');
const cam = { on: false, scanning: false, live: null, votes: [], track: null, zoom: 1, zoomRange: null, digital: false, canTorch: false, torch: false, capture: null, stillBad: 0, sharpBest: 0, blurry: 0, dark: false, dim: false, lum: 0, darkLooks: 0, lightOff: false, skips: [], shutter: null, fast: false, fastStep: 0, fastDark: 0, looks: 0, lenses: [], facts: {} };
async function openStream(lens) {
  // 4K first: a plate 5 m away is about 130 px wide in a 4K frame and half that at 1080p
  let err; const which = lens ? { deviceId: { exact: lens } } : { facingMode: { ideal: 'environment' } };
  for (const size of [{ width: { ideal: 3840 }, height: { ideal: 2160 } }, { width: { ideal: 1920 }, height: { ideal: 1080 } }, {}]) {
    try { return await navigator.mediaDevices.getUserMedia({ video: { ...which, ...size }, audio: false }); }
    catch (e) { err = e; if (['NotAllowedError', 'SecurityError', 'NotFoundError'].includes(e?.name)) break; }
  }
  throw err;
}
async function startCamera() {
  if (cam.on) return true;
  try {
    // the lens chosen last time, if the phone still offers it; otherwise whichever rear camera the browser picks
    const s = await (settings.lens ? openStream(settings.lens).catch(() => { delete settings.lens; saveSettings(); return openStream(); }) : openStream());
    video.srcObject = s; await video.play().catch(() => {});
    const track = s.getVideoTracks()[0], caps = track.getCapabilities ? track.getCapabilities() : {};
    cam.track = track;
    // keep refocusing by itself, where the camera lets a page choose
    const focus = Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous');
    if (focus) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    cam.zoomRange = caps.zoom && caps.zoom.max > caps.zoom.min ? { min: caps.zoom.min, max: caps.zoom.max } : null;
    cam.digital = !cam.zoomRange; cam.canTorch = !!caps.torch; cam.torch = false; cam.stillBad = 0; cam.sharpBest = 0;
    cam.shutter = TTCapture.shutterPlan(caps); cam.fast = false; cam.darkLooks = 0; cam.lightOff = false;
    try { cam.capture = 'ImageCapture' in window ? new ImageCapture(track) : null; } catch { cam.capture = null; }
    const st = track.getSettings ? track.getSettings() : {};
    // a phone with several rear lenses lists them once the camera is allowed: the telephoto one, if listed, reads far plates best
    try { cam.lenses = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && /back|rear|environment/i.test(d.label)); } catch { cam.lenses = []; }
    cam.lensId = st.deviceId || '';
    cam.facts = { lens: track.label || 'unnamed', lenses: cam.lenses.length, video: `${st.width || video.videoWidth}x${st.height || video.videoHeight}`, focus: focus ? 'continuous' : 'the camera\'s own', zoom: cam.zoomRange ? `${cam.zoomRange.min} to ${cam.zoomRange.max}x` : 'by cropping', torch: cam.canTorch ? 'yes' : 'no', still: cam.capture ? 'not taken yet' : 'not offered',
      exposure: TTCapture.exposureText(st) || 'not reported', exposureS: TTCapture.exposureSeconds(st), shortExposure: cam.shutter ? `offered (${TTCapture.exposureText({ exposureTime: cam.shutter.steps[0] })} at the shortest)` : 'not offered' };
    cam.on = true; settings.camOK = true; saveSettings();
    $('#vf-start').hidden = true; $('#vf-overlay').hidden = false;
    setZoom(settings.zoom || 1, true);
    scanLoop();
    return true;
  } catch (e) {
    $('#vf-start').querySelector('p').textContent = 'Camera is off. Allow camera access for this site in your browser settings, or use a photo instead.';
    return false;
  }
}
function stopCamera() { if (!cam.on) return; video.srcObject?.getTracks().forEach(t => t.stop()); video.srcObject = null; video.style.transform = ''; cam.on = false; cam.track = null; cam.capture = null; cam.live = null; cam.votes = []; cam.torch = false; cam.fast = false; $('#vf-start').hidden = false; $('#vf-overlay').hidden = true; $('#vf-tools').innerHTML = ''; drawGuide(); tapHint(); }
// Zoom: the camera's own where it offers one (real detail on a phone with a big sensor), else a crop of the frame.
function setZoom(z, quiet) {
  const r = cam.zoomRange || { min: 1, max: 4 }; z = Math.max(r.min, Math.min(r.max, +z || 1)); cam.zoom = z;
  if (cam.zoomRange) cam.track?.applyConstraints({ advanced: [{ zoom: z }] }).catch(() => {});
  else video.style.transform = z > 1 ? `scale(${z})` : '';
  if (!quiet) { settings.zoom = z; saveSettings(); }
  cam.votes = []; cam.live = null; cam.sharpBest = 0; cam.skips = []; renderCamTools(); updateChips();
}
// byRider: a tap on the button. Turning it off by hand stops it coming back on by itself for this camera session.
function setTorch(on, byRider = true) { if (!cam.canTorch || !cam.track) return; cam.torch = !!on; if (byRider) cam.lightOff = !on; cam.track.applyConstraints({ advanced: [{ torch: cam.torch }] }).catch(() => { cam.torch = false; renderCamTools(); }); renderCamTools(); }
// "Anti-blur": a short exposure, on cameras that let a page set one. Less smear from a moving phone, a darker and
// noisier picture, which the reader copes with far better than smear (lib/capture.js). Off until the rider taps it.
function applyShutter() {
  const p = cam.shutter, c = { exposureMode: 'manual', exposureTime: p.steps[cam.fastStep] }; if (p.iso) c.iso = p.iso;
  cam.track.applyConstraints({ advanced: [c] }).then(() => { cam.facts.exposure = TTCapture.exposureText(cam.track.getSettings()) || TTCapture.exposureText(c); }, () => { cam.fast = false; cam.shutter = null; toast('This camera would not take a short exposure.'); renderCamTools(); });
}
function setFast(on) {
  const p = cam.shutter; if (!p || !cam.track) return;
  cam.fast = !!on; cam.fastStep = 0; cam.fastDark = 0; cam.sharpBest = 0;
  if (on) applyShutter(); else cam.track.applyConstraints({ advanced: [{ exposureMode: p.auto || 'continuous' }] }).catch(() => {});
  renderCamTools();
}
// each look while it is on: a frame too dark to read means a longer exposure, and at the longest, giving up
function tendShutter(lum) {
  if (lum >= TTCapture.SHUTTER_MIN_LUM) { cam.fastDark = 0; return; }
  if (++cam.fastDark < 3) return; cam.fastDark = 0;
  const next = TTCapture.shutterNext(cam.shutter, cam.fastStep, lum);
  if (next < 0) { setFast(false); toast('Too dark for a short exposure. Use Light, or the phone\'s camera.'); } else { cam.fastStep = next; applyShutter(); }
}
const lightAdvice = () => TTCapture.lightAdvice({ dark: cam.dark, canTorch: cam.canTorch, torch: cam.torch, autoLight: !!settings.autoLight, hasPlate: !!livePlate(), darkLooks: cam.darkLooks, userTurnedOff: cam.lightOff });
function renderCamTools() {
  const el = $('#vf-tools'); if (!el) return;
  const max = cam.zoomRange ? cam.zoomRange.max : 4, steps = [1, 2, 3, 5].filter(z => z <= max + 0.01), ask = cam.on && lightAdvice().prompt;
  el.dataset.ask = ask ? '1' : '';
  el.innerHTML = steps.map(z => `<button type="button" class="vtool${Math.abs(cam.zoom - z) < 0.26 ? ' on' : ''}" data-zoom="${z}" aria-label="Zoom ${z} times">${z}×</button>`).join('')
    + (cam.canTorch ? `<button type="button" class="vtool${cam.torch ? ' on' : ''}${ask ? ' ask' : ''}" data-torch="1" aria-pressed="${cam.torch}">Light</button>` : '')
    + (cam.shutter ? `<button type="button" class="vtool${cam.fast ? ' on' : ''}" data-fast="1" aria-pressed="${cam.fast}" aria-label="Anti-blur: a short exposure, less smear from a moving phone, a darker picture">Anti-blur</button>` : '')
    + (cam.lenses.length > 1 ? `<button type="button" class="vtool" data-lens="1" aria-label="Switch rear lens">Lens ${Math.max(0, cam.lenses.findIndex(d => d.deviceId === cam.lensId)) + 1}/${cam.lenses.length}</button>` : '');
}
$('#vf-tools')?.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.zoom) setZoom(+b.dataset.zoom); else if (b.dataset.torch) setTorch(!cam.torch); else if (b.dataset.fast) setFast(!cam.fast); else if (b.dataset.lens) nextLens(); });
async function nextLens() {
  if (cam.lenses.length < 2) return;
  const i = cam.lenses.findIndex(d => d.deviceId === cam.lensId), next = cam.lenses[(i + 1) % cam.lenses.length];
  settings.lens = next.deviceId; settings.zoom = 1; saveSettings(); stopCamera(); await startCamera();
}
// pinch on the viewfinder to zoom
const pinch = new Map(); let pinchFrom = null, pinchAt = 0;
const spread = () => { const [p, q] = [...pinch.values()]; return Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); };
let tapFrom = null;
vf.addEventListener('pointerdown', e => { pinch.set(e.pointerId, e); tapFrom = pinch.size === 1 && !e.target.closest('button, #fu-offer') ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; if (pinch.size === 2) pinchFrom = { d: spread(), z: cam.zoom }; });
// a single tap on the picture: ask the camera to focus and set its exposure there (phones that take the request do it; others ignore it)
vf.addEventListener('pointerup', e => {
  const t = tapFrom; tapFrom = null;
  if (!t || !cam.on || !cam.track || Date.now() - t.t > 400 || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 12) return;
  const r = visibleRegion(), box = vf.getBoundingClientRect(); if (!r) return;
  const fx = (r.x + (e.clientX - box.left) / r.k * 1) / video.videoWidth, fy = (r.y + (e.clientY - box.top) / r.k) / video.videoHeight;
  cam.track.applyConstraints({ advanced: [{ pointsOfInterest: [{ x: Math.max(0, Math.min(1, fx)), y: Math.max(0, Math.min(1, fy)) }] }] }).then(() => { cam.sharpBest = 0; }).catch(() => {});
});
vf.addEventListener('pointermove', e => {
  if (!pinch.has(e.pointerId)) return; pinch.set(e.pointerId, e);
  if (pinch.size === 2 && pinchFrom && cam.on && Date.now() - pinchAt > 80) { pinchAt = Date.now(); const z = pinchFrom.z * spread() / Math.max(1, pinchFrom.d); if (Math.abs(z - cam.zoom) > 0.04) setZoom(z); }
});
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) vf.addEventListener(t, e => { pinch.delete(e.pointerId); if (pinch.size < 2) pinchFrom = null; });
// The part of the camera frame the viewfinder shows (the video is cropped to fill its box). The reader is given this
// and nothing else: it looks where the rider is looking, and cannot pick a plate that is off screen.
function visibleRegion() {
  const vw = video.videoWidth, vh = video.videoHeight, cw = vf.clientWidth, ch = vf.clientHeight; if (!vw || !vh || !cw || !ch) return null;
  const k = Math.max(cw / vw, ch / vh) * (cam.digital ? cam.zoom : 1), w = Math.min(vw, cw / k), h = Math.min(vh, ch / k);
  return { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), w: Math.round(w), h: Math.round(h), k };
}
// How sharp and how bright a frame is, from a 256 px square at full detail around a point (the plate last seen, or the
// middle). Sharpness is the spread of a Laplacian: motion blur and a missed focus both pull it down.
const qCanvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
function frameQuality(src, r, at) {
  const g = qCanvas.getContext('2d', { willReadFrequently: true }), s = Math.max(16, Math.min(256, r.w, r.h));
  const cx = at ? at.x : r.x + r.w / 2, cy = at ? at.y : r.y + r.h / 2;
  g.drawImage(src, Math.max(r.x, Math.min(r.x + r.w - s, cx - s / 2)), Math.max(r.y, Math.min(r.y + r.h - s, cy - s / 2)), s, s, 0, 0, 256, 256);
  return TTCapture.patchStats(g.getImageData(0, 0, 256, 256).data, 256, 256);
}
// the next video frame (so a burst holds different frames), or 120 ms if the browser does not say when it comes
const nextFrame = () => Promise.race([new Promise(ok => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(() => ok()) : setTimeout(ok, 40))), sleep(120)]);
const boxCentre = b => (b ? { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 } : null);
async function scanLoop() {
  if (cam.scanning) return; cam.scanning = true;
  while (cam.on && currentView === 'report' && document.visibilityState === 'visible') {
    const r = ocr.ready ? visibleRegion() : null;
    if (r) {
      try {
        const q = frameQuality(video, r, boxCentre(cam.live?.box)), wasAsking = lightAdvice().prompt;
        cam.lum = q.lum; cam.dark = TTCapture.isDark(q.lum); cam.dim = TTCapture.isDim(q.lum); cam.darkLooks = cam.dark ? cam.darkLooks + 1 : 0;
        if (cam.fast) tendShutter(q.lum);
        const adv = lightAdvice();
        if (adv.auto) { setTorch(true, false); toast('Light on: it is dark here. Tap Light to turn it off.'); } else if (adv.prompt !== wasAsking) renderCamTools();
        if (++cam.looks % 8 === 1 && cam.track?.getSettings) { const st = cam.track.getSettings(), e = TTCapture.exposureText(st); if (e) { cam.facts.exposure = e; cam.facts.exposureS = TTCapture.exposureSeconds(st); } }
        cam.sharpBest = Math.max(q.sharp, cam.sharpBest * 0.92); // the best seen lately, fading
        // a smeared frame is not worth reading: wait for a steadier one (but never more than four in a row)
        const skip = TTCapture.skipFrame(q.sharp, cam.sharpBest, cam.blurry); cam.skips.push(skip); if (cam.skips.length > 10) cam.skips.shift();
        if (skip) { cam.blurry++; updateChips(); await sleep(120); continue; }
        cam.blurry = 0;
        // in dim light one frame is too noisy to read: send a short burst, which the reader lines up and averages.
        // frameAt: when the frame was captured, taken before the grab (in a burst, the first and earliest frame). The
        // read lands hundreds of ms later; "read again after the photo" is judged by this time, never by that one.
        const frameAt = mono(), first = await createImageBitmap(video, r.x, r.y, r.w, r.h), frames = [];
        if (cam.dim) for (let i = 1; i < TTCapture.STACK.live; i++) { await nextFrame(); frames.push(await createImageBitmap(video, r.x, r.y, r.w, r.h)); }
        const res = await ocr.read(first, { refine: true, live: true, frames });
        noteLive(res, r, frameAt);
      } catch {}
      updateChips();
      await sleep(tapBusy ? 0 : 250); // a tap is waiting for this plate read again after its photo: no pause
    } else await sleep(400);
  }
  cam.scanning = false;
}
// One frame's read becomes a vote. The plate shown is the newest read; it may go out in one tap only when the readers
// are sure of it and a second frame read the same (TTReport.plateUnsureLive), and that sure read is of a frame
// captured after the photo (tapReport). ts: when the read landed; frameAt: when its frame was captured (scanLoop).
function noteLive(res, r, frameAt) {
  const now = mono(); cam.votes = cam.votes.filter(v => now - v.ts < 4000);
  if (res.ms) cam.facts.read = `${res.ms} ms${res.via === 'plate' ? '' : ' (no plate found)'}${res.stacked > 1 ? `, ${res.stacked} frames averaged` : ''}`;
  if (res.plate && res.score >= TTReport.PLATE_MIN_SCORE) {
    cam.votes.push({ plate: res.plate, ts: now, frameAt });
    const agree = cam.votes.filter(v => v.plate === res.plate).length, b = res.box;
    cam.live = { plate: res.plate, state: res.state, score: res.score, agree, unsure: TTReport.plateUnsureLive(res, agree), rivals: res.rivals || 0, small: !!res.small, ts: now, frameAt,
      box: b ? { x1: r.x + b.x1, y1: r.y + b.y1, x2: r.x + b.x2, y2: r.y + b.y2 } : null };
  } else if (cam.live && (cam.live.misses = (cam.live.misses || 0) + 1) >= 2) cam.live = null; // two frames with no plate: that car is no longer in view
  drawGuide();
}
// a plate read stays good for three seconds: long enough to tap, too short to carry over to the next car
function livePlate() { return cam.live && mono() - cam.live.ts < 3000 ? cam.live : null; }
// the box around the plate the reader found, so the rider can see which car it means
function drawGuide() {
  const el = $('#vf-box'); if (!el) return;
  const lp = cam.on ? livePlate() : null, r = lp?.box && visibleRegion();
  if (!r) { el.hidden = true; return; }
  const k = r.k, ox = (vf.clientWidth - video.videoWidth * k) / 2, oy = (vf.clientHeight - video.videoHeight * k) / 2, b = lp.box;
  Object.assign(el.style, { left: `${b.x1 * k + ox}px`, top: `${b.y1 * k + oy}px`, width: `${(b.x2 - b.x1) * k}px`, height: `${(b.y2 - b.y1) * k}px` });
  el.className = lp.unsure ? 'vbox' : 'vbox ok'; el.hidden = false;
}
// The send gate on the fix the block was looked up from, as a one tap would judge it now (null: no block yet).
// The block chip is green only when this passes, so a green chip and a ✓ mean the tap opens the text.
function liveGate(now = Date.now()) { const f = here.placeAt, p = here.place; return p && f ? TTReport.sendGate({ street: p.street }, { acc: f.acc, ts: f.ts, matchM: p.distanceM, source: 'live' }, now) : null; }
// why the block is not good enough for one tap, in a few words (the GATE numbers are in lib/report.js)
function placeTrouble() {
  const f = here.placeAt, G = TTReport.GATE; if (!f || !here.place) return '';
  if (!(f.acc <= G.accM)) return f.acc == null ? 'GPS accuracy unknown' : `GPS ±${Math.round(f.acc)} m`;
  if (!(Date.now() - f.ts <= G.ageMs)) return 'GPS updating…';
  return here.place.distanceM > G.matchM ? 'off the street map' : '';
}
// the fix is fine but old: a fresh one is on its way while the GPS is being watched (the page was away in Messages)
const fixComing = () => here.watching && !here.denied && !!here.placeAt && here.placeAt.acc <= TTReport.GATE.accM && here.place?.distanceM <= TTReport.GATE.matchM && placeTrouble() === 'GPS updating…';
function updateChips() {
  const loc = $('#chip-loc'), pl = $('#chip-plate'), g = liveGate();
  if (here.denied) { loc.textContent = 'Location off: you will type the address'; loc.className = 'vchip'; }
  else if (here.place) { const bad = !g.ok; loc.textContent = bad ? `${placeTrouble() || 'GPS unsure'} · ${placeLine(here.place)}` : placeLine(here.place) + (here.place.hasBikeLane ? ' · bike lane' : ''); loc.className = bad ? 'vchip' : 'vchip ok'; }
  else if (here.lat) { loc.textContent = 'Not on a NYC street'; loc.className = 'vchip'; }
  else { loc.textContent = 'Finding your block…'; loc.className = 'vchip'; }
  const lp = livePlate();
  if (lp) { pl.textContent = `${lp.plate} ${lp.state || ''}`.trim() + (lp.rivals ? ' · two plates in view' : !ocr.full ? ' · will need a check' : lp.small ? ' · small: zoom in or step closer' : lp.unsure ? ' · hold steady' : ' ✓'); pl.className = lp.unsure ? 'vchip mono' : 'vchip mono ok'; }
  else { pl.textContent = !ocr.ready ? (ocr.stopped ? READER_STOPPED : ocr.total ? `Plate reader loading: ${ocrPct()}%` : 'Plate reader loading') : cam.dark ? (cam.canTorch && !cam.torch ? 'Dark: tap Light, or use Phone camera' : 'Dark: move closer, or use Phone camera') : TTCapture.shaky(cam.skips) ? 'Shaky: hold still, or use Phone camera' : 'Plate: point at it, zoom if it is small'; pl.className = 'vchip'; }
  tapHint(lp, g);
  drawGuide();
}
// One line under the camera: what a tap does right now. The rider should not have to read both chips to know.
function tapHint(lp = livePlate(), g = liveGate()) {
  const el = $('#tap-hint'); if (!el) return;
  if (!cam.on) { el.hidden = true; return; }
  el.hidden = false;
  if (tapBusy) { el.textContent = 'Checking the plate and the block…'; el.className = 'taphint'; return; }
  if (settings.review) { el.textContent = '"Let me check before texting" is on: a tap opens the check screen.'; el.className = 'taphint'; return; }
  const plate = ocr.stopped ? 'the plate reader stopped' : !ocr.ready ? 'the plate reader is loading' : !lp ? 'no plate read yet' : lp.rivals ? 'two plates in view' : !ocr.full ? 'the second reader is loading' : lp.small ? 'the plate is too small' : lp.unsure ? 'unsure' : '';
  const place = here.denied ? 'location is off' : !here.place ? (here.lat ? 'not on a city street' : 'finding your block') : g.ok ? '' : placeTrouble() || 'GPS unsure';
  if (!plate && !place && isPhone()) { el.textContent = '✓ One tap opens the text to 311'; el.className = 'taphint ok'; return; }
  if (plate === 'unsure' && (!place || fixComing())) { el.textContent = 'Hold steady: reading the plate again'; el.className = 'taphint'; return; }
  el.textContent = `A tap now opens the check screen: ${[plate === 'unsure' ? 'the plate is not sure' : plate, place].filter(Boolean).join(', ') || 'not on a phone'}.`;
  el.className = 'taphint warn';
}
// A short burst at the camera's own resolution, the sharpest frame kept: the frame a tap happens to land on is often
// smeared, and a lens still finding focus gets a little longer (TTCapture.burstDone). In dim light the last few other
// frames are kept as well, for the reader to average with it. -> { best, rest }
async function sharpFrame() {
  const r = visibleRegion() || { x: 0, y: 0, w: video.videoWidth, h: video.videoHeight }, at = boxCentre(cam.live?.box), sharps = [], spare = TTCapture.STACK.tap - 1;
  let best = null, top = -1, rest = [];
  for (;;) {
    const b = await createImageBitmap(video), s = frameQuality(b, r, at).sharp; sharps.push(s);
    const loser = s > top ? best : b; if (s > top) { best = b; top = s; }
    if (loser) { if (cam.dim) rest.push(loser); else loser.close?.(); }
    while (rest.length > spare) rest.shift().close?.();
    // in dim light the read wants STACK.tap frames to average, however sharp the first three were
    if (sharps.length >= (cam.dim ? TTCapture.STACK.tap : 0) && TTCapture.burstDone(sharps, cam.sharpBest)) break;
    await sleep(TTCapture.BURST.gapMs);
  }
  cam.facts.burst = `${sharps.length} frames, the sharpest kept` + (rest.length ? `, ${rest.length + 1} averaged for the read` : '');
  return { best, rest };
}
// A full-resolution still from the camera, when it gives one within ms. Several times the detail of a video frame on
// most phones. Some phones are slow at it or refuse: two failures in a row and it is not asked again this session.
async function grabStill(ms = 1200) {
  if (!cam.capture || settings.still === false || cam.stillBad >= 2) return null;
  try {
    const blob = await Promise.race([cam.capture.takePhoto(), sleep(ms).then(() => null)]);
    if (!blob) { cam.stillBad++; cam.facts.still = 'too slow'; return null; }
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    cam.stillBad = 0; cam.facts.still = `${bmp.width}x${bmp.height}`;
    return bmp;
  } catch { cam.stillBad++; cam.facts.still = 'refused'; return null; }
}

// ---------- building a report ----------
function placeFields(p) {
  return { houseNumber: p?.houseNumber || '', street: p?.street || '', borough: p?.borough || '', zip: p?.zip || '', crossFrom: (p?.atIntersection ? cornerOf(p) : p?.crossFrom) || '', crossTo: (p?.atIntersection ? '' : p?.crossTo) || '',
    where: p?.atIntersection ? 'intersection' : 'front', bikeLane: p?.bikeLane || '', hasBikeLane: !!p?.hasBikeLane, mapChecked: !!p };
}
function newReport(vkey, opts = {}) {
  const p = opts.place || null;
  return {
    id: uid(), kind: 'parking', violation: vkey, createdAt: new Date().toISOString(), observedAt: opts.observedAt || toLocalInput(new Date()),
    plate: opts.plate || '', plateState: opts.state || 'NY', lat: opts.lat ?? null, lon: opts.lon ?? null,
    ...placeFields(p),
    status: 'draft', ref: '', outcome: 'Waiting', thumb: opts.thumb || '', notes: '', msgTouched: false, message: '', photoKept: false,
    ...fixFields(opts.fix, p),
  };
}
// the fix a report was located with, kept on the report so the gate and the CSV can show it
function fixFields(fix, p) {
  if (!fix) return {};
  return { acc: fix.acc ?? null, locAt: fix.ts ? new Date(fix.ts).toISOString() : '', locMatchM: p?.distanceM ?? null, locSource: fix.source || 'current' };
}
function smsHref(body) { return `sms:${PHONE_311}${isIOS() ? '&' : '?'}body=${encodeURIComponent(body)}`; }
function openSms(body) {
  if (window.__curbTest) { window.__curbTest.sms = body; (window.__curbTest.smsLog ||= []).push(body); return; }
  const a = document.createElement('a'); a.href = smsHref(body); a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
}

// ---------- photo evidence: the full frame, kept on this phone ----------
const PHOTO_SIDE = 1920, PHOTO_Q = 0.85;
const captionOf = r => [r.plate ? `${r.plate} ${r.plateState || ''}`.trim() : 'plate ?', where(r) || 'address ?', `${fmtDate(r.observedAt)} ${fmtTime(r.observedAt)} NY`].join('  ·  ');
// the photo at up to 1920 px with a caption strip underneath (plate, block, New York time); nothing is drawn over the car
function captioned(src, text) {
  const img = canvasFrom(src, PHOTO_SIDE), strip = Math.max(28, Math.round(img.height * 0.045));
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height + strip;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  g.fillStyle = '#000'; g.fillRect(0, img.height, c.width, strip);
  let size = Math.round(strip * 0.55); g.fillStyle = '#fff'; g.textBaseline = 'middle';
  do { g.font = `${size}px system-ui, sans-serif`; } while (g.measureText(text).width > c.width - 16 && --size > 9);
  g.fillText(text, 8, img.height + strip / 2);
  return c;
}
// saves the photo under the report id; the text says "I have a photo" only once this has worked
async function keepPhoto(r, src, key = r.id) {
  try {
    const text = captionOf(r), blob = await toBlob(captioned(src, text), PHOTO_Q);
    if (!blob || !(await store.putPhoto(key, blob))) return false;
    if (key === r.id) {
      r.photoKept = true; r.photoCaption = text;
      const saved = store.get(r.id); if (saved && !saved.photoKept) store.save({ ...saved, photoKept: true, photoCaption: text });
    }
    return true;
  } catch { return false; }
}
const within = (p, ms) => Promise.race([p, sleep(ms).then(() => false)]);
// the plate or block changed after the photo was kept: redraw its caption (the photo itself stays)
function recaption(r) { if (r.photoKept && lastShot?.canvas && r.photoCaption !== captionOf(r)) keepPhoto(r, lastShot.canvas); }
async function savePhoto(key, name) {
  const blob = await store.getPhoto(key);
  if (!blob) { toast('No photo is saved for this report.'); return; }
  const file = new File([blob], name, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  download(blob, name);
}
const photoName = (r, k = '') => `tattletale-${r.plate || 'car'}-${String(r.observedAt || '').slice(0, 16).replace(/[^0-9]/g, '')}${k}.jpg`;

// ---------- the one tap ----------
let lastShot = null, pendingSent = null;
// the fix behind here.place, as the send gate sees it
const liveFix = () => here.placeAt ? { ...here.placeAt, source: 'current' } : null;
// A text already opened in the last 30 minutes for this plate, or for a plate a misread away from it (one or two
// characters added, dropped or changed) from within 40 m, or from the same street when either has no GPS
// (TTReport.sentBefore): the same car tapped twice, or misread the second time. It never goes out in one tap again;
// the check screen says when the first one was opened. -> { prev, near } or null
const sentBefore = r => TTReport.sentBefore(store.all(), r, Date.now());
// Messages opens only from a tap the browser still counts as the rider's (about 5 s in Chrome): after that, the
// check screen's own button opens it instead of a text that never appeared
const tapStillCounts = () => !navigator.userActivation || navigator.userActivation.isActive;
// A tap waits up to this long (the burst included) for what it lacks that more looking can bring: a read of the same
// plate after the photo, sure (the second frame that agrees), or a fresh GPS fix after the page was away. Nothing else
// changes: the plate must still be sure and the place sure.
const TAP_WAIT_MS = 1800;
let tapBusy = false;
async function onViolationTap(vkey, btn) {
  if (tapBusy) return; // a second tap while the first is still at work is the same car
  tapBusy = true; btn?.setAttribute('aria-busy', 'true'); tapHint();
  try { await tapReport(vkey); } finally { tapBusy = false; btn?.removeAttribute('aria-busy'); tapHint(); }
}
async function tapReport(vkey) {
  const t0 = mono();
  // the first tap may be on a violation rather than on "Turn on camera and location": start both
  if (!cam.on) { startLocation(); const ok = await startCamera(); if (!ok) { toast('Camera is off. Pick a photo instead, or allow the camera in your browser settings.'); return; } await sleep(600); }
  const lp0 = livePlate();
  const { best: frame, rest } = await sharpFrame();
  const shotAt = mono();
  // only the plate already read before the photo may be confirmed after it, so the photo shows the car that was read
  const plateNow = () => { const l = livePlate(); return l && lp0 && l.plate === lp0.plate ? l : null; };
  // What one tap needs from the camera. A read from before the photo may be the car before: it stays on screen up to
  // 3 s while the phone swings to the next car (smeared frames are skipped, not read), and a read in flight at the
  // tap is of a frame from before it however late it lands. So:
  // - lp0: a plate on screen at the tap, and
  // - one read of that same plate whose FRAME was captured after the photo burst ended (frameAt > shotAt), and that
  //   read sure: the readers were sure of it in that frame, and with it at least two frames of the last 4 s read the
  //   same plate (TTReport.plateUnsureLive). Only this one read must be from after the photo; the frame that agrees
  //   with it may be older. Agreement guards against a misread character; which car it is, is settled by the frame
  //   after the photo: that plate was in view after the photo was taken (within TAP_WAIT_MS of the tap) and before
  //   the tap, so the photo, taken between the two, shows it; two plates in one frame make the reader say "rivals",
  //   which never goes out in one tap. Nothing more is required: a second read after the photo would add one more
  //   read time to every tap.
  const sureNow = () => TTReport.readAfterShot(plateNow(), lp0?.plate, shotAt);
  const plateHope = () => !!lp0 && !lp0.rivals && !lp0.small && ocr.full;
  const placeOK = () => !!liveGate()?.ok;
  while (mono() - t0 < TAP_WAIT_MS && !settings.review && isPhone() && !(sureNow() && placeOK())
    && (sureNow() || plateHope()) && (placeOK() || fixComing())) await sleep(80);
  const lp = plateNow() || lp0, fix = liveFix();
  let c = canvasFrom(frame, 1920);
  lastShot = { canvas: c, box: null, full: frame };
  const r = newReport(vkey, { place: here.place, lat: fix?.lat ?? here.lat, lon: fix?.lon ?? here.lon, plate: lp?.plate, state: lp?.state || 'NY', thumb: canvasFrom(c, 360).toDataURL('image/jpeg', 0.7), fix });
  r.plateUnsure = !!lp?.unsure; if (lp?.rivals) r.plateNote = 'rivals'; else if (lp && !ocr.full) r.plateNote = 'partial'; else if (lp?.small) r.plateNote = 'small';
  // after: read again after the photo; frameMs: when the shown read's frame was captured, from the end of the photo
  if (lp) r._read = { plate: lp.plate, score: +lp.score.toFixed(2), agree: lp.agree, unsure: lp.unsure, via: 'live', waitedMs: Math.round(mono() - t0), after: sureNow(), frameMs: Number.isFinite(lp.frameAt) ? Math.round(lp.frameAt - shotAt) : null };
  const gate = TTReport.sendGate(r, TTReport.fixOf(r), Date.now());
  const others = !!r.street && gate.ok && isPhone() && !settings.review && !sentBefore(r);
  // a sure plate not read again after the photo, when nothing else stops the tap: the photo is read instead (below)
  const stale = !!r.plate && !r.plateUnsure && !sureNow() && others;
  if (stale) r.plateUnsure = true;
  // why this tap did not open the text in one go, for the check screen's first line (stopLine)
  r._stop = !lp ? 'none' : stale ? 'stale' : lp.unsure ? 'unsure' : '';
  const ready = ocr.running() && !!r.plate && !r.plateUnsure && others;
  if (ready) {
    await within(keepPhoto(r, c), Math.max(800, 4200 - (mono() - t0)));
    if (tapStillCounts()) {
      r.message = smsBody(r); r.status = 'opened'; r.channel = 'sms'; r.sentAt = new Date().toISOString(); store.save(r); pendingSent = r.id;
      openSms(r.message);
      showSentBar(r);
      rest.forEach(f => f.close?.());
      return;
    }
    r._late = true; // too long since the tap for the browser to open Messages: the check screen's button does it
  }
  // Not a one-tap. When the plate is missing or unsure, a full-resolution still is the best thing to read and to keep.
  const reread = !r.plate || r.plateUnsure, still = reread ? await grabStill() : null;
  // the dim-light burst: averaged with the frame when that is what gets read; read beside the still when there is one
  let burst = null;
  if (reread && rest.length) burst = still ? [await createImageBitmap(frame), ...rest] : rest; else rest.forEach(f => f.close?.());
  if (still) { c = canvasFrom(still, 1920); lastShot = { canvas: c, box: null, full: still }; r.thumb = canvasFrom(c, 360).toDataURL('image/jpeg', 0.7); frame.close?.(); }
  r.camera = { ...cam.facts, zoom: +cam.zoom.toFixed(1), torch: cam.torch, antiBlur: cam.fast, brightness: Math.round(cam.lum), source: still ? 'still' : 'frame' };
  if (!r.photoKept) await within(keepPhoto(r, c), 2500);
  draft = r; go('result');
  // no block yet (the GPS had not answered, or was only just asked for): fill it in when it answers
  if (!r.street && !here.denied && navigator.geolocation) locateLater(r);
  if (reread) readShot(lastShot.full, burst ? { burst, still: !!still } : null);
}
// The block for a draft that has none yet, from where the phone is now (it was taken a moment ago, here)
async function locateLater(d) {
  d._locating = true; if (draft === d) renderResult();
  const p = await hereNow();
  if (draft !== d) { d._locating = false; return; }
  const pl = p && (!d.street || d.locSource === 'signs') ? await reverseGeocode(p.lat, p.lon) : null;
  if (draft !== d) { d._locating = false; return; }
  if (pl) Object.assign(d, placeFields(pl), { lat: p.lat, lon: p.lon }, fixFields({ acc: p.acc, ts: p.ts, source: 'current' }, pl));
  d._locating = false;
  if (!d.msgTouched) d.message = smsBody(d);
  renderResult(); pickFollowUp(false);
}
// src: the photo or frame at its full size (a bitmap or a canvas). The AI assist is sent the display copy instead.
// more.burst: video frames from a dim camera. Without a still they are the same scene as src and are averaged with
// it. With a still (more.still) they are read as their own stack, and the better of the two reads is kept.
async function readShot(src, more) {
  if (!draft) return;
  const canvasOrBitmap = lastShot?.canvas || src;
  const d0 = draft, canAI = !!(d0.fromPhoto && canvasOrBitmap.getContext), primary = aiSource();
  // your own key or computer is asked while the phone reads; TattleTale's AI waits for the phone (sharedAssist)
  const useAI = canAI && aiEnabled() && primary !== 'shared';
  const ai = useAI ? AI.look(aiCfg(), canvasOrBitmap).catch(e => ({ error: e.message })) : null;
  const other = useAI && settings.aiCompare ? ['jev', 'qwen', 'local'].find(m => m !== primary && aiReady(m)) : null;
  const ai2 = other ? AI.look(aiCfg(other), canvasOrBitmap).catch(() => null) : null;
  if (ai) d0._ai = true;
  draft._reading = true; renderResult();
  let res = null;
  try {
    const bmp = await createImageBitmap(src), k = lastShot?.canvas ? lastShot.canvas.width / bmp.width : 1;
    res = await ocr.read(bmp, { maxSide: 1600, zoom: true, wantText: !draft.street, frames: more?.burst && !more.still ? more.burst : [] });
    if (more?.burst && more.still) {
      const [f0, ...others] = more.burst, alt = res.sure ? null : await ocr.read(f0, { zoom: true, frames: others, budgetMs: 3000 }).catch(() => null);
      if (!alt) more.burst.forEach(f => f.close?.());
      // the stack's box is in the video frame's pixels, not the still's: drop it, keep the still's other text
      else if (TTCapture.betterRead(res, alt) === alt) res = { ...alt, box: null, lines: res.lines, rows: res.rows, ms: (res.ms || 0) + (alt.ms || 0) };
    }
    if (draft && res.plate && res.score >= 3.4 && !draft.plateTouched) {
      draft.plate = res.plate; draft.plateUnsure = !TTReport.plateSureAlone(res); draft.plateNote = res.rivals ? 'rivals' : res.partial ? 'partial' : res.small ? 'small' : ''; if (res.state) draft.plateState = res.state;
      if (lastShot && res.box) lastShot.box = { x1: res.box.x1 * k, y1: res.box.y1 * k, x2: res.box.x2 * k, y2: res.box.y2 * k };
    }
    if (draft && !(res.plate && res.score >= 3.4)) draft._noPlate = true;
    if (draft) draft._read = { plate: res.plate || '', score: +(res.score || 0).toFixed(2), sure: res.sure ?? null, via: res.via || 'text', agree: res.agree ?? null, pmin: res.pmin != null ? +res.pmin.toFixed(3) : null, plates: res.plates ?? null, rivals: res.rivals ?? null, cands: (res.cands || []).slice(0, 6), chars: res.chars || null, ms: res.ms, stacked: res.stacked || 0, partial: !!res.partial, small: !!res.small, width: res.width ?? null };
    if (draft && !draft.street) {
      const texts = [...(res.rows || []).map(r => r.text), ...(res.lines || []).map(l => l.text)];
      const x = await placeFromSigns(texts, here.lat != null ? { lat: here.lat, lon: here.lon } : null);
      if (x && draft && !draft.street) {
        const p = await reverseGeocode(x.lat, x.lon);
        Object.assign(draft, { lat: x.lat, lon: x.lon, locSource: 'signs', signNames: x.names });
        if (p) Object.assign(draft, { houseNumber: '', street: p.street, borough: p.borough, zip: p.zip, crossFrom: p.crossFrom, crossTo: p.crossTo, bikeLane: p.bikeLane, hasBikeLane: !!p.hasBikeLane, mapChecked: true });
        const other = x.names.find(n => coreOf(n) !== coreOf(draft.street));
        draft.where = 'intersection'; if (other) draft.crossFrom = other;
      }
    }
  } catch { if (draft) draft._noPlate = true; }
  d0._res = res;
  if (draft) { draft._reading = false; if (!draft.msgTouched) draft.message = smsBody(draft); renderResult(); }
  if (ai && draft === d0) { try { const look = await ai; logAI(d0, look); await applyAI(d0, look, canvasOrBitmap, res, primary); const l2 = ai2 && await ai2; logAI(d0, l2); if (l2 && !l2.error) d0.aiCost = (d0.aiCost || 0) + (l2.cost || 0); } catch {} d0._ai = false; if (draft === d0) { if (!d0.msgTouched) d0.message = smsBody(d0); renderResult(); } }
  else if (canAI && draft === d0 && aiEnabled() && aiSource() === 'shared') await sharedAssist(d0, canvasOrBitmap, res);
  if (draft) pickFollowUp(false);
}
// TattleTale's AI is paid for by the app's owner, so the phone goes first: the photo only leaves the phone
// for what the phone couldn't settle. The service then tries the owner's computer, then the cloud (tools/worker).
async function sharedAssist(d, canvas, res) {
  const needV = !d._pick, needP = !d.plateTouched && (!d.plate || d.plateUnsure);
  if (!needV && !needP) return;
  d._ai = true; if (!settings.aiNoticeShown) { d.aiFirst = true; settings.aiNoticeShown = true; saveSettings(); }
  if (draft === d) renderResult();
  let look = { model: 'shared', cost: 0, ms: 0 };
  if (needV || !d.plate) { look = await AI.look(aiCfg('shared'), canvas).catch(e => ({ error: e.message })); logAI(d, look); }
  try { await applyAI(d, look, canvas, res, 'shared'); } catch {}
  d._ai = false;
  if (draft === d) { if (!d.msgTouched) d.message = smsBody(d); renderResult(); }
}
// After a text opens: one short bar above the camera, so the next car is still one tap away when the rider comes
// back from Messages. The 311 number arrives later, by text: its field waits under "More".
function showSentBar(r) {
  const bar = document.createElement('div'); bar.className = 'sentbar'; bar.id = 'sent-bar';
  bar.innerHTML = `<p><b>Text to 311 opened</b> for ${esc(r.plate)} at ${esc(where(r))}. Nothing goes to 311 until you press Send in Messages.</p>
    <div class="row"><button class="btn small" type="button" id="sent-yes">I sent it</button><button class="btn small" type="button" id="sent-undo">I didn't send it</button><button class="btn small" type="button" id="sent-web">Use the 311 website instead</button><button class="btn small" type="button" id="sent-more" aria-expanded="false">More</button></div>
    <div id="sent-extra" hidden>
      <label class="f" for="sent-ref">311 number, if 311 texts you one<input id="sent-ref" class="mono" placeholder="311-12345678" autocomplete="off"></label>
      <div class="row"><button class="btn small primary" type="button" id="sent-save">Save number</button>${r.photoKept ? '<button class="btn small" type="button" id="sent-photo">Save photo</button>' : ''}<button class="btn small" type="button" id="sent-edit">Fix details and resend</button></div>
    </div>`;
  $('#sent-bar')?.remove(); $('#view-report').prepend(bar);
  $('#sent-more').onclick = e => { const x = $('#sent-extra'); x.hidden = !x.hidden; e.currentTarget.setAttribute('aria-expanded', String(!x.hidden)); };
  $('#sent-save').onclick = () => {
    const l = store.get(r.id), ref = $('#sent-ref').value.trim();
    if (l) { l.ref = ref; if (TTReport.srDigits(ref)) saidSent(l); store.save(l); }
    bar.innerHTML = `<p><b>${TTReport.srDigits(ref) ? 'Saved: marked as sent.' : 'Saved to My reports.'}</b> ${esc(FU_AFTER_SEND)}</p>`;
    setTimeout(() => bar.remove(), 12000);
  };
  $('#sent-yes').onclick = () => { const l = store.get(r.id); if (l) store.save(saidSent(l)); bar.remove(); toast('Marked as sent'); };
  $('#sent-photo') && ($('#sent-photo').onclick = () => savePhoto(r.id, photoName(r)));
  // not sent is not the same as unwanted: the report and its photo stay, as saved only (Delete is in My reports)
  $('#sent-undo').onclick = () => { const l = store.get(r.id); if (l) { l.status = 'logged'; delete l.sentAt; store.save(l); } bar.remove(); toast('Kept in My reports as saved, not sent'); };
  $('#sent-edit').onclick = () => { draft = store.get(r.id) || r; bar.remove(); go('result'); };
  // 311 may answer the text with "please use the website": the same report goes there, no second one is made
  $('#sent-web').onclick = async () => {
    const l = store.get(r.id) || r; bar.remove();
    const copied = await copyQuiet(webDescription(l)); l.status = 'opened'; l.channel = 'web'; l.sentAt = new Date().toISOString(); store.save(l);
    showWebSteps(l, 'report', copied);
  };
}

// ---------- AI assist: Jev, an open-weights model, or your own computer (lib/ai.js) ----------
const aiSource = () => settings.aiModel || (AI.SHARED && !settings.aiKey ? 'shared' : 'jev');
const aiCfg = (model = aiSource()) => ({ model, key: settings.aiKey, localUrl: settings.localUrl, localToken: settings.localToken });
const aiReady = m => m === 'shared' ? !!AI.SHARED : m === 'local' ? !!settings.localUrl : !!settings.aiKey;
// TattleTale's AI is on unless switched off; your own key or computer only once you switch it on
const aiEnabled = () => (settings.aiOn ?? aiSource() === 'shared') && aiReady(aiSource());
const probOf = AI.probOf;
async function applyAI(d, look, canvas, res, source = look?.model) {
  if (!look || look.error) { d.aiNote = !look?.error ? '' : source === 'shared' ? `${sharedTrouble(look.error)}, so pick the violation yourself.` : `AI assist failed: ${look.error}.`; return; }
  const model = look.model, tag = source === 'shared' ? 'shared' : model;
  d.aiCost = (d.aiCost || 0) + look.cost; d.aiMs = look.ms;
  const top = look.violation?.choice, p = look.violation?.p || 0;
  if (top) { d.aiPick = { key: top, p, model, tier: look.tier || '', label: look.label || '', calibrated: look.calibrated }; if (top !== 'none' && VMAP[top] && p >= 0.8 && !d._pick) d.violation = top; }
  // a model that reads text (Qwen, Gemma) is a second opinion on the plate: two readers agreeing confirms it
  const cands = () => [...new Set([d.plate, ...(d.aiCands || []), ...(res?.cands || []), ...(res?.lines || []).filter(l => l.plate && l.plate.length >= 5 && l.plate.length <= 8 && /\d/.test(l.plate) && l.pconf >= 0.5).map(l => l.plate)])].filter(Boolean).slice(0, 5);
  if (look.plate && !d.plateTouched) {
    if (look.plate === d.plate) { d.plateUnsure = false; d.plateAI = Math.max(p, 0.9); d.plateAIModel = tag; }
    else if (d.plate && d.plateUnsure && cands().includes(look.plate)) { d.plate = look.plate; d.plateUnsure = false; d.plateAI = 0.9; d.plateAIModel = tag; if (look.plateState) d.plateState = look.plateState; }
    else if (!d.plate) { d.plate = look.plate; d.plateUnsure = true; d.plateByAI = tag; if (look.plateState) d.plateState = look.plateState; }
    else { d.plateUnsure = true; d.aiAltPlate = look.plate; d.aiAltBy = look.label || ''; }
  }
  // the phone couldn't read the plate confidently: read again inside the box the model found
  if ((!d.plate || d.plateUnsure) && !d.plateTouched && (look.plateVisible ?? 0) >= 0.5 && look.box) {
    const crop = AI.cropBox(canvas, look.box);
    if (crop) {
      const r2 = await ocr.read(await createImageBitmap(crop), { maxSide: 960, refine: true, budgetMs: 3000 }).catch(() => null);
      if (r2?.plate && r2.score >= 3.4 && draft === d) {
        d.aiCands = [r2.plate];
        if (!d.plate) { d.plate = r2.plate; d.plateUnsure = true; if (r2.state) d.plateState = r2.state; }
        else if (r2.plate === d.aiAltPlate) { d.plate = r2.plate; d.plateUnsure = false; d.plateAI = 0.9; d.plateAIModel = tag; d.aiAltPlate = ''; }
      }
    }
  }
  // still unsure: a model chooses which reading the photo actually shows (skipped if a reading model just had its say)
  const readerAnswered = source === 'shared' ? look.tier === 'cloud' && look.calibrated === false : model === 'qwen';
  if (!readerAnswered && d.plate && d.plateUnsure && !d.plateTouched && draft === d) {
    try {
      const v = await AI.pickPlate(aiCfg(source === 'shared' ? 'shared' : model), canvas, cands()); d.aiCost += v.cost || 0;
      if (v.choice && v.choice !== 'none' && v.p >= 0.85 && draft === d && !d.plateTouched) { d.plate = v.choice; d.plateUnsure = false; d.plateAI = v.p; d.plateAIModel = tag; }
      else if (v.choice === 'none' && v.read && v.read !== d.plate) { d.aiAltPlate = v.read; d.aiAltBy = v.label || ''; }
      else if (v.choice === 'none') d.aiPlateDoubt = true;
    } catch (e) { d.aiNote = source === 'shared' ? `${sharedTrouble(e.message)}, so check the plate yourself.` : `AI plate check failed: ${e.message}.`; }
  }
}
const sharedTrouble = e => /limit/.test(e) ? "TattleTale's AI is at its daily limit" : /credit|paid plan|key was rejected/.test(e) ? "TattleTale's AI isn't available right now" : /reach/.test(e) ? "Couldn't reach TattleTale's AI" : /too long/.test(e) ? "TattleTale's AI took too long" : "TattleTale's AI didn't answer";
// the log that makes every report a test case: what each model said, next to what you sent
function logAI(d, look) {
  if (!look || look.error) return;
  d.aiLog = [...(d.aiLog || []), { model: look.tier ? `shared-${look.tier === 'computer' ? 'computer' : look.model}` : look.model, v: look.violation?.choice || '', p: +(look.violation?.p || 0).toFixed(3), plate: look.plate || '', ms: look.ms, cost: look.cost }];
}
function aiLines(r) {
  const out = [], who = (m, tier, label) => tier === 'computer' ? "TattleTale's AI (owner's computer)" : tier === 'cloud' ? `TattleTale's AI (${label || AI.LABEL[m] || 'cloud'})` : AI.LABEL[m] || 'AI';
  if (r._ai) out.push(['warn', aiSource() === 'shared' ? "Asking TattleTale's AI…" : 'AI assist is looking at the photo…']);
  if (r.aiFirst) out.push(['ok', "AI assist is on: when your phone can't tell, TattleTale's AI checks the photo and keeps nothing. Turn it off in About."]);
  if (r.aiNote) out.push(['warn', r.aiNote]);
  if (r.aiPick) {
    const pc = Math.round(100 * r.aiPick.p), v = VMAP[r.aiPick.key], est = r.aiPick.calibrated === false || r.aiPick.model === 'qwen' ? ', its own estimate' : '', w = who(r.aiPick.model, r.aiPick.tier, r.aiPick.label);
    out.push(r.aiPick.key === 'none' ? ['warn', `${w} sees no violation (${pc}% sure${est}). Pick one if it's wrong.`]
      : r.aiPick.p >= 0.8 ? ['ok', `${w}: ${v.label} (${pc}% sure${est})`] : ['warn', `${w}'s best guess is ${v.label.toLowerCase()} (${pc}%${est}), not sure enough to pick it for you.`]);
  }
  if (r.aiAltPlate) out.push(['warn', `${r.aiAltBy ? `TattleTale's AI (${r.aiAltBy})` : who(r.aiPick?.model, r.aiPick?.tier, r.aiPick?.label)} read the plate as ${r.aiAltPlate}. Check which is right.`]);
  if (r.plateByAI) out.push(['warn', `Only ${who(r.plateByAI)} could read the plate. Check it.`]);
  if (r.aiPlateDoubt) out.push(['warn', "AI couldn't match the plate to any reading. Check it."]);
  const other = (r.aiLog || []).slice(1).find(x => x.model !== r.aiPick?.model);
  if (other) out.push(['ok', `Second opinion, ${who(other.model)}: ${other.v === 'none' ? 'no violation' : (VMAP[other.v]?.label || '?').toLowerCase()} (${Math.round(100 * other.p)}%)${other.plate ? `, plate ${other.plate}` : ''}`]);
  if (r.aiCost) out.push(['ok', `AI cost for this photo: $${r.aiCost.toFixed(5)}`]);
  return out;
}
function bindAI() {
  const key = $('#ai-key'), on = $('#ai-on'), st = $('#ai-status'), model = $('#ai-model'), cmp = $('#ai-compare'), lurl = $('#ai-local-url'), ltok = $('#ai-local-token'), blurb = $('#ai-blurb');
  if (!key) return;
  const opt = model.querySelector('option[value=shared]'); if (opt) opt.hidden = opt.disabled = !AI.SHARED;
  const show = (m = '') => {
    const md = aiSource();
    blurb.textContent = AI.SHARED ? "On photos you share or choose, TattleTale's AI steps in when your phone can't tell what's wrong or can't read the plate for sure: it suggests the violation and double-checks the plate. Free, nothing to set up." : 'This copy of the app has no shared AI. You can try models with your own key under Advanced.';
    model.value = md; on.checked = aiEnabled(); cmp.checked = !!settings.aiCompare; lurl.value = settings.localUrl || ''; $('#ai-local').hidden = md !== 'local';
    $('#ai-key-row').hidden = $('#ai-compare-row').hidden = md === 'shared';
    if (settings.aiModel && settings.aiModel !== 'shared') $('#ai-adv').open = true;
    st.textContent = m || (md === 'shared' ? '' : md === 'local' ? (settings.localUrl ? `Using ${settings.localUrl}` : 'Add your server address.') : settings.aiKey ? `OpenRouter key saved on this phone (ends in ${settings.aiKey.slice(-4)}).` : 'No key yet.');
  };
  key.onchange = () => { const v = key.value.trim(); if (v) { settings.aiKey = v; settings.aiOn = true; saveSettings(); key.value = ''; show(); } };
  model.onchange = () => { settings.aiModel = model.value; saveSettings(); show(); };
  cmp.onchange = () => { settings.aiCompare = cmp.checked; saveSettings(); show(); };
  lurl.onchange = () => { settings.localUrl = lurl.value.trim(); saveSettings(); show(); };
  ltok.onchange = () => { const v = ltok.value.trim(); if (v) { settings.localToken = v; ltok.value = ''; saveSettings(); show('Token saved.'); } };
  on.onchange = () => { settings.aiOn = on.checked && aiReady(aiSource()); saveSettings(); show(settings.aiOn || !on.checked ? '' : 'Add a key or server under Advanced first.'); };
  $('#ai-forget').onclick = () => { delete settings.aiKey; delete settings.localToken; settings.aiOn = false; saveSettings(); show('Key and token removed.'); };
  $('#ai-test').onclick = async () => {
    const md = aiSource();
    if (!aiReady(md)) return show('Add a key or server under Advanced first.');
    show('Testing…');
    try { const t = await AI.ping(aiCfg(md)); show(md === 'shared' ? `${t.ok ? 'Works' : 'Not fully working'}: ${t.note}.` : `Works: ${AI.LABEL[md]} answered in ${t.ms} ms (${t.note}), cost $${t.cost.toFixed(6)}.`); }
    catch (e) { show(`Didn't work: ${e.message}.`); }
  };
  show();
}

// ---------- quick pick (photos shared to the app or chosen from the gallery) ----------
const gateOf = r => TTReport.sendGate(r, TTReport.fixOf(r), Date.parse(r.createdAt) || Date.now());
function solidDraft(r) { return !!(r && r.street && r.plate && !r.plateUnsure && !r._ai && r.locSource !== 'signs' && r.timeSource !== 'file' && !r._reading && !r._locating && gateOf(r).ok && !sentBefore(r)); }
const finalMessage = r => r.msgTouched ? TTReport.fixPhotoClaim(r.message, r) : smsBody(r);
function sendDraftNow() {
  const r = draft; if (!r) return;
  r.message = finalMessage(r); recaption(r); noteTruth(r);
  r.status = 'opened'; r.channel = 'sms'; r.sentAt = new Date().toISOString(); store.save(clean(r)); pendingSent = r.id;
  openSms(r.message);
  if (queueSent()) return;
  setTimeout(() => { if (draft === r) draft = null; go('report'); showSentBar(r); }, 300);
}
function quickPick(vkey) {
  const r = draft; if (!r) return;
  r.violation = vkey; r._pick = vkey;
  if (!r.msgTouched) r.message = smsBody(r);
  if (!settings.review && isPhone() && solidDraft(r)) { sendDraftNow(); return; }
  renderResult(); pickFollowUp(true);
}
function pickFollowUp(fromTap) {
  const r = draft; if (!r || !r._pick || r._reading || r._locating || r._ai) return;
  // the tap that picked can still open Messages for a few seconds while the photo finishes reading
  if (!fromTap && !settings.review && isPhone() && solidDraft(r) && navigator.userActivation?.isActive) { sendDraftNow(); return; }
  const issue = document.querySelector('#view-result .checks li.bad, #view-result .checks li.warn');
  (issue || $('#sms-link'))?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('#sms-link')?.classList.add('pulse');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b && draft) quickPick(b.dataset.pick); });
function pickBlock(r) {
  if (!r.fromPhoto) return '';
  const busy = r._reading || r._locating;
  const sug = r.aiPick && r.aiPick.key !== 'none' && r.aiPick.p >= 0.8 ? r.aiPick.key : '';
  const hint = !r._pick ? (sug ? `AI picked ${VMAP[sug].label.toLowerCase()}. Tap it to send, or pick another.` : '') : busy ? 'Reading the photo…' : settings.review ? 'Check the details, then tap Text 311.' : solidDraft(r) ? '' : 'Check the items marked below, then tap Text 311.';
  return `<div class="pick"><div class="pick-h">What is wrong?</div>
      <div class="vgrid">${VIOLATIONS.slice(0, 7).map(v => `<button class="vbtn${r._pick === v.key ? ' on' : !r._pick && sug === v.key ? ' suggest' : ''}" type="button" data-pick="${v.key}">${esc(v.btn)}${!r._pick && sug === v.key ? ' ✓' : ''}</button>`).join('')}</div>
      ${hint ? `<p class="small muted" style="margin:6px 0 0">${esc(hint)}</p>` : ''}</div>`;
}

// ---------- review screen ----------
let draft = null;
function fld(key, label, o = {}) {
  const id = 'r-' + key, v = draft[key] ?? '';
  if (o.options) return `<label class="f" for="${id}">${esc(label)}<select id="${id}" data-r="${key}">${o.options.map(x => { const [val, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(val)}"${String(v) === String(val) ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select></label>`;
  if (o.area) return `<label class="f" for="${id}">${esc(label)}<textarea id="${id}" data-r="${key}">${esc(v)}</textarea></label>`;
  return `<label class="f" for="${id}">${esc(label)}<input id="${id}" data-r="${key}" type="${o.type || 'text'}"${o.type === 'datetime-local' ? ' step="1"' : ''}${o.mono ? ' class="mono"' : ''} value="${esc(v)}" autocomplete="off"></label>`;
}
function checksFor(r) {
  const out = [];
  out.push(r.plate && r.plateAI ? ['ok', `Plate ${r.plate} (${r.plateState}), double-checked by ${AI.LABEL[r.plateAIModel] || 'AI'} (${Math.round(100 * r.plateAI)}%).`] : r.plate && r.plateUnsure ? ['warn', r.plateNote === 'rivals' ? `Plate ${r.plate} (${r.plateState})? There is more than one plate in the picture: check this is the right car.` : r.plateNote === 'small' ? `Plate ${r.plate} (${r.plateState})? It is small in the picture, where a 5 and a B look alike: check every character against the photo. Zooming in or stepping closer lets the reader be sure.` : r.plateNote === 'partial' ? `Plate ${r.plate} (${r.plateState})? The second reader that double-checks plates is still downloading, so check every character against the photo.` : r._stop === 'stale' && !r.plateTouched ? `Plate ${r.plate} (${r.plateState})? It was read before the photo and not again after it: check that the photo shows this plate.` : `Plate ${r.plate} (${r.plateState})? The reader is not sure of it: check every character against the photo.`] : r.plate ? ['ok', `Plate ${r.plate} (${r.plateState}). Check it against the photo.`] : r._reading ? ['warn', 'Reading the plate…'] : ['warn', 'Plate not readable. Type it, or send without it.']);
  const locNote = { photo: " (from the photo's GPS)", current: ' (your current location)', signs: r.gpsBlanked ? " (Android removed the photo's GPS, so this was read from the street signs: check it)" : ' (read from the street signs: check it)' }[r.locSource] || '';
  out.push(r.street ? [r.locSource === 'signs' ? 'warn' : 'ok', `Location: ${where(r)}${locNote}`] : r._locating ? ['warn', 'Finding where you are…'] : ['bad', r.gpsBlanked ? 'Android removed this photo\'s location. Pick it with "Choose photos" (it opens Files, which keeps it), or type the address.' : r.fromPhoto ? 'No location in this photo. Type the address.' : here.denied ? 'Location is off for this site. Type the address, or allow location in your browser settings.' : 'No GPS fix yet. Type the address.']);
  // the location gate: why this one did not go out in one tap
  if (r.street && r.locSource && r.locSource !== 'signs' && !r.locEdited) for (const w of gateOf(r).warn) out.push(['warn', w]);
  const dup = sentBefore(r), prev = dup?.prev, ago = prev && fmtMins((Date.now() - Date.parse(prev.sentAt || prev.createdAt)) / 60e3);
  if (dup && !dup.near) out.push(['warn', `A text about ${r.plate} was opened ${ago} ago${prev.street ? ` (${where(prev)})` : ''}. Send again only if this is a new complaint.`]);
  if (dup?.near) out.push(['warn', `A text about ${prev.plate} was opened ${ago} ago ${dup.by === 'street' ? 'on this street' : `within ${TTReport.DUP_NEAR_M} m of here`}${prev.street ? ` (${where(prev)})` : ''}. This plate, ${r.plate}, is ${TTReport.offWords(dup.edits)} different: the same car read wrong once, or another car? Send only if it is another car.`]);
  out.push(r.photoKept ? ['ok', 'Full-size photo saved on this phone (Save photo in My reports).'] : ['warn', 'Photo not saved on this phone, so the text says "Photo not kept."']);
  if (r.timeSource) out.push(r.timeSource === 'photo' ? ['ok', `Taken ${fmtWhen(r.observedAt)} (from the photo)`] : r.timeSource === 'camera' ? ['ok', `Taken ${fmtWhen(r.observedAt)} (just now, with the phone's camera)`] : ['warn', `No capture time in this photo; using ${fmtWhen(r.observedAt)}. Fix it below if that's wrong.`]);
  out.push(...aiLines(r));
  if (r.violation === 'bike_lane' && r.mapChecked) out.push(r.hasBikeLane ? ['ok', `City map shows a ${r.bikeLane} on this block`] : ['warn', 'The city map shows no bike lane on this block.']);
  return out;
}
// The first line of the check screen: why this report did not go out in one tap, or that nothing is left to check.
// The Text 311 button stays on screen below it (index.html, .sendbar), so the next thing to press is always in reach.
function stopLine(r) {
  if ((r.fromPhoto && !r._pick) || !['draft', 'queued'].includes(r.status)) return '';
  const why = [];
  if (r._reading) why.push('Reading the plate…');
  else if (!r.plate) why.push('No plate read: type it below, or send without it.');
  else if (r.plateUnsure) why.push(r._stop === 'stale' && !r.plateTouched ? 'The plate was not read again after the photo, so it may be the car before: check it against the photo.' : 'The plate is not sure: check it against the photo.');
  // the tap stopped for the plate and the photo's own read settled it: say so, rather than "nothing to fix"
  else if (r._stop && !r.plateTouched) why.push(`${{ none: 'The camera had not read the plate before the tap', unsure: 'The camera was not sure of the plate', stale: 'The plate was not read again after the photo' }[r._stop]}. The photo reads ${r.plate}: check it against the photo.`);
  if (!r.street) why.push(r._locating ? 'Finding the block…' : 'No block: type the address.');
  else if (r.locSource === 'signs') why.push('The block was read from street signs: check it.');
  else if (r.locSource && !r.locEdited) why.push(...gateOf(r).warn);
  const dup = sentBefore(r);
  if (dup && !dup.near) why.push(`A text about ${r.plate} was already opened: send again only for a new complaint.`);
  else if (dup) why.push(`${r.plate} is ${TTReport.offWords(dup.edits)} off ${dup.prev.plate}, texted ${fmtMins((Date.now() - Date.parse(dup.prev.sentAt || dup.prev.createdAt)) / 60e3)} ago ${dup.by === 'street' ? 'on this street' : `within ${TTReport.DUP_NEAR_M} m`}: the same car? Send only if it is another car.`);
  if (r.timeSource === 'file') why.push('The photo has no time in it: check "Seen at".');
  if (r._late) why.push('Messages did not open from that tap: tap Text 311.');
  if (!why.length && settings.review) why.push('"Let me check before texting" is on.');
  if (!why.length) return '<p class="notice ok small" id="why"><b>Not sent yet.</b> The app found nothing to fix: tap Text 311, then press Send in Messages.</p>';
  const addr = !r.street && !r._locating ? ' <button class="btn small" type="button" data-act="addr">Type the address</button>' : '';
  return `<p class="notice ${addr ? 'bad' : 'warn'} small" id="why"><b>Not sent yet.</b> ${esc(why[0])}${why.length > 1 ? ` (${why.length - 1} more below)` : ''}${addr}</p>`;
}
function renderResult() {
  const el = $('#view-result'); if (!draft) { el.innerHTML = ''; return; }
  const r = draft; if (!r.msgTouched) r.message = smsBody(r);
  const active = document.activeElement?.id;
  const box = lastShot?.box && lastShot.canvas ? lastShot.box : null;
  const photo = lastShot?.canvas ? `<div class="photo"><span class="pw"><img src="${lastShot.url || (lastShot.url = lastShot.canvas.toDataURL('image/jpeg', 0.8))}" alt="Your photo">${box ? `<span class="pbox" style="left:${100 * box.x1 / lastShot.canvas.width}%;top:${100 * box.y1 / lastShot.canvas.height}%;width:${100 * (box.x2 - box.x1) / lastShot.canvas.width}%;height:${100 * (box.y2 - box.y1) / lastShot.canvas.height}%"></span>` : ''}</span></div>` : (r.thumb ? `<div class="photo"><span class="pw"><img src="${r.thumb}" alt="Your photo"></span></div>` : '');
  el.innerHTML = `<div class="card">
      <div class="row" style="justify-content:space-between"><h2>Check and send</h2>${qCtx && qCtx.id === r.id ? '' : '<button class="btn small" type="button" data-act="discard">Start over</button>'}</div>
      ${qCtx && qCtx.id === r.id ? `<div class="notice small">Car ${Math.min(qCtx.done + 1, qCtx.total)} of ${qCtx.total} in your photo queue. Nothing is sent until you tap, and you press Send in Messages.<div class="row" style="margin-top:6px"><button class="btn small" type="button" data-q="skip">Skip</button><button class="btn small" type="button" data-q="discard">Discard</button><button class="btn small" type="button" data-q="back">Back to the list</button></div></div>` : ''}
      ${stopLine(r)}
      ${photo}
      ${pickBlock(r)}
      <ul class="checks">${checksFor(r).map(([l, t]) => `<li class="${l}"><span class="i">${l === 'ok' ? '✓' : l === 'warn' ? '!' : '✕'}</span><span>${esc(t)}</span></li>`).join('')}</ul>
      ${lastShot?.canvas ? `<div class="row"><button class="btn small" type="button" data-act="badread"${r._missId ? ' disabled' : ''}>${r._missId ? 'Kept as a bad read' : 'Bad read'}</button><span class="small muted">${r._missId ? 'Type the right plate below so it can be checked later.' : 'Wrong or missing plate? Keep this picture on the phone to test the reader.'}</span></div>` : ''}
      <div id="block-stats" class="small muted"></div>
    </div>
    <div class="sendbar${r.fromPhoto && !r._pick ? ' loose' : ''}"><a class="btn primary big" id="sms-link" href="${esc(smsHref(r.message))}" data-act="sms">Text 311 (you press Send)</a></div>
    <div class="card">
      <div class="row"><button class="btn" type="button" data-act="web">Use the 311 website</button><button class="btn" type="button" data-act="save">Just save it</button></div>
      <p class="tip">Texting goes to 311's text line, 311-692. A live 311 agent answers. They may ask questions, file it and text a 311 number, or point you to the website. The website takes about a minute: the description is copied for you.</p>
    </div>
    <div class="card">
      <h3>Fix anything that's wrong</h3>
      ${fld('violation', 'What is wrong', { options: VIOLATIONS.map(v => [v.key, v.label]) })}
      <div class="grid2">${fld('plate', 'Plate', { mono: true })}${fld('plateState', 'Plate state', { options: STATES })}</div>
      <div class="grid3">${fld('houseNumber', 'House #')}${fld('street', 'Street')}${fld('borough', 'Borough', { options: ['', ...BOROUGHS] })}</div>
      <div class="grid2">${fld('crossFrom', 'Cross street')}${fld('crossTo', 'Other cross street')}</div>
      ${fld('where', 'Spot', { options: [['front', 'Mid-block'], ['intersection', 'At the corner']] })}
      ${fld('observedAt', 'Seen at', { type: 'datetime-local' })}
      ${fld('message', 'Text to 311', { area: true })}
    </div>`;
  if (active && document.getElementById(active)) document.getElementById(active).focus();
  loadBlockStats(r);
}
document.addEventListener('input', e => {
  const k = e.target.dataset?.r; if (!k || !draft) return;
  draft[k] = e.target.value;
  if (k === 'plate') { draft.plate = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); draft.plateTouched = true; draft.plateUnsure = false; draft.plateAI = 0; draft.aiAltPlate = ''; draft.plateByAI = ''; }
  if (['houseNumber', 'street', 'borough', 'crossFrom', 'crossTo', 'where'].includes(k)) draft.locEdited = true;
  if (k === 'message') draft.msgTouched = true; else if (!draft.msgTouched) { draft.message = smsBody(draft); const ta = $('#r-message'); if (ta) ta.value = draft.message; }
  const a = $('#sms-link'); if (a) a.href = smsHref(draft.message);
});
document.addEventListener('change', e => { if (e.target.dataset?.r && draft && e.target.tagName === 'SELECT') renderResult(); });
document.addEventListener('click', async e => {
  const a = e.target.closest('[data-act]'); if (!a || !draft && !['still-plate', 'still-co', 'idle-save', 'idle-discard'].includes(a.dataset.act)) return;
  const act = a.dataset.act;
  if (act === 'addr') { const f = $('#r-street'); f?.scrollIntoView({ block: 'center' }); f?.focus(); return; }
  if (act === 'discard') { if (!store.get(draft.id)) store.delPhoto(draft.id); draft = null; go('report'); }
  if (act === 'badread') {
    // the picture as the reader saw it, what it said, and the camera's settings: kept on this phone only
    const d = draft, src = lastShot?.full || lastShot?.canvas; if (!src) { toast('There is no picture to keep.'); return; }
    a.disabled = true;
    try {
      const c = canvasFrom(src, 4096), blob = await toBlob(c, 0.9);
      const id = await misses.add({ blob, w: c.width, h: c.height, read: d._read || { plate: d.plate || '', via: 'live' }, shown: d.plate || '', truth: d.plateTouched ? d.plate : '', truthState: d.plateState || '', camera: d.camera || null, source: d.fromPhoto ? 'photo' : 'camera', app: 'tt-v16' });
      if (!id) toast(`Bad reads are full (${misses.MAX}). Save them as a .zip in About, then delete them.`);
      else { d._missId = id; toast('Kept on this phone. Type the right plate, then send as usual.'); }
    } catch { toast('Could not keep it: the phone refused to store the picture.'); }
    if (draft === d) { renderResult(); $('#r-plate')?.focus(); }
    return;
  }
  if (act === 'sms') {
    if (!draft.street) { e.preventDefault(); toast('Add the address first.'); $('#r-street')?.focus(); return; }
    const msg = finalMessage(draft);
    if (msg !== draft.message) { draft.message = msg; a.href = smsHref(msg); }
    recaption(draft); noteTruth(draft);
    draft.status = 'opened'; draft.channel = 'sms'; draft.sentAt = new Date().toISOString(); store.save(clean(draft));
    if (window.__curbTest) { e.preventDefault(); window.__curbTest.sms = draft.message; (window.__curbTest.smsLog ||= []).push(draft.message); }
    if (queueSent()) return;
    setTimeout(() => { const r = draft; draft = null; go('report'); showSentBar(r); }, 300);
  }
  if (act === 'web') {
    if (!draft.street) { toast('Add the address first.'); return; }
    recaption(draft);
    noteTruth(draft); const copied = await copyQuiet(webDescription(draft)); draft.status = 'opened'; draft.channel = 'web'; draft.sentAt = new Date().toISOString(); store.save(clean(draft));
    showWebSteps(draft, 'log', copied);
  }
  if (act === 'save') { recaption(draft); noteTruth(draft); draft.status = 'logged'; store.save(clean(draft)); const q = qCtx && qCtx.id === draft.id; draft = null; toast('Saved to My reports'); if (q) queueAdvance('skip'); else go('log'); }
});
// a bad read the rider then corrected: the plate they typed is what the picture really shows
function noteTruth(d) { if (d && d._missId && d.plateTouched && d.plate) misses.setTruth(d._missId, d.plate, d.plateState).catch(() => {}); }
function clean(r) { const { _reading, _noPlate, _locating, _pick, _ai, _res, _read, _missId, _late, _stop, aiFirst, aiAltBy, plateTouched, plateUnsure, fromPhoto, aiCands, aiNote, aiAltPlate, locEdited, ...rest } = r; return rest; }
// the address for 311's address search: a corner, or a house number and street, never "between" (TTReport.where says that)
const webAddress = r => r.where === 'intersection' ? where(r) : `${r.houseNumber ? r.houseNumber + ' ' : ''}${TTReport.streetName(r.street)}, ${titleCase(r.borough)}`;
// the description on the clipboard, quietly: the steps below say whether it worked (copyText's own box would be
// replaced by them at once)
async function copyQuiet(text) { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } }
// In the order the rider does it: save the photo here, open the form, fill it in, come back and say it went.
function showWebSteps(r, back = 'log', copied = true) {
  const v = VMAP[r.violation];
  $('#modal-root').innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="311 website steps"><div class="card">
    <h2>File on the 311 website</h2>
    <p class="small">${copied ? 'The description is copied.' : 'Copy the description first: press and hold it below, then Copy.'}${r.photoKept ? ' Save the photo here first, so the form can attach it, then open the form.' : ''}</p>
    ${copied ? '' : `<textarea id="web-desc" class="small" readonly rows="4" style="width:100%">${esc(webDescription(r))}</textarea>`}
    <div class="row">${r.photoKept ? '<button class="btn" type="button" id="web-photo">1. Save photo</button>' : ''}<a class="btn primary" href="${LINK_311}" target="_blank" rel="noopener" id="open-311">${r.photoKept ? '2. ' : ''}Open 311 form</a></div>
    <p class="small" style="margin:0">On 311's form:</p>
    <ol class="small" style="margin:0;padding-left:20px;display:grid;gap:4px">
      <li>Problem Detail: <b>${esc(v.detail)}</b></li>
      ${r.violation === 'permit' ? '<li>If 311 asks what the car was doing, pick it</li>' : ''}
      <li>Date/Time Observed: use the calendar, ${esc(fmtShort(r.observedAt))}</li>
      <li>Description: paste</li>
      <li>Address: tap the search icon, type <b>${esc(webAddress(r))}</b>, pick the match</li>
      ${r.photoKept ? '<li>Attach the photo you saved</li>' : ''}
      <li>Stay anonymous or add your email to get the result</li>
      <li>Submit, then come back here</li>
    </ol>
    <div class="row"><button class="btn" type="button" id="web-done">I submitted it</button><button class="btn" type="button" id="web-close">Not yet</button></div>
    <p class="small muted" style="margin:0">311's number for it goes in My reports.</p>
  </div></div>`;
  $('#web-photo') && ($('#web-photo').onclick = () => savePhoto(r.id, photoName(r)));
  const close = sent => { if (sent) { const l = store.get(r.id); if (l) store.save(saidSent(l)); } $('#modal-root').innerHTML = ''; draft = null; go(back); };
  $('#web-done').onclick = () => close(true);
  $('#web-close').onclick = () => close(false);
}

// ---------- block stats from NYC Open Data ----------
// The queries and their parsing live in lib/report.js (statsUrl, timingUrl; tested in tools/tests). With `split`,
// one request returns street complaints and those logged at police station houses (geo/station-houses.json) apart.
const statCache = new Map();
let stationList = null;
async function stationHouses() {
  if (stationList) return stationList;
  try { const j = await (await fetch('geo/station-houses.json')).json(); stationList = Array.isArray(j.stations) ? j.stations : []; } catch { return []; }
  return stationList;
}
// the last 12 months, from midnight: a second look the same day asks the same question and is answered from memory
const statsSince = () => toLocalInput(new Date(Date.now() - 365 * 864e5)).slice(0, 10) + 'T00:00:00';
function sodaCached(url, parse) {
  if (statCache.has(url)) return statCache.get(url);
  const p = fetch(url).then(r => { if (!r.ok) throw new Error('stats'); return r.json(); }).then(parse);
  statCache.set(url, p); p.catch(() => statCache.delete(url));
  return p;
}
async function statScope(detail, lat, lon, radius, split) { return { detail, since: statsSince(), lat, lon, radius, stations: split ? await stationHouses() : null }; }
// -> { all, street, station, stations }: stations is how many station houses were in reach of the question
async function sodaStats(detail, lat, lon, radius, split = false) { const o = await statScope(detail, lat, lon, radius, split); return { ...(await sodaCached(TTReport.statsUrl(o), TTReport.parseStats)), stations: TTReport.statsScope(o).stations }; }
async function sodaTiming(detail, lat, lon, radius, split = false) { const o = await statScope(detail, lat, lon, radius, split); return { ...(await sodaCached(TTReport.timingUrl(o), TTReport.parseTiming)), stations: TTReport.statsScope(o).stations }; }
const pct = TTReport.pctText;
function timingHTML(t) {
  const x = t.street;
  return `<div class="stat"><div class="tile"><b>${pct(x.f5, x.n)}%</b><span>closed in under 5 min</span></div><div class="tile"><b>${pct(x.f10, x.n)}%</b><span>under 10 min</span></div><div class="tile"><b>${pct(x.s3, x.n)}%</b><span>3+ hours later</span></div></div>
    ${TTReport.timingSentences(t, t.stations).map(x => `<p class="small">${esc(x)}</p>`).join('')}`;
}
async function loadBlockStats(r) {
  const el = $('#block-stats'); if (!el || r.lat == null) return;
  const v = VMAP[r.violation];
  try {
    const s = (await sodaStats(v.detail, r.lat, r.lon, 150)).all;
    if (!$('#block-stats')) return;
    const t = s.buckets.find(b => b[0] === 'Ticketed')?.[1] || 0;
    el.textContent = s.total ? `Within about a block, the past year: ${s.total.toLocaleString()} "${v.detail}" complaint${s.total > 1 ? 's' : ''}, ${t.toLocaleString()} ticketed.` : `No "${v.detail}" complaints within about a block in the past year. Yours would be the first.`;
  } catch { el.textContent = ''; }
}

// ---------- photos and videos from the phone (keep their time and location) ----------
const IS_ANDROID = /Android/i.test(navigator.userAgent);
// Android's Photo Picker hands web apps a copy with the GPS blanked. The Files picker hands over the original.
async function pickMedia(kind, multiple = false) {
  if (IS_ANDROID && 'showOpenFilePicker' in window) {
    try {
      const types = kind === 'video' ? [{ description: 'Videos', accept: { 'video/*': ['.mp4', '.mov', '.3gp', '.webm'] } }]
        : [{ description: 'Photos', accept: { 'image/*': ['.jpg', '.jpeg', '.heic', '.heif', '.png', '.webp'] } }];
      const hs = await window.showOpenFilePicker({ types, multiple });
      const fs = await Promise.all(hs.map(h => h.getFile()));
      return multiple ? fs : fs[0];
    } catch (e) { if (e && e.name === 'AbortError') return null; }
  }
  const inp = $(kind === 'video' ? '#in-video-any' : '#in-photo');
  // an extra non-media type stops Android Chrome from using the location-stripping Photo Picker
  inp.accept = IS_ANDROID ? `${kind}/*,application/octet-stream` : `${kind}/*`;
  inp.multiple = multiple;
  return new Promise(res => { inp.onchange = () => { const fs = [...inp.files]; inp.value = ''; res(multiple ? fs : (fs[0] || null)); }; inp.click(); });
}
// capture time and place from the photo's own EXIF
async function photoMeta(file) {
  try { return TTQueue.metaFromExif(await exifr.parse(file, { reviveValues: false })); }
  catch { return TTQueue.metaFromExif(null); }
}
// street signs in the photo -> intersection, when the photo has no GPS
let xings = null;
const SUFFIX = /\b(AVENUE|AVE|AV|STREET|STR|ST|PLACE|PL|ROAD|RD|BOULEVARD|BLVD|PARKWAY|PKWY|DRIVE|DR|LANE|LN|COURT|CT|TERRACE|TER|EXPRESSWAY|EXPY|HIGHWAY|HWY|PLAZA|PLZ|SQUARE|SQ)\b/g;
const coreOf = s => String(s).toUpperCase().replace(/(\d+)(ST|ND|RD|TH)\b/g, '$1').replace(SUFFIX, ' ').replace(/[^A-Z0-9]/g, '');
async function placeFromSigns(texts, near) {
  try {
    if (!xings) { const j = await (await fetch('geo/intersections.json')).json(); xings = { n: j.n, core: j.n.map(coreOf), x: j.x }; }
  } catch { return null; }
  const toks = new Set();
  for (const t of texts) {
    const up = String(t).toUpperCase(); const c = coreOf(up); if (c.length >= 2) toks.add(c);
    for (const w of up.split(/[^A-Z0-9]+/)) if (w.length >= 2) toks.add(coreOf(w) || w);
  }
  const T = [...toks].filter(Boolean);
  const hit = new Map(); // name index -> matched?
  const matches = i => {
    if (hit.has(i)) return hit.get(i);
    const core = xings.core[i]; let ok = false;
    if (core && core.length >= 2) {
      if (/\d/.test(core)) ok = T.some(t => t === core);
      else if (core.length >= 4) ok = T.some(t => t.length >= 4 && (t.includes(core) || (core.startsWith(t) && t.length >= core.length - 1)));
      else ok = T.some(t => t === core);
    }
    hit.set(i, ok); return ok;
  };
  let best = null;
  for (const row of xings.x) {
    let score = 0; const names = [];
    for (let k = 3; k < row.length; k++) if (matches(row[k])) { score++; names.push(xings.n[row[k]]); }
    if (score < 2) continue;
    const lat = row[1] / 1e5, lon = row[2] / 1e5;
    const dist = near ? metersBetween(near, { lat, lon }) : 0;
    if (!best || score > best.score || (score === best.score && dist < best.dist)) best = { score, names, lat, lon, dist, boro: row[0] };
  }
  return best;
}
// via 'camera': taken a moment ago with the phone's own camera app (the "Phone camera" button), so it is now and here
// even when the camera app wrote no time or place into the file.
async function fromGallery(file, via) {
  if (!file) return;
  if (/^video\//.test(file.type)) { go('idling'); startIdling(file); return; }
  const meta = await photoMeta(file), justNow = via === 'camera';
  let gps = meta.lat != null ? { lat: meta.lat, lon: meta.lon, src: 'photo', acc: meta.acc, ts: 0 } : null;
  // a photo taken a moment ago: where the phone is now (a fix under a minute old) beats the place the camera app
  // wrote into the file, which can be its last known one
  if (justNow && here.lat != null && Date.now() - here.ts < 60000) gps = { lat: here.lat, lon: here.lon, src: 'current', acc: here.acc, ts: here.ts };
  const when = meta.when || toLocalInput(new Date(justNow ? Date.now() : file.lastModified || Date.now()));
  const fresh = justNow || (!!meta.when && Date.now() - fromLocalInput(meta.when) < 15 * 60 * 1000); // only trust the photo's own clock
  if (!gps && fresh && here.lat != null && Date.now() - here.ts < 60000) gps = { lat: here.lat, lon: here.lon, src: 'current', acc: here.acc, ts: here.ts };
  const place = gps ? await reverseGeocode(gps.lat, gps.lon) : null;
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) { toast('Could not open that photo.'); return; }
  const c = canvasFrom(bmp, 2400);
  lastShot = { canvas: c, box: null, full: bmp };
  draft = newReport('bike_lane', { place, lat: gps?.lat, lon: gps?.lon, observedAt: when, thumb: canvasFrom(c, 360).toDataURL('image/jpeg', 0.7), fix: gps ? { acc: gps.acc, ts: gps.ts, source: gps.src } : null });
  draft.timeSource = meta.when ? 'photo' : justNow ? 'camera' : 'file';
  draft.locSource = gps ? gps.src : '';
  if (justNow) draft.camera = { source: 'phone camera', photo: `${bmp.width}x${bmp.height}` };
  keepPhoto(draft, c).then(ok => { if (ok && draft && !draft.msgTouched) { draft.message = smsBody(draft); renderResult(); } });
  draft.gpsBlanked = meta.gpsBlanked;
  draft.fromPhoto = true;
  const d = draft;
  if (!gps && fresh) {
    // taken in the last 15 minutes: you are probably still there
    d._locating = true;
    hereNow().then(async p => {
      if (draft !== d) return;
      const pl = p && (!d.street || d.locSource === 'signs') ? await reverseGeocode(p.lat, p.lon) : null;
      if (draft !== d) return;
      if (pl) Object.assign(d, placeFields(pl), { lat: p.lat, lon: p.lon }, fixFields({ acc: p.acc, ts: p.ts, source: 'current' }, pl));
      d._locating = false;
      if (!d.msgTouched) d.message = smsBody(d);
      renderResult(); pickFollowUp(false);
    });
  }
  go('result'); readShot(bmp);
}

// ---------- photo queue: ride now, report later ----------
// Several photos from the picker (or shared to the app) become queued drafts, one car each. Nothing is sent here:
// each car's text opens only from its own tap on the review screen, and you press Send in Messages.
let qCtx = null;            // the walk-through: { id, total, done, skipped:Set, awaiting }
let qRun = null;            // while photos are being read: { i, n }
const queued = () => TTQueue.queuedOf(store.all());
function openPicked(files, via) {
  const imgs = files.filter(f => !/^video\//.test(f.type));
  if (files.length === 1 || imgs.length <= 1) return fromGallery(imgs[0] || files[0], via);
  queueFiles(imgs);
}
// one photo -> a queued draft (the same reads as fromGallery, minus the live-screen steps)
async function prepareQueued(file) {
  const meta = await photoMeta(file);
  let gps = meta.lat != null ? { lat: meta.lat, lon: meta.lon, src: 'photo', acc: meta.acc, ts: 0 } : null;
  const when = meta.when || toLocalInput(new Date(file.lastModified || Date.now()));
  const fresh = !!meta.when && Date.now() - fromLocalInput(meta.when) < 15 * 60 * 1000;
  if (!gps && fresh && here.lat != null && Date.now() - here.ts < 60000) gps = { lat: here.lat, lon: here.lon, src: 'current', acc: here.acc, ts: here.ts };
  const place = gps ? await reverseGeocode(gps.lat, gps.lon) : null;
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) return null;
  const c = canvasFrom(bmp, 2400);
  const r = newReport('bike_lane', { place, lat: gps?.lat, lon: gps?.lon, observedAt: when, thumb: canvasFrom(c, 360).toDataURL('image/jpeg', 0.7), fix: gps ? { acc: gps.acc, ts: gps.ts, source: gps.src } : null });
  r.timeSource = meta.when ? 'photo' : 'file'; r.locSource = gps ? gps.src : ''; r.gpsBlanked = meta.gpsBlanked; r.fromPhoto = true; r.status = 'queued';
  const test = window.__curbTest?.readPlate; // tests name the plate: the fixture images are test patterns, not cars
  if (test) { const p = test(file); if (p) r.plate = p; }
  else {
    try { const res = await ocr.read(await createImageBitmap(bmp), { maxSide: 1600, zoom: true }); if (res.plate && res.score >= 3.4) { r.plate = res.plate; r.plateUnsure = !TTReport.plateSureAlone(res); if (res.rivals) r.plateNote = 'rivals'; if (res.state) r.plateState = res.state; } } catch {}
  }
  return { r, canvas: c };
}
async function queueFiles(files) {
  if (qRun) { toast('Still reading the last photos.'); return; }
  const list = [...files].sort((a, b) => (a.lastModified || 0) - (b.lastModified || 0)); // earliest first: later shots of a car become its re-checks
  qCtx = null; qRun = { i: 0, n: list.length }; go('queue'); renderQueue();
  const out = await TTQueue.ingest(list, {
    prepare: prepareQueued,
    list: queued,
    progress: (i, n) => { if (qRun) { qRun.i = i; qRun.n = n; } if (currentView === 'queue') renderQueue(); },
    add: async ({ r, canvas }) => { await keepPhoto(r, canvas); await store.save(r); },
    merge: async (base, { r, canvas }) => {
      const b = store.get(base.id), n = (b.rechecks || []).length + 1, key = `${b.id}#k${n}`;
      const kept = await keepPhoto({ ...b, plate: r.plate || b.plate, observedAt: r.observedAt }, canvas, key);
      b.rechecks = [...(b.rechecks || []), TTQueue.recheckOf(b, r, kept ? key : '', canvasFrom(canvas, 240).toDataURL('image/jpeg', 0.6))];
      await store.save(b);
    },
  });
  qRun = null; if (window.__curbTest) window.__curbTest.queue = out;
  if (!out.added.length && !out.merged.length) toast('Could not open those photos.');
  if (currentView === 'queue') renderQueue();
  updateQueueNav();
}
function updateQueueNav() { const n = queued().length, a = $('#nav-queue'); a.hidden = !n && !qRun; a.textContent = n ? `Queue (${n})` : 'Queue'; }
function renderQueue() {
  const el = $('#view-queue'), items = queued(), car = qCtx && qCtx.awaiting && store.get(qCtx.awaiting);
  el.innerHTML = `<div class="card"><h2>Photo queue (${items.length})</h2>
    ${qRun ? `<p class="notice small" role="status">Reading photo ${Math.min(qRun.i + 1, qRun.n)} of ${qRun.n}…</p>` : ''}
    ${car ? `<p class="notice small" role="status">Messages opened for ${esc(car.plate || 'the car')}. Press Send there, then come back: the next car opens here. Nothing was sent by this app.</p>` : ''}
    ${!items.length && !qRun ? '<p>Nothing waiting. Choose several photos on the Report page to queue them.</p>' : ''}
    <div class="list">${items.map((r, i) => {
      const stops = TTQueue.stopsFor(r), more = (r.rechecks || []).length;
      return `<div class="item q"><div class="qhead"><img src="${r.thumb}" alt="">
        <div><div><b class="mono">${esc(r.plate || 'No plate read')}</b> · ${esc(r.street ? where(r) : 'No address yet')}</div>
        <div class="small muted">${esc(fmtWhen(r.observedAt))}${more ? ` · +${more} later photo${more > 1 ? 's' : ''}` : ''}</div>
        <div class="small ${stops.length ? 'muted' : ''}">${stops.length ? esc(stops[0]) + (stops.length > 1 ? ` (+${stops.length - 1})` : '') : 'Ready: one tap opens the text'}</div></div></div>
        <div class="row"><button class="btn small${i === 0 ? ' primary' : ''}" type="button" data-q="open" data-id="${esc(r.id)}">Review</button><button class="btn small" type="button" data-q="drop" data-id="${esc(r.id)}">Discard</button></div></div>`;
    }).join('')}</div>
    <div class="row"><button class="btn primary" type="button" data-q="start"${items.length ? '' : ' disabled'}>Review first car</button><button class="btn" type="button" data-q="add">Add photos</button></div>
    <p class="tip">Each car gets its own text and its own Send. Photos of one plate within 10 minutes and 50 m become one report, with the later photos kept as re-checks.</p></div>`;
}
// open one queued draft on the usual check-and-send screen
function openQueued(id) {
  const r = store.get(id); if (!r) { renderQueue(); return; }
  if (!qCtx) qCtx = { id, total: queued().length, done: 0, skipped: new Set(), awaiting: null };
  qCtx.id = id; qCtx.awaiting = null;
  delete r._pick; r.fromPhoto = true; draft = r; lastShot = null; go('result');
}
function nextQueued() {
  const left = queued().filter(r => !(qCtx && qCtx.skipped.has(r.id)) && (!qCtx || r.id !== qCtx.id));
  if (left.length) { openQueued(left[0].id); return; }
  const skipped = qCtx && qCtx.skipped.size; qCtx = null; draft = null;
  toast(skipped ? 'End of the queue. Skipped cars stay in it.' : 'Queue done.'); go(queued().length ? 'queue' : 'log');
}
function queueAdvance(kind) { // 'skip' | 'drop' | 'sent'
  if (!qCtx) return;
  const id = qCtx.id; qCtx.done++;
  if (kind === 'skip') qCtx.skipped.add(id);
  if (kind === 'drop') { store.remove(id); draft = null; }
  if (kind === 'sent') { qCtx.awaiting = id; draft = null; go('queue'); renderQueue(); return; } // the next car waits for the page to come back
  nextQueued();
}
// a text was opened for the draft on screen; leaves it to the user to press Send, then to return here
function queueSent() { if (qCtx && draft && draft.id === qCtx.id) { queueAdvance('sent'); return true; } return false; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && qCtx && qCtx.awaiting) { qCtx.awaiting = null; nextQueued(); } });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-q]'); if (!b) return;
  const k = b.dataset.q, id = b.dataset.id;
  if (k === 'start') { qCtx = null; const first = queued()[0]; if (first) openQueued(first.id); }
  if (k === 'open') { qCtx = null; openQueued(id); }
  if (k === 'drop') { store.remove(id); toast('Discarded'); renderQueue(); updateQueueNav(); }
  if (k === 'add') $('#btn-pick').click();
  if (k === 'skip') queueAdvance('skip');
  if (k === 'discard') queueAdvance('drop');
  if (k === 'back') { qCtx = null; draft = null; go('queue'); }
});

// ---------- idling (DEP reward) ----------
let idle = null;
function renderIdling() {
  const el = $('#view-idling');
  if (!idle) {
    el.innerHTML = `<div class="card">
      <h2>Idling truck or bus: DEP reward</h2>
      <p class="small">If a truck or bus idles more than 3 minutes (1 minute next to a school or park), DEP fines the owner and pays you 25% of the fine when it is upheld. DEP needs a date- and time-stamped video that shows the plate, the company name on the truck, and the exhaust or engine sound.</p>
      <ol class="small" style="margin:0;padding-left:20px;display:grid;gap:4px">
        <li>Record with a timestamp camera app (DEP names Timestamp Camera Enterprise, free) for at least 3:04, starting at the plate and ending at the company name.</li>
        <li>Choose the video here. TattleTale checks it against DEP's rules, reads the plate and company, and makes the two stills DEP asks for.</li>
        <li>Paste the fields into DEP's form and upload the video and stills.</li>
      </ol>
      <button class="btn primary big" type="button" id="btn-pick-video">Choose idling video</button>
      <p class="tip">On Android this opens Files so the video keeps its time and location. Pick it from DCIM, Camera, or your timestamp app's folder.</p>
    </div>`;
    $('#btn-pick-video').onclick = async () => { const f = await pickMedia('video'); if (f) startIdling(f); };
    return;
  }
  const f = idle;
  const need = f.nearSchool ? 64 : 184, len = f.duration;
  const checks = [];
  checks.push(len == null ? ['warn', 'Could not read the video length'] : len >= need ? ['ok', `Video is ${fmtDur(len)}; DEP needs at least ${fmtDur(need)}`] : ['bad', `Video is ${fmtDur(len)}; DEP needs at least ${fmtDur(need)}`]);
  checks.push(f.plate ? ['ok', `Plate ${f.plate} (${f.plateState})`] : ['bad', 'DEP rejects complaints without a readable plate']);
  checks.push(f.company ? ['ok', `Company name: ${f.company}`] : ['bad', 'DEP needs the company name readable on the vehicle. Type it if the reader missed it.']);
  checks.push(f.stamp ? ['ok', `Timestamp on the video: "${f.stamp}"`] : ['warn', 'No date/time stamp found in the frames. DEP requires one burned into the video.']);
  checks.push(f.exhaust || f.audible ? ['ok', 'You confirmed exhaust or engine sound'] : ['bad', 'Confirm the exhaust is visible or the engine is audible from the front']);
  checks.push(f.noExempt ? ['ok', 'No lift gate, refrigeration or work equipment running'] : ['warn', 'Confirm no lift gate, refrigeration unit or work equipment was running']);
  const from = fromLocalInput(f.dateFrom); if (from) { const days = (Date.now() - from) / 864e5; checks.push(days > 90 ? ['bad', 'Older than 90 days. DEP may reject it.'] : ['ok', `Recorded ${Math.max(0, Math.floor(days))} days ago (limit 90)`]); }
  checks.push(f.street ? ['ok', `Location: ${where(f)}`] : ['bad', f.locNote || 'No location yet. Type the address.']);
  const blockers = checks.filter(c => c[0] === 'bad').length;
  const yn = b => b ? 'Yes' : 'No';
  const input = (k, label, o = {}) => `<label class="f" for="i-${k}">${esc(label)}${o.options ? `<select id="i-${k}" data-i="${k}">${o.options.map(x => `<option${String(f[k]) === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>` : o.area ? `<textarea id="i-${k}" data-i="${k}">${esc(f[k])}</textarea>` : `<input id="i-${k}" data-i="${k}" type="${o.type || 'text'}"${o.type === 'datetime-local' ? ' step="1"' : ''} value="${esc(f[k])}"${o.mono ? ' class="mono"' : ''} autocomplete="off">`}</label>`;
  const cb = (k, label) => `<label class="cb" for="i-${k}"><input type="checkbox" id="i-${k}" data-i="${k}"${f[k] ? ' checked' : ''}><span>${esc(label)}</span></label>`;
  f.description = f.descTouched ? f.description : idleDescription(f);
  const rows = [['Bus/van with 15 passengers or less?', yn(f.vehicleType === 'BUS' && f.smallBus)], ['Loading or unloading passengers?', 'No'], ['Process activity (reefer, lift gate, mixer)?', yn(!f.noExempt)], ['Private vehicle?', 'No'],
    ['Company name', f.company], ['Company house number', f.coHouse], ['Company street', f.coStreet], ['Company city', f.coCity], ['Company state', f.coState], ['Company ZIP', f.coZip],
    ['Occurrence date from', f.dateFrom ? `${fmtDate(f.dateFrom)} ${fmtTime(f.dateFrom)}` : ''], ['Occurrence date to', f.dateTo ? `${fmtDate(f.dateTo)} ${fmtTime(f.dateTo)}` : ''], ['Location type', f.where === 'intersection' ? 'Intersection' : 'In front of'],
    ['House number', f.where === 'intersection' ? '' : f.houseNumber], ['Street name', titleCase(f.street)], ['Borough', f.borough], ['Vehicle type', f.vehicleType], ['License plate', f.plate], ['License state', f.plateState], ['In front of school', yn(f.nearSchool)], ['Description', f.description]];
  el.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h2>Idling report</h2><button class="btn small" type="button" data-act="idle-discard">Start over</button></div>
      ${f.frames?.length ? `<div class="thumbs">${f.frames.map((fr, i) => `<img src="${fr.url}" alt="Frame ${i + 1} at ${fmtDur(fr.t)}">`).join('')}</div>` : ''}
      ${f.busy ? `<p class="small">${esc(f.busy)}</p><div class="progress"><span style="width:${f.pct || 0}%"></span></div>` : ''}
      ${blockers ? `<div class="notice bad">${blockers} thing${blockers > 1 ? 's' : ''} DEP would likely reject this for.</div>` : '<div class="notice ok">Meets DEP\'s requirements as far as the app can tell. Watch the video once before you swear to it.</div>'}
      <ul class="checks">${checks.map(([l, t]) => `<li class="${l}"><span class="i">${l === 'ok' ? '✓' : l === 'warn' ? '!' : '✕'}</span><span>${esc(t)}</span></li>`).join('')}</ul>
      ${cb('exhaust', 'Exhaust is visible in the video')}${cb('audible', 'Engine is clearly audible, recorded from the front')}${cb('noExempt', 'No lift gate, refrigeration unit or work equipment was running')}${cb('nearSchool', 'Next to a school (pre-K to 12) or park: 1-minute limit')}
    </div>
    <div class="card">
      <div class="grid2">${input('plate', 'Plate (required)', { mono: true })}${input('plateState', 'Plate state', { options: STATES })}</div>
      ${input('vehicleType', 'Vehicle type', { options: ['TRUCK', 'BUS', 'VAN'] })}
      ${input('company', 'Company name on the vehicle')}
      <div class="grid3">${input('coHouse', 'Co. house #')}${input('coStreet', 'Co. street')}${input('coCity', 'Co. city')}</div>
      <div class="grid2">${input('coState', 'Co. state', { options: STATES })}${input('coZip', 'Co. ZIP')}</div>
      ${input('dateFrom', 'Idling from', { type: 'datetime-local' })}${input('dateTo', 'Idling to', { type: 'datetime-local' })}
      <div class="grid3">${input('houseNumber', 'House #')}${input('street', 'Street')}${input('borough', 'Borough', { options: ['', ...BOROUGHS] })}</div>
      ${input('description', 'Describe the complaint', { area: true })}
    </div>
    <div class="card"><h3>Stills for DEP</h3>
      <label class="f" for="i-plateFrame">Plate still<select id="i-plateFrame" data-frame="plateFrame">${(f.frames || []).map((fr, i) => `<option value="${i}"${i === f.plateFrame ? ' selected' : ''}>Frame ${i + 1} at ${fmtDur(fr.t)}</option>`).join('')}</select></label>
      <label class="f" for="i-coFrame">Company still<select id="i-coFrame" data-frame="coFrame">${(f.frames || []).map((fr, i) => `<option value="${i}"${i === f.coFrame ? ' selected' : ''}>Frame ${i + 1} at ${fmtDur(fr.t)}</option>`).join('')}</select></label>
      <div class="row"><button class="btn" type="button" data-act="still-plate">Save plate still</button><button class="btn" type="button" data-act="still-co">Save company still</button></div>
    </div>
    <div class="card"><h3>DEP form fields</h3>
      <div class="fields">${rows.map(([k, v]) => `<div class="fr"><div><div class="k">${esc(k)}</div><div class="v">${esc(v || '(blank)')}</div></div>${v ? `<button class="btn small" type="button" data-copy="${esc(v)}">Copy</button>` : ''}</div>`).join('')}</div>
      <div class="row"><a class="btn primary" href="${LINK_DEP}" target="_blank" rel="noopener">Open DEP system</a><button class="btn" type="button" data-act="idle-save">Save to My reports</button></div>
      <p class="tip">You sign in to DEP, upload the video and the two stills, and tick the sworn statement yourself. A summons that is upheld and paid earns 25% of the fine; track it on <a href="${LINK_OATH}" target="_blank" rel="noopener">OATH's ticket finder</a>.</p>
    </div>`;
}
function idleDescription(f) {
  const parts = [`${f.company ? f.company + ' ' : ''}${f.vehicleType.toLowerCase()}, plate ${f.plate || '[plate]'} (${f.plateState}), idled at ${where(f) || '[location]'} from ${fmtTime(f.dateFrom) || '[start]'} to ${fmtTime(f.dateTo) || '[end]'} on ${fmtDate(f.dateFrom) || '[date]'}, recorded continuously on video.`];
  const ev = []; if (f.exhaust) ev.push('exhaust is visible'); if (f.audible) ev.push('the engine is audible, recorded from the front');
  if (ev.length) parts.push(`In the video ${ev.join(' and ')}.`);
  if (f.noExempt) parts.push('No lift gate, refrigeration unit or work equipment was operating.');
  if (f.nearSchool) parts.push('The vehicle was next to a school or park, shown in the video with its signage.');
  return parts.join(' ');
}
function loadVideo(file) { return new Promise((ok, no) => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file); v.onloadedmetadata = () => ok(v); v.onerror = () => no(new Error('This phone cannot open that video here.')); }); }
function seek(v, t) { return new Promise(ok => { const done = () => { v.removeEventListener('seeked', done); ok(); }; v.addEventListener('seeked', done); v.currentTime = Math.max(0, Math.min(t, v.duration - 0.05)); }); }
function parseStamp(text) {
  const t = text.replace(/\s+/g, ' ');
  let m = t.match(/(20\d{2})[\/.\-](\d{1,2})[\/.\-](\d{1,2}).{0,6}?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
  let y, mo, d, h, mi, s, ap;
  if (m) [, y, mo, d, h, mi, s, ap] = m;
  else if ((m = t.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](20\d{2}|\d{2}).{0,6}?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i))) [, mo, d, y, h, mi, s, ap] = m;
  else if ((m = t.match(/(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\.?\s*(\d{1,2}),?\s*(20\d{2}).{0,6}?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i))) { mo = 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'.indexOf(m[1].toUpperCase().slice(0, 3)) / 3 + 1; [, , d, y, h, mi, s, ap] = m; }
  else return null;
  y = +y; if (y < 100) y += 2000; h = +h; if (ap) { ap = ap.toUpperCase(); if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0; }
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || h > 23 || +mi > 59) return null;
  const p2 = n => String(n).padStart(2, '0');
  return { text: m[0], value: `${y}-${p2(mo)}-${p2(d)}T${p2(h)}:${p2(mi)}:${p2(s || 0)}` };
}
async function startIdling(file) {
  if (!file) return;
  idle = { kind: 'idling', id: uid(), createdAt: new Date().toISOString(), file, frames: [], plate: '', plateState: 'NY', vehicleType: 'TRUCK', company: '', coHouse: '', coStreet: '', coCity: '', coState: 'NY', coZip: '', dateFrom: '', dateTo: '', where: 'front', houseNumber: '', street: '', borough: '', crossFrom: '', crossTo: '', zip: '', nearSchool: false, exhaust: false, audible: false, noExempt: false, description: '', descTouched: false, busy: 'Reading the video…', pct: 5, stamp: '', usdot: '' };
  renderIdling();
  let meta = {}; try { meta = await readMp4Meta(file); } catch {}
  let v; try { v = await loadVideo(file); } catch (e) { idle.busy = e.message; renderIdling(); return; }
  idle.video = v; idle.duration = isFinite(v.duration) ? v.duration : meta.durationSec;
  const start = meta.created || (file.lastModified ? new Date(file.lastModified - (idle.duration || 0) * 1000) : null);
  if (start) { idle.dateFrom = toLocalInput(start); idle.dateTo = toLocalInput(new Date(start.getTime() + (idle.duration || 0) * 1000)); }
  if (!meta.lat && meta.locationBlanked) idle.locNote = 'Android removed this video\'s location. Pick it with "Choose idling video" (it opens Files, which keeps it), or type the address.';
  if (meta.lat) { const p = await reverseGeocode(meta.lat, meta.lon); if (p) Object.assign(idle, { houseNumber: p.houseNumber || '', street: p.street, borough: p.borough, zip: p.zip, crossFrom: p.crossFrom, crossTo: p.crossTo, lat: meta.lat, lon: meta.lon }); }
  const n = 8, D = v.duration, votes = {}, coCands = {}; let bestPlate = { s: -1, i: 0 }, bestCo = { s: -1, i: 0 };
  for (let i = 0; i < n; i++) {
    const t = i === n - 1 ? Math.max(0, D - 0.4) : D * i / (n - 1);
    await seek(v, t);
    const c = canvasFrom(v, 1600);
    idle.frames.push({ t, url: c.toDataURL('image/jpeg', 0.6) });
    idle.busy = `Reading frame ${i + 1} of ${n}…`; idle.pct = 10 + 85 * i / n; renderIdling();
    try {
      const r = await ocr.read(await createImageBitmap(c), { maxSide: 1600, maxLines: 30 });
      if (r.plate && r.score >= 3) { votes[r.plate] = (votes[r.plate] || 0) + r.score; if (r.score > bestPlate.s) bestPlate = { s: r.score, i, state: r.state }; }
      const joined = r.lines.map(l => l.text).join(' ');
      if (i === 0 || i === n - 1) { const st = parseStamp(joined); if (st) { if (i === 0) { idle.dateFrom = st.value; idle.stamp = st.text.trim(); } else idle.dateTo = st.value; } }
      const dot = joined.match(/U\.?\s?S\.?\s?D\.?\s?O\.?\s?T\.?\s*(?:NO\.?|#)?\s*(\d{5,8})/i); if (dot) idle.usdot = dot[1];
      for (const l of (r.rows || r.lines)) {
        const txt = l.text.trim(); const letters = (txt.match(/[A-Za-z]/g) || []).length;
        if (letters < 4 || (r.plate && txt.replace(/[^A-Z0-9]/gi, '').toUpperCase() === r.plate) || /NEW ?YORK|EMPIRE|JERSEY|STATE|USDOT|U\.S\.|DOT|\d{1,2}:\d{2}/i.test(txt)) continue;
        const key = txt.toUpperCase(); const s = l.h * l.conf; coCands[key] = (coCands[key] || 0) + s;
        if (s > bestCo.s) bestCo = { s, i };
      }
    } catch {}
  }
  const pl = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  if (pl) { idle.plate = pl[0]; idle.plateState = bestPlate.state || 'NY'; }
  const co = Object.entries(coCands).sort((a, b) => b[1] - a[1])[0];
  if (co) idle.company = co[0];
  idle.plateFrame = bestPlate.s >= 0 ? bestPlate.i : 0; idle.coFrame = bestCo.s >= 0 ? bestCo.i : Math.floor(n / 2);
  if (!idle.street && here.place && Date.now() - (file.lastModified || 0) < 30 * 60 * 1000) Object.assign(idle, { houseNumber: here.place.houseNumber || '', street: here.place.street, borough: here.place.borough, zip: here.place.zip, crossFrom: here.place.crossFrom, crossTo: here.place.crossTo, lat: here.lat, lon: here.lon });
  idle.busy = ''; renderIdling();
}
document.addEventListener('input', e => {
  const k = e.target.dataset?.i; if (!k || !idle) return;
  idle[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (k === 'plate') idle.plate = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (k === 'description') idle.descTouched = true;
});
document.addEventListener('change', e => {
  if (!idle) return;
  if (e.target.dataset?.frame) { idle[e.target.dataset.frame] = +e.target.value; return; }
  if (e.target.dataset?.i && e.target.dataset.i !== 'description') renderIdling();
});
document.addEventListener('click', async e => {
  const c = e.target.closest('[data-copy]'); if (c) { copyText(c.dataset.copy); return; }
  const a = e.target.closest('[data-act]'); if (!a || !idle) return;
  const act = a.dataset.act;
  if (act === 'idle-discard') { idle = null; renderIdling(); }
  if (act === 'still-plate' || act === 'still-co') {
    const i = act === 'still-plate' ? idle.plateFrame : idle.coFrame, fr = idle.frames[i]; if (!fr || !idle.video) return;
    a.disabled = true; await seek(idle.video, fr.t); const blob = await toBlob(canvasFrom(idle.video, 4096), 0.92); a.disabled = false;
    download(blob, `${act === 'still-plate' ? 'plate' : 'company'}-${idle.plate || 'vehicle'}.jpg`);
  }
  if (act === 'idle-save') {
    const { file, video: _v, frames, busy, pct, ...rest } = idle;
    store.save({ ...rest, violation: 'idling', status: 'logged', outcome: 'Waiting', observedAt: idle.dateFrom, thumb: frames?.[idle.plateFrame]?.url || '', ref: '' });
    toast('Saved to My reports'); idle = null; go('log');
  }
});

// ---------- my reports ----------
let openId = null;
function renderLog() {
  const el = $('#view-log'), list = store.all();
  el.innerHTML = `<div class="row" style="justify-content:space-between"><h2>My reports (${list.length})</h2><button class="btn small" type="button" id="csv"${list.length ? '' : ' disabled'}>Download CSV</button></div>
    ${list.length ? '' : '<div class="card"><p>Nothing yet. Each report you text or file is saved here, on this phone only, with its 311 number and what happened.</p></div>'}
    ${FU.missing ? '<div class="notice warn small" id="fu-missing">The "After 311" part of the app did not load this time, so nothing is looked up in the city\'s data. Your reports are all here. Reload when you have a connection.</div>' : ''}
    ${FU.summaryHTML(list)}
    <div class="list">${list.map(r => {
      const v = r.kind === 'idling' ? 'Idling truck (DEP)' : (VMAP[r.violation]?.label || 'Report');
      const st = { opened: r.channel === 'web' ? '311 website opened, not confirmed' : 'Text opened, not confirmed sent', texted: 'Texted 311', web: 'Filed on 311 website', logged: 'Saved only', draft: 'Draft', queued: 'In the photo queue, not reported' }[r.status] || r.status;
      const out = TTReport.labelOf(r.outcome || 'Waiting'), cls = /Ticketed|Summons|Upheld|Reward/.test(out) ? 'ok' : /no criminal violation|no action|Rejected|Dismissed/.test(out) ? 'bad' : 'warn';
      return `<button class="item" type="button" data-open="${esc(r.id)}">${r.thumb ? `<img src="${r.thumb}" alt="">` : '<span class="ph"></span>'}<span><span class="t">${esc(v)}</span><br><span class="s">${esc([r.plate && `${r.plate} ${r.plateState}`, fmtWhen(r.observedAt)].filter(Boolean).join(' · '))}</span><br><span class="s">${esc(where(r))}</span><span class="chips" style="margin-top:4px"><span class="chip">${esc(st)}</span><span class="chip ${cls}">${esc(out)}</span>${FU.chipHTML(r)}${r.ref ? `<span class="chip mono">${esc(r.ref)}</span>` : ''}</span></span></button>` + (openId === r.id ? editorHTML(r) : '');
    }).join('')}</div>`;
  $('#csv') && ($('#csv').onclick = () => download(new Blob([TTReport.toCSV(list)], { type: 'text/csv' }), `tattletale-${new Date().toISOString().slice(0, 10)}.csv`));
  FU.afterLog(openId); // the city look-ups that are due, and the open report's context from the city's data
}
// "Check status on 311" only for a report with a 311 number to check; without one the After 311 block says what to do
function editorHTML(r) {
  const outs = r.kind === 'idling' ? IDLE_OUTCOMES : OUTCOMES;
  return `<div class="card">
    <div class="grid2"><label class="f" for="e-ref">${r.kind === 'idling' ? 'DEP complaint #' : '311 number'}<input id="e-ref" class="mono" value="${esc(r.ref || '')}"${r.kind === 'idling' ? '' : ' placeholder="311-12345678"'} autocomplete="off"></label>
    <label class="f" for="e-out">What happened<select id="e-out">${outs.map(o => `<option${TTReport.labelOf(r.outcome || 'Waiting') === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label></div>
    <label class="f" for="e-notes">Notes${r.kind === 'idling' ? ' (summons #, reward amount)' : ''}<input id="e-notes" value="${esc(r.notes || '')}"></label>
    ${r.status === 'opened' ? `<div class="notice warn small">${r.channel === 'web' ? 'The 311 website was opened' : 'Messages was opened'} ${esc(fmtClock(new Date(r.sentAt || r.createdAt)))}, but the app can't see whether you pressed ${r.channel === 'web' ? 'Submit' : 'Send'}. Paste the 311 number, or tap "I sent it" or "I didn't send it".</div>` : ''}
    ${FU.panelHTML(r)}
    <div class="row"><button class="btn primary small" type="button" data-log="save" data-id="${esc(r.id)}">Save</button>${r.status === 'opened' ? `<button class="btn small" type="button" data-log="sent" data-id="${esc(r.id)}">I sent it</button><button class="btn small" type="button" data-log="unsent" data-id="${esc(r.id)}">I didn't send it</button>` : ''}${r.photoKept ? `<button class="btn small" type="button" data-log="photo" data-id="${esc(r.id)}">Save photo</button>` : ''}${r.kind !== 'idling' ? `<button class="btn small" type="button" data-log="resend" data-id="${esc(r.id)}">Edit and resend</button>` : ''}${r.kind !== 'idling' && String(r.ref || '').trim() ? `<a class="btn small" href="${FU.STATUS_311}" target="_blank" rel="noopener">Check status on 311</a>` : ''}<button class="btn small" type="button" data-log="del" data-id="${esc(r.id)}">Delete</button></div>
  </div>`;
}
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'); if (o) { openId = openId === o.dataset.open ? null : o.dataset.open; renderLog(); return; }
  const b = e.target.closest('[data-log]'); if (!b) return;
  const r = store.all().find(x => x.id === b.dataset.id); if (!r) return;
  if (b.dataset.log === 'save') {
    const ref = $('#e-ref').value.trim();
    // a 311 number is not the city data's key: changing it leaves the city's row matched by time and place
    r.ref = ref; r.outcome = $('#e-out').value; r.notes = $('#e-notes').value;
    if (r.kind !== 'idling' && TTReport.srDigits(ref)) saidSent(r);
    store.save(r); openId = null; toast('Saved'); renderLog();
  }
  if (b.dataset.log === 'sent') { store.save(saidSent(r)); toast('Marked as sent'); renderLog(); }
  // as the bar's "I didn't send it": kept with its photo, as saved only, and no longer followed in the city's data
  if (b.dataset.log === 'unsent') { r.status = 'logged'; delete r.sentAt; store.save(r); toast('Kept in My reports as saved, not sent'); renderLog(); }
  if (b.dataset.log === 'photo') savePhoto(r.id, photoName(r));
  if (b.dataset.log === 'resend') { draft = r; draft.locEdited = true; lastShot = null; go('result'); }
  if (b.dataset.log === 'del') { if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to delete'; return; } store.remove(r.id); openId = null; renderLog(); }
});
// ---------- after 311: lib/followup.js (the rules and words) and lib/followup-ui.js (the screens) ----------
// A 311 number is not the key of the city's open data, so each report is matched to the city's row by time and place
// only, and every sentence says "possible match" until the rider picks the row as theirs (tt-311/FINDINGS.md, A to C).
const fmtMins = m => { m = Math.max(0, Math.round(m)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return h < 10 && r ? `${h} h ${r} min` : `${Math.round(m / 60)} h`; };
const fmtClock = s => { const d = typeof s === 'string' ? fromLocalInput(s) : s; return d ? d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; };
// The rider confirms a send ("I sent it", or a 311 number pasted). The follow-up keeps the time they said so
// (TTFollow.noteSaidSent): the search in the city's data then runs to 6 hours after it, not only after the opening.
function saidSent(r) { const was = r.status; TTReport.confirmSent(r); if (window.TTFollow && window.TTFollow.noteSaidSent) window.TTFollow.noteSaidSent(r, was, Date.now()); return r; }
const sodaGet = url => fetch(url).then(x => { if (!x.ok) throw new Error('city data'); return x.json(); });

// ---------- stats ----------
let statDetail = 'Blocked Bike Lane';
// two buttons can be filed under one 311 descriptor: the list says so where the type is chosen
const statLabel = d => { const vs = VIOLATIONS.filter(v => v.detail === d); return vs.length > 1 ? `${d} (${vs.map(v => v.btn.toLowerCase()).join('; ')})` : d; };
const precinctList = st => { const n = st.map(x => String(x.precinct || '').replace(/ Precinct$/, '')).filter(Boolean); return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0] || ''; };
async function renderStats() {
  const el = $('#view-stats'), mine = store.all();
  const byV = {}; for (const r of mine) { const k = r.kind === 'idling' ? 'Idling (DEP)' : (VMAP[r.violation]?.label || 'Other'); byV[k] = (byV[k] || 0) + 1; }
  const mineSent = mine.filter(TTReport.isSent).length, mineOpened = mine.filter(r => r.status === 'opened').length;
  const details = [...new Set(VIOLATIONS.map(v => v.detail))];
  el.innerHTML = `<div class="card"><h2>What happens to these complaints</h2>
      <label class="f" for="s-detail">Complaint type<select id="s-detail">${details.map(d => `<option value="${esc(d)}"${d === statDetail ? ' selected' : ''}>${esc(statLabel(d))}</option>`).join('')}</select></label>
      <div id="s-city"><p class="small muted">Loading NYC Open Data…</p></div>
      <div id="s-near"></div>
      <h3 style="margin-top:12px">How fast NYPD closes them</h3>
      <div id="s-time"><p class="small muted">Loading…</p></div>
      <div id="s-time-near"></div>
      <p class="tip" id="s-note">Source: NYC Open Data, 311 Service Requests, last 12 months, grouped by NYPD's closing note. Time to close runs from when 311 logged the complaint to when NYPD entered a result.</p>
      <div class="row"><button class="btn small" type="button" id="s-copy">Copy these numbers</button></div>
    </div>
    <div class="card"><h3>Your reports</h3><div class="stat"><div class="tile"><b>${mine.length}</b><span>reports</span></div><div class="tile"><b>${mineSent}</b><span>sent to 311${mineOpened ? ` (+${mineOpened} opened, not confirmed)` : ''}</span></div><div class="tile"><b>${mine.filter(r => /Ticketed|Summons|Upheld|Reward/.test(r.outcome) && !(window.TTFollow && window.TTFollow.unsettledOutcome && window.TTFollow.unsettledOutcome(r))).length}</b><span>ticketed</span></div></div>
      ${bars(Object.entries(byV).sort((a, b) => b[1] - a[1]))}</div>`;
  $('#s-detail').onchange = e => { statDetail = e.target.value; renderStats(); };
  const detail = statDetail, stale = () => detail !== statDetail || !$('#s-city');
  const houses = await stationHouses(); if (stale()) return;
  if (houses.length) $('#s-note').textContent += ` "Street complaints" leave out those logged within ${TTReport.STATION_M} m of ${houses.length} police station houses (the ${precinctList(houses)} Precincts), the addresses that draw the most illegal-parking complaints in the city. They are complaints about parking at the police's own buildings, so they are shown apart.`;
  const share = (a, n) => (n ? Math.round(100 * a / n) : 0), of = (x, k) => x.buckets.find(b => b[0] === k)?.[1] || 0;
  let summary = '';
  try {
    const s = await sodaStats(detail, null, null, 0, true); if (stale()) return;
    const x = s.street, t = of(x, 'Ticketed'), split = TTReport.outcomeSentence(s, s.stations);
    summary = `Citywide in the last 12 months, NYC 311 got ${x.total.toLocaleString()} "${detail}" ${split ? 'street ' : ''}complaints. NYPD ticketed ${t.toLocaleString()} (${share(t, x.total)}%).${split ? ' ' + split : ''}`;
    $('#s-city').innerHTML = `<div class="stat"><div class="tile"><b>${x.total.toLocaleString()}</b><span>${split ? 'street complaints' : 'complaints'}, citywide</span></div><div class="tile"><b>${share(t, x.total)}%</b><span>ticketed</span></div><div class="tile"><b>${share(of(x, TTReport.NO_CRIME), x.total)}%</b><span>police saw no criminal violation</span></div></div>${bars(x.buckets, k => k === 'Ticketed' || k === 'Towed' || k === 'Arrest' ? '' : k === 'Still open' ? 'warn' : 'bad')}${split ? `<p class="small">${esc(split)}</p>` : ''}`;
  } catch { if (!stale()) $('#s-city').innerHTML = '<p class="small">Could not reach NYC Open Data. Check your connection and try again.</p>'; }
  try {
    const t = await sodaTiming(detail, null, null, 0, true); if (stale()) return;
    summary += ' ' + TTReport.timingSentences(t, t.stations).join(' ');
    $('#s-time').innerHTML = timingHTML(t);
  } catch { if (!stale()) $('#s-time').innerHTML = ''; }
  if (here.lat != null) {
    try {
      const t = await sodaTiming(detail, here.lat, here.lon, 400, true); if (stale()) return;
      if (t.all.n) $('#s-time-near').innerHTML = `<h3 style="margin-top:8px">Within about 400 m of you</h3>${timingHTML(t)}`;
    } catch {}
    try {
      const s = await sodaStats(detail, here.lat, here.lon, 400, true); if (stale()) return;
      const x = s.street, t = of(x, 'Ticketed'), split = TTReport.outcomeSentence(s, s.stations);
      summary += ` Near ${placeLine(here.place) || 'me'}: ${x.total} ${split ? 'street ' : ''}complaints, ${t} ticketed.`;
      $('#s-near').innerHTML = `<h3 style="margin-top:8px">Within about 400 m of you</h3>${x.total ? bars(x.buckets, k => k === 'Ticketed' ? '' : 'bad') : '<p class="small">None in the last 12 months.</p>'}${split ? `<p class="small">${esc(split)}</p>` : ''}`;
    } catch {}
  }
  if (!stale()) $('#s-copy').onclick = () => copyText(summary.trim() + ' (NYC Open Data, 311 Service Requests)');
}
function bars(rows, cls = () => '') {
  if (!rows.length) return '<p class="small muted">Nothing yet.</p>';
  const max = Math.max(...rows.map(r => r[1]));
  return `<div class="bars">${rows.map(([k, n]) => `<div class="bar"><span>${esc(k)}</span><span class="track"><span class="fill ${cls(k)}" style="width:${Math.max(3, 100 * n / max)}%"></span></span><b>${n.toLocaleString()}</b></div>`).join('')}</div>`;
}

// ---------- where the reports are kept ----------
async function renderStorage() {
  const el = $('#storage-note'); if (!el) return;
  const e = await store.estimate(), mb = x => x == null ? '?' : (x / 1e6 < 10 ? (x / 1e6).toFixed(1) : Math.round(x / 1e6));
  el.textContent = `Your reports and their photos are stored on this phone, in this browser only (${e.backend === 'indexeddb' ? 'IndexedDB' : 'browser storage'}), never on a server: ${e.reports} report${e.reports === 1 ? '' : 's'}, ${mb(e.usage)} MB used of about ${mb(e.quota)} MB this browser allows. `
    + (e.persisted ? 'The browser has agreed not to clear it on its own.' : 'The browser may clear it if the phone runs low on space' + (isIOS() ? ', and Safari deletes it after 7 days without use unless TattleTale is on your home screen.' : '.'))
    + ' Other pages on this website share the same browser storage area, so save a copy of what you want to keep.';
}

// ---------- a copy of everything, out and back in (lib/backup.js) ----------
function bindBackup() {
  const ex = $('#bk-export'), im = $('#bk-import'), file = $('#bk-file'), st = $('#bk-status'); if (!ex) return;
  const say = m => { st.textContent = m; };
  ex.onclick = async () => {
    if (!store.all().length) { say('Nothing to save yet.'); return; }
    ex.disabled = true; say('Putting the copy together…');
    try {
      const x = await TTBackup.buildExport(store, { toCSV: TTReport.toCSV, from: location.origin + location.pathname });
      const f = new File([x.blob], x.name, { type: 'application/zip' });
      let shared = false;
      if (!window.__curbTest && isPhone() && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); shared = true; } catch (e) { if (e?.name === 'AbortError') { say('Not saved: you closed the share sheet.'); return; } } }
      if (!shared) download(x.blob, x.name);
      say(`Copy made ${fmtClock(new Date())}: ${x.reports} report${x.reports === 1 ? '' : 's'}, ${x.photos} photo${x.photos === 1 ? '' : 's'}, ${(x.blob.size / 1e6).toFixed(1)} MB, in ${x.name}.${x.missing ? ` ${x.missing} photo${x.missing === 1 ? '' : 's'} could not be read.` : ''}`);
    } catch (e) { say(`The copy was not made: ${e.message}`); }
    finally { ex.disabled = false; }
  };
  im.onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    im.disabled = true; say('Reading the copy…');
    try { const o = await TTBackup.importZip(store, f); say(TTBackup.summary(o)); renderStorage(); }
    catch (e) { say(`Nothing was brought in. ${e.message}`); }
    finally { im.disabled = false; }
  };
}

// ---------- About: what this phone's camera gives, and the bad reads kept for testing ----------
async function renderReader() {
  const el = $('#cam-facts'); if (!el) return;
  const f = cam.facts || {};
  // how fast the phone may turn at this exposure before a plate 5 m away smears too far to read
  const lim = TTCapture.steadyLimit(5, f.exposureS); // the camera is off on this page: these are the values from its last look
  el.textContent = f.video ? `This phone's camera, as the app got it: lens "${f.lens}" (${f.lenses} rear lens${f.lenses === 1 ? '' : 'es'} listed), video ${f.video}, focus ${f.focus}, zoom ${f.zoom}, light ${f.torch}, exposure ${f.exposure}${lim ? ` (a plate 5 m away blurs if the phone turns faster than about ${lim < 10 ? lim.toFixed(1) : Math.round(lim)}° a second)` : ''}, short exposure ${f.shortExposure}, picture brightness ${cam.looks ? `${Math.round(cam.lum)} of 255 at the last look (under ${TTCapture.DIM} the reader is sent bursts, under ${TTCapture.DARK} Light is asked for)` : 'not measured yet'}, full-size photo ${f.still}, last tap ${f.burst || 'none yet'}, last read ${f.read || 'not timed yet'}.` : 'Turn the camera on once (Report) and this line shows what your phone gives the app: resolution, zoom, light, exposure.';
  $('#set-still').checked = settings.still !== false; $('#set-autolight').checked = !!settings.autoLight;
  const n = await misses.count(), mb = n ? (await misses.bytes()) / 1e6 : 0;
  $('#miss-note').textContent = n ? `${n} bad read${n === 1 ? '' : 's'} kept on this phone (${mb.toFixed(1)} MB). They stay here until you save or delete them.` : 'No bad reads kept. On the check screen, "Bad read" keeps the picture and what the reader said, on this phone only.';
  $('#miss-export').disabled = $('#miss-clear').disabled = !n;
}
function bindReader() {
  const ex = $('#miss-export'); if (!ex) return;
  $('#set-still').onchange = e => { settings.still = e.target.checked; saveSettings(); };
  $('#set-autolight').onchange = e => { settings.autoLight = e.target.checked; saveSettings(); };
  ex.onclick = async () => {
    ex.disabled = true;
    try {
      const x = await misses.exportZip(TTBackup.zipStore); if (!x) return;
      const f = new File([x.blob], x.name, { type: 'application/zip' }); let shared = false;
      if (!window.__curbTest && isPhone() && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); shared = true; } catch (e) { if (e?.name === 'AbortError') return; } }
      if (!shared) download(x.blob, x.name);
      $('#miss-note').textContent = `Saved ${x.count} bad read${x.count === 1 ? '' : 's'} as ${x.name}. The file holds pictures of real plates: keep it private.`;
    } catch (e) { $('#miss-note').textContent = `Not saved: ${e.message}`; }
    finally { ex.disabled = false; }
  };
  $('#miss-clear').onclick = async e => { const b = e.currentTarget; if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to delete'; return; } b.dataset.confirm = ''; b.textContent = 'Delete them'; await misses.clear().catch(() => {}); renderReader(); };
}

// ---------- About > Check this phone (lib/phonecheck.js): figures only a real phone can give; nothing is sent ----------
const phoneCheck = window.TTPhoneCheck ? TTPhoneCheck.create({ ocr, store, misses, esc, toast, copyText, isIOS, appVersion: 'tt-v16', tapWaitMs: TAP_WAIT_MS,
  sureOf: x => !!x.plate && x.score >= TTReport.PLATE_MIN_SCORE && TTReport.plateSureAlone(x), // a live vote (noteLive), sure on its own
  openStream: () => (settings.lens ? openStream(settings.lens).catch(() => openStream()) : openStream()) }) : null;

// ---------- routing ----------
let currentView = 'report';
const VIEWS = ['report', 'result', 'queue', 'idling', 'log', 'stats', 'about', 'check'];
function go(v) { if (location.hash !== '#' + v) location.hash = v; else route(); }
function route() {
  const h = (location.hash || '#report').slice(1); let v = VIEWS.includes(h) ? h : 'report';
  if (v === 'result' && !draft) v = 'report';
  currentView = v;
  for (const x of VIEWS) $('#view-' + x).hidden = x !== v;
  for (const x of ['report', 'queue', 'idling', 'log', 'stats', 'about']) { const a = $('#nav-' + x); if (x === v || (v === 'result' && x === 'report') || (v === 'check' && x === 'about')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (v === 'report') { if (settings.camOK && !cam.on) startCamera(); else if (cam.on) scanLoop(); FU.offer(true); }
  else if (v !== 'result') stopCamera();
  if (v === 'result') renderResult(); else $('#view-result').innerHTML = '';
  if (v === 'idling') renderIdling();
  if (v === 'queue') renderQueue();
  updateQueueNav();
  if (v === 'log') renderLog();
  if (v === 'stats') renderStats();
  if (v === 'about') { renderStorage(); renderReader(); }
  if (v === 'check') { if (phoneCheck) phoneCheck.show($('#view-check')); else $('#view-check').innerHTML = '<div class="card"><p>The phone check did not load. Reload the page to try again.</p></div>'; }
  else if (phoneCheck) phoneCheck.leave();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && currentView === 'report') { if (settings.camOK && !cam.on) startCamera(); else scanLoop(); FU.offer(true); } if (document.visibilityState === 'hidden') stopCamera(); });

// ---------- start ----------
$('#vgrid').innerHTML = VIOLATIONS.slice(0, 7).map((v, i) => `<button class="vbtn${i === 0 ? ' main' : ''}" type="button" data-v="${v.key}">${esc(v.btn)}</button>`).join('');
$('#vgrid').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) onViolationTap(b.dataset.v, b); });
$('#btn-start').onclick = async () => { startLocation(); await startCamera(); };
$('#btn-pick').onclick = async () => { const fs = await pickMedia('image', true); if (fs?.length) openPicked(fs, 'picker'); };
// The phone's own camera app, for when the live view cannot do it (night, a far plate, a moving phone): it has the
// phone's night mode, steadying and every lens. The photo comes back here and is read at full size.
$('#btn-native').onclick = () => { const inp = $('#in-capture'); inp.onchange = () => { const f = inp.files[0]; inp.value = ''; if (f) fromGallery(f, 'camera'); }; startLocation(); inp.click(); };
async function takeShared() {
  try {
    const c = await caches.open('tt-share'), files = [];
    for (const k of ['shared-media', ...Array.from({ length: 60 }, (_, i) => 'shared-media-' + i)]) { // 'shared-media' is the key the old worker used
      const r = await c.match(k); if (!r) continue;
      await c.delete(k);
      const blob = await r.blob();
      files.push(new File([blob], decodeURIComponent(r.headers.get('x-name') || 'shared'), { type: blob.type || r.headers.get('content-type') || '', lastModified: Number(r.headers.get('x-modified')) || Date.now() }));
    }
    if (files.length) openPicked(files, 'share');
  } catch {}
}
$('#set-review').checked = !!settings.review;
FU.init({
  store, read: (bmp, o) => ocr.read(bmp, o), photoMeta, hereNow, keepPhoto, savePhoto, photoName, toast, esc, canvasFrom, download, outcomes: OUTCOMES,
  position: () => (here.lat != null && Date.now() - here.ts < 60000 ? { lat: here.lat, lon: here.lon, acc: here.acc } : null),
  redraw: () => { if (currentView === 'log') renderLog(); }, fetchJSON: sodaGet, appVersion: 'tt-v16',
});
bindAI();
bindBackup();
bindReader();
$('#set-review').onchange = e => { settings.review = e.target.checked; saveSettings(); };
if (settings.camOK) startLocation();
if (navigator.permissions?.query) navigator.permissions.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted') startLocation(); }).catch(() => {});
ocr.init();
updateChips();
store.init().then(() => { if (store.migrated) toast(`Moved ${store.migrated} reports to the new store`); store.dropOrphanPhotos().catch(() => {}); }, () => {}).finally(() => { if (location.hash === '#shared') { history.replaceState(null, '', '#report'); takeShared(); } route(); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
