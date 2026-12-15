/* TattleTale NYC: the record of "closed, and still there", as one picture and as a few lines of text.
   The facts and sentences come from lib/followup.js (recordFacts). This file lays them out: a pure plan (what goes
   where, tested under Node with a stand-in for text measuring) and the painting on a canvas in the browser.
   The picture is made on a canvas, so it carries no EXIF; it never holds a plate, a name or exact coordinates; its
   photos arrive already covered (lib/followup-ui.js). A classic script: window.TTRecord, module.exports under Node. */
(function (root) {
  'use strict';
  const W = 1080, PAD = 48, GAP = 24;
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const INK = '#1b2420', MUTED = '#55615b', LINE = '#d8ddd8', SIGN = '#0c6b3e', BAD = '#b42318', BAD_BG = '#fde8e6', PAPER = '#ffffff';
  const S = { band: [700, 28], headline: [800, 50, 1.2], label: [700, 23, 1.3], body: [400, 31, 1.36], bold: [700, 31, 1.36], small: [400, 25, 1.38], words: [400, 26, 1.38] };
  const font = (st, italic) => `${italic ? 'italic ' : ''}${st[0]} ${st[1]}px ${FONT}`;

  // greedy word wrap; measure(text, font) -> width in px
  function wrap(text, maxW, measure, f) {
    const out = []; let line = '';
    for (const word of String(text || '').split(/\s+/).filter(Boolean)) {
      const next = line ? line + ' ' + word : word;
      if (!line || measure(next, f) <= maxW) { line = next; continue; }
      out.push(line); line = word;
    }
    if (line) out.push(line);
    return out;
  }
  // a photo fitted into a column: full width, at most maxH high, aspect kept
  function fit(w, h, colW, maxH) { const k = Math.min(colW / w, maxH / h); return { w: Math.round(w * k), h: Math.round(h * k) }; }

  // -> { width, height, ops: [{ t: 'rect' | 'text' | 'img' | 'line', ... }], photos: { first, second } (where each landed) }
  // photos: { first: { w, h } | null, second: { w, h } | null }, the covered pictures' sizes (null: left out)
  function plan(facts, photos, measure, o = {}) {
    const ops = [], inner = W - 2 * PAD; let y = 0;
    const text = (t, st, opt = {}) => {
      const f = font(st, opt.italic), lh = Math.round(st[1] * (st[2] || 1.3)), x = opt.x ?? PAD, w = opt.w ?? inner;
      for (const line of wrap(t, w, measure, f)) { ops.push({ t: 'text', x, y: y + Math.round(lh * 0.78), text: line, font: f, color: opt.color || INK }); y += lh; }
    };
    const space = n => { y += n; };
    const label = t => { text(t.toUpperCase(), S.label, { color: MUTED }); space(2); };
    // top band
    // a record made from the rider's note of 311's message is a draft until the city publishes the closing: the band
    // says so in a colour of its own, so a crop of the top alone cannot pass for a finished record
    ops.push({ t: 'rect', x: 0, y: 0, w: W, h: 76, fill: facts.draft ? BAD : SIGN });
    ops.push({ t: 'text', x: PAD, y: 49, text: facts.draft ? 'TATTLETALE NYC  ·  DRAFT RECORD' : 'TATTLETALE NYC  ·  RECORD', font: font(S.band), color: '#fff' });
    const g = `Strength: ${facts.grade || '?'}`;
    ops.push({ t: 'text', x: W - PAD - measure(g, font(S.band)), y: 49, text: g, font: font(S.band), color: '#fff' });
    y = 76 + 36;
    text(facts.headline, S.headline); space(14);
    if (facts.draft) {
      const top = y; space(14); const keep = ops.length; text(facts.draft, S.bold, { x: PAD + 20, w: inner - 40, color: BAD }); space(14);
      ops.splice(keep, 0, { t: 'rect', x: PAD, y: top, w: inner, h: y - top, fill: BAD_BG });
      space(14);
    }
    label('Place'); text(facts.place, S.bold); space(18);
    label('Complaint'); text(facts.reported, S.body); text(facts.logged, S.body);
    if (facts.source) text(facts.source, S.body);
    if (facts.ref) text(facts.ref, S.body);
    space(18);
    label('Closing'); text(facts.closed, S.bold); space(6);
    text(facts.words, S.words, { italic: true, color: INK }); space(22);
    // the two photos, side by side, each with its time
    label('Photos'); space(6);
    const colW = Math.floor((inner - GAP) / 2), maxH = o.maxPhotoH || 640, out = {};
    const sizes = ['first', 'second'].map(k => (photos && photos[k] ? fit(photos[k].w, photos[k].h, colW, maxH) : { w: colW, h: Math.round(colW * 0.6), empty: true }));
    const rowH = Math.max(sizes[0].h, sizes[1].h), top = y;
    ['first', 'second'].forEach((k, i) => {
      const s = sizes[i], x = PAD + i * (colW + GAP);
      if (s.empty) {
        ops.push({ t: 'rect', x, y: top, w: s.w, h: s.h, fill: '#eef0ed' });
        const msg = (o.missing && o.missing[k]) || 'No photo';
        const yy = y; y = top + Math.round(s.h / 2) - 14; text(msg, S.small, { x: x + 16, w: s.w - 32, color: MUTED }); y = yy;
      } else { ops.push({ t: 'img', key: k, x, y: top, w: s.w, h: s.h }); out[k] = { x, y: top, w: s.w, h: s.h }; }
    });
    y = top + rowH + 10;
    const capTop = y; let capEnd = y;
    ['photo1', 'photo2'].forEach((k, i) => { y = capTop; text(facts[k], S.small, { x: PAD + i * (colW + GAP), w: colW, color: MUTED }); capEnd = Math.max(capEnd, y); });
    y = capEnd + 14;
    text(facts.plateLine, S.bold); space(4);
    if (facts.coverNote) text(facts.coverNote, S.small, { color: BAD });
    text(facts.timeLine, S.small, { color: MUTED }); text(facts.clockLine, S.small, { color: MUTED }); space(22);
    // how strong, with every reason named
    label(`Strength: ${facts.grade}`);
    for (const r of facts.reasons || []) text(`${r.level === 'ok' ? '✓' : r.level === 'major' ? '✕' : '!'}  ${r.text}`, S.small, { color: r.level === 'major' ? BAD : INK });
    space(22);
    label('What this record is');
    for (const k of ['shows', 'restsOn', 'notShown']) { text(facts[k], S.body); space(6); }
    if (facts.context && facts.context.length) { space(14); label("From the city's data"); for (const c of facts.context) { text(c, S.small); space(4); } }
    space(16);
    ops.push({ t: 'line', x: PAD, y, w: inner });
    space(18);
    text(facts.standing, S.small, { color: MUTED });
    text(`${facts.footer}${o.madeAt ? ` Made ${o.madeAt}.` : ''}`, S.small, { color: MUTED });
    space(PAD - 10);
    return { width: W, height: Math.round(y), ops, photos: out };
  }

  // the picture: plan, then paint. images: { first: canvas | null, second: canvas | null }, already covered.
  function render(facts, images, o = {}) {
    const doc = o.document || root.document, c = doc.createElement('canvas'), g0 = c.getContext('2d');
    const measure = (t, f) => { g0.font = f; return g0.measureText(t).width; };
    const sz = k => (images && images[k] ? { w: images[k].width, h: images[k].height } : null);
    const p = plan(facts, { first: sz('first'), second: sz('second') }, measure, o);
    c.width = p.width; c.height = p.height;
    const g = c.getContext('2d');
    g.fillStyle = PAPER; g.fillRect(0, 0, c.width, c.height);
    for (const op of p.ops) {
      if (op.t === 'rect') { g.fillStyle = op.fill; g.fillRect(op.x, op.y, op.w, op.h); }
      else if (op.t === 'line') { g.fillStyle = LINE; g.fillRect(op.x, op.y, op.w, 2); }
      else if (op.t === 'img') { g.imageSmoothingQuality = 'high'; g.drawImage(images[op.key], op.x, op.y, op.w, op.h); }
      else { g.font = op.font; g.fillStyle = op.color; g.textBaseline = 'alphabetic'; g.fillText(op.text, op.x, op.y); }
    }
    return { canvas: c, plan: p };
  }

  // the same facts as a few lines of text, for the share sheet
  function textLines(facts) {
    if (!facts) return '';
    const lines = [facts.headline];
    if (facts.draft) lines.push(facts.draft);
    lines.push(`Place: ${facts.place}`, facts.reported, facts.logged, facts.closed, `NYPD's words: ${facts.words}`, facts.photo2, facts.plateLine);
    // a photo left out, or put in by the rider's own hand after the app could not check its plate cover
    if (facts.coverNote) lines.push(facts.coverNote);
    if (facts.source) lines.push(`Look it up: ${facts.source}`);
    if (facts.ref) lines.push(facts.ref);
    lines.push(`Strength: ${facts.grade}${(facts.reasons || []).some(r => r.level !== 'ok') ? ` (${facts.reasons.filter(r => r.level !== 'ok').map(r => r.text.replace(/\.$/, '')).join('; ')})` : ''}.`);
    lines.push(facts.shows, facts.restsOn, facts.notShown, facts.standing, facts.footer);
    return lines.filter(Boolean).join('\n');
  }
  // tattletale-record-61234567-20261209-1402.jpg: the city's public key and when it was made; never a plate
  function fileName(facts, now = new Date()) {
    const key = (String(facts && facts.source || '').match(/unique key (\d+)/) || [])[1] || 'draft';
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]));
    return `tattletale-record-${key}-${p.year}${p.month}${p.day}-${p.hour}${p.minute}.jpg`;
  }

  // ---------- the file that leaves the phone ----------
  // A JPEG straight from the canvas. Browsers write no EXIF into a canvas export; exifFree checks the bytes anyway,
  // and the caller shares nothing that fails it (fail closed: a later browser that adds metadata is caught here).
  const toJpeg = (canvas, q = 0.9) => new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('The picture could not be made.'))), 'image/jpeg', q));
  // true when a JPEG carries no APP1 (EXIF or XMP), APP13 (IPTC) or COM (comment) segment before its image data
  function exifFree(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return false; // not a JPEG: nothing can be said about it
    for (let p = 2; p + 4 <= b.length;) {
      if (b[p] !== 0xFF) return false;
      const m = b[p + 1];
      if (m === 0xFF) { p++; continue; } // fill byte
      if (m === 0xDA || m === 0xD9) return true; // image data starts: no metadata came before it
      if (m >= 0xD0 && m <= 0xD7) { p += 2; continue; }
      if (m === 0xE1 || m === 0xED || m === 0xFE) return false;
      p += 2 + ((b[p + 2] << 8) | b[p + 3]);
    }
    return false;
  }
  // SHA-256 of a Blob, ArrayBuffer or bytes, as hex (the pooled row's commitments to the shared and stored pictures)
  async function sha256Hex(x) {
    const buf = x && typeof x.arrayBuffer === 'function' ? await x.arrayBuffer() : x instanceof Uint8Array ? x : new Uint8Array(x);
    const d = new Uint8Array(await ((typeof globalThis !== 'undefined' && globalThis.crypto) || root.crypto).subtle.digest('SHA-256', buf));
    return Array.from(d, v => v.toString(16).padStart(2, '0')).join('');
  }
  // The rider's own tap shares the record (Web Share with the file and its text, where the phone offers it) or saves
  // it. deps: { navigator, File, download(blob, name) }. -> 'shared' | 'downloaded' | 'cancelled'
  async function shareOrSave(blob, name, text, deps) {
    const nav = deps.navigator, F = deps.File, file = F ? new F([blob], name, { type: 'image/jpeg' }) : null;
    if (file && nav && nav.canShare && nav.canShare({ files: [file] })) {
      try { await nav.share({ files: [file], text }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    }
    deps.download(blob, name);
    return 'downloaded';
  }

  const api = { W, PAD, wrap, fit, plan, render, textLines, fileName, toJpeg, exifFree, sha256Hex, shareOrSave };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTRecord = api;
})(typeof self !== 'undefined' ? self : this);
