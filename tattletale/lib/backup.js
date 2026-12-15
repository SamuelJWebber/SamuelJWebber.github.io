/* TattleTale NYC: one file that holds every report and its photos, and the way back in.
   Storage belongs to a web address, in one browser, on one phone. A copy is how reports move to another
   phone, another browser or another address, and how they survive the browser clearing its storage.
   The copy is a plain .zip (stored, not compressed): tattletale-export.json, reports.csv, photos/*.jpg.
   Bringing a copy in adds what is missing and never deletes. Settings, keys and tokens are never in it.
   A classic script: window.TTBackup in the browser, module.exports under Node (tools/tests). */
(function (root) {
  'use strict';
  const FORMAT = 'tattletale-export', VERSION = 1, MANIFEST = 'tattletale-export.json';
  const enc = new TextEncoder(), dec = new TextDecoder();

  // ---------- zip, stored entries only ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes, crc = 0) { let c = ~crc >>> 0; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
  const bytesOf = async part => new Uint8Array(await new Blob([part]).arrayBuffer());
  function dosTime(d) { return [((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, (((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF]; }
  // entries: [{ name, data: Blob | Uint8Array | string }] -> Blob. Photo blobs are passed through, not copied into one buffer.
  async function zipStore(entries, when = new Date()) {
    const parts = [], central = []; let offset = 0; const [time, date] = dosTime(when);
    if (entries.length > 0xFFFE) throw new Error('Too many files for one copy.');
    for (const e of entries) {
      const name = enc.encode(e.name), data = typeof e.data === 'string' ? enc.encode(e.data) : e.data;
      const bytes = data instanceof Uint8Array ? data : await bytesOf(data), crc = crc32(bytes), size = bytes.length;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
      c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      parts.push(new Uint8Array(h.buffer), name, data instanceof Uint8Array ? data : e.data);
      offset += 30 + name.length + size;
      if (offset > 0xFFFFFFF0) throw new Error('The copy would be over 4 GB. Delete old reports or save their photos one by one.');
    }
    const cdSize = central.reduce((n, p) => n + p.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }
  // -> [{ name, size, crc, blob() }]; reads the directory at the end, then slices: the file is never read whole
  async function readZip(blob) {
    const bad = () => new Error('This is not a TattleTale copy (.zip).');
    if (!blob || blob.size < 22) throw bad();
    const tailAt = Math.max(0, blob.size - 65557), tail = await bytesOf(blob.slice(tailAt));
    let p = -1; for (let i = tail.length - 22; i >= 0; i--) if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) { p = i; break; }
    if (p < 0) throw bad();
    const ev = new DataView(tail.buffer, tail.byteOffset + p, 22), count = ev.getUint16(10, true), cdSize = ev.getUint32(12, true), cdAt = ev.getUint32(16, true);
    if (cdAt + cdSize > blob.size) throw bad();
    const cd = await bytesOf(blob.slice(cdAt, cdAt + cdSize)), dv = new DataView(cd.buffer, cd.byteOffset, cd.length), out = [];
    for (let i = 0, at = 0; i < count; i++) {
      if (at + 46 > cd.length || dv.getUint32(at, true) !== 0x02014b50) throw bad();
      const method = dv.getUint16(at + 10, true), crc = dv.getUint32(at + 16, true), csize = dv.getUint32(at + 20, true), size = dv.getUint32(at + 24, true);
      const nlen = dv.getUint16(at + 28, true), xlen = dv.getUint16(at + 30, true), clen = dv.getUint16(at + 32, true), local = dv.getUint32(at + 42, true);
      const name = dec.decode(cd.subarray(at + 46, at + 46 + nlen));
      out.push({ name, size, crc, method, async blob(type = '') {
        if (method !== 0 || csize !== size) throw new Error('This copy was re-zipped with compression. Use the file TattleTale saved.');
        const lh = await bytesOf(blob.slice(local, local + 30)); if (lh.length < 30 || new DataView(lh.buffer, lh.byteOffset, 30).getUint32(0, true) !== 0x04034b50) throw bad();
        const lv = new DataView(lh.buffer, lh.byteOffset, 30), start = local + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
        if (start + size > blob.size) throw bad();
        return blob.slice(start, start + size, type);
      },
      // its bytes still match the CRC-32 the zip was written with (a bit flipped or a file cut short says false)
      async intact() { return crc32(await bytesOf(await this.blob())) === crc; } });
      at += 46 + nlen + xlen + clen;
    }
    return out;
  }

  // ---------- what goes in a copy ----------
  const stamp = s => String(s || '').slice(0, 16).replace(/[^0-9]/g, '');
  const safe = s => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  // photos/<plate>-<when>-<report id>[-recheckN].jpg: readable in any file manager, unique by id
  function photoFile(r, key) { const k = String(key).split('#k')[1]; return `photos/${safe(r.plate) || 'car'}-${stamp(r.observedAt) || 'undated'}-${safe(r.id)}${k ? `-recheck${safe(k)}` : ''}.jpg`; }
  // store: lib/store.js. toCSV: TTReport.toCSV (optional). -> { blob, name, reports, photos, missing }
  async function buildExport(store, opts = {}) {
    const now = opts.now || new Date(), reports = store.all(), byId = new Map(reports.map(r => [r.id, r]));
    const keys = (await store.photoKeys()).map(String).filter(k => byId.has(k.split('#')[0])).sort();
    const entries = [], photos = {}; let missing = 0;
    for (const key of keys) {
      const blob = await store.getPhoto(key); if (!blob) { missing++; continue; }
      const file = photoFile(byId.get(key.split('#')[0]), key); photos[key] = file; entries.push({ name: file, data: blob });
    }
    const manifest = { format: FORMAT, version: VERSION, exportedAt: now.toISOString(), from: opts.from || '', reports, photos };
    const head = [{ name: MANIFEST, data: JSON.stringify(manifest) }];
    if (opts.toCSV) head.push({ name: 'reports.csv', data: opts.toCSV(reports) });
    head.push({ name: 'README.txt', data: 'A copy of your TattleTale NYC reports.\n\nreports.csv opens in any spreadsheet. photos/ holds the full-size photos.\nTo put these reports back into the app: About, "Bring in a saved copy", and pick this .zip as it is.\nThe copy holds plates, places and times. Keep it somewhere private.\n' });
    const blob = await zipStore([...head, ...entries], now);
    return { blob, name: `tattletale-copy-${now.toISOString().slice(0, 10)}.zip`, reports: reports.length, photos: entries.length, missing };
  }

  // ---------- bringing a copy in ----------
  const THUMB = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const cleanThumb = t => (typeof t === 'string' && THUMB.test(t) ? t : '');
  // a copy is a file from outside: keep only a plain report, and never let a thumbnail carry markup
  function sanitize(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r) || typeof r.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(r.id)) return null;
    const out = {};
    for (const [k, v] of Object.entries(r)) { if (k === '__proto__' || k === 'constructor' || k === 'prototype' || k[0] === '_') continue; out[k] = v; }
    out.thumb = cleanThumb(out.thumb);
    if (Array.isArray(out.rechecks)) out.rechecks = out.rechecks.filter(k => k && typeof k === 'object').map(k => ({ ...k, thumb: cleanThumb(k.thumb), photo: typeof k.photo === 'string' ? k.photo : '' }));
    else delete out.rechecks;
    return out;
  }
  // which copy of a report to keep: the one saved last
  function mergeDecision(existing, incoming) {
    if (!existing) return 'add';
    const a = String(existing.updatedAt || ''), b = String(incoming.updatedAt || '');
    return b > a ? 'replace' : 'keep';
  }
  // -> { added, updated, kept, photos, lostPhotos, skipped, notSaved }. Nothing is ever deleted.
  // lostPhotos: listed in the copy but missing from it, or refused by the phone's storage. notSaved: the report itself was refused.
  async function importZip(store, blob) {
    const entries = await readZip(blob), byName = new Map(entries.map(e => [e.name, e]));
    const me = byName.get(MANIFEST); if (!me) throw new Error('This .zip is not a TattleTale copy: it has no tattletale-export.json.');
    const intact = async e => { try { return await e.intact(); } catch (err) { if (/re-zipped/.test(err.message)) throw err; return false; } };
    if (!(await intact(me))) throw new Error('The copy is damaged: its report list was changed or cut short. Nothing was brought in.');
    let m; try { m = JSON.parse(await (await me.blob()).text()); } catch (e) { if (/re-zipped/.test(e.message)) throw e; throw new Error('The copy is damaged: its report list cannot be read.'); }
    if (!m || m.format !== FORMAT || !Array.isArray(m.reports)) throw new Error('This .zip is not a TattleTale copy.');
    if (m.version > VERSION) throw new Error('This copy was made by a newer TattleTale. Update the app, then try again.');
    const photoMap = m.photos && typeof m.photos === 'object' ? m.photos : {};
    // every photo is checked before anything is written: a damaged copy changes nothing (evidence is never brought in altered)
    let bad = 0;
    for (const file of new Set(Object.values(photoMap).map(String))) { const e = byName.get(file); if (e && !(await intact(e))) bad++; }
    if (bad) throw new Error(`The copy is damaged: ${bad === 1 ? '1 photo in it was' : `${bad} photos in it were`} changed or cut short. Nothing was brought in.`);
    const out = { added: 0, updated: 0, kept: 0, photos: 0, lostPhotos: 0, skipped: 0, notSaved: 0 };
    for (const raw of m.reports) {
      const r = sanitize(raw); if (!r) { out.skipped++; continue; }
      const verdict = mergeDecision(store.get(r.id), r), wins = verdict !== 'keep';
      // photos first, then the report: a report must never claim a photo that is not there
      const have = new Set();
      for (const [key, file] of Object.entries(photoMap)) {
        if (String(key).split('#')[0] !== r.id || !/^[A-Za-z0-9_-]{1,64}(#k\d{1,4})?$/.test(key)) continue;
        if (!wins && (await store.getPhoto(key))) { have.add(key); continue; }
        const e = byName.get(file); let ok = false;
        if (e) { try { ok = await store.putPhoto(key, await e.blob('image/jpeg')); } catch { ok = false; } }
        if (ok) { have.add(key); out.photos++; } else out.lostPhotos++;
      }
      if (!wins) { out.kept++; continue; }
      if (r.photoKept && !have.has(r.id)) r.photoKept = false;
      if (r.rechecks) r.rechecks = r.rechecks.map(k => (k.photo && !have.has(k.photo) ? { ...k, photo: '' } : k));
      if (await store.put(r)) out[verdict === 'add' ? 'added' : 'updated']++; else out.notSaved++;
    }
    return out;
  }
  function summary(o) {
    const n = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : '');
    const bits = [n(o.added, 'report added', 'reports added'), n(o.updated, 'report updated', 'reports updated'), n(o.kept, 'already here', 'already here'), n(o.photos, 'photo', 'photos')].filter(Boolean);
    const warn = [o.notSaved ? `${n(o.notSaved, 'report', 'reports')} could not be saved (is the phone's storage full?)` : '', o.lostPhotos ? `${n(o.lostPhotos, 'photo', 'photos')} could not be brought in` : '', o.skipped ? `${n(o.skipped, 'entry', 'entries')} could not be read` : ''].filter(Boolean);
    return (bits.length ? bits.join(', ') + '.' : 'The copy held no reports.') + (warn.length ? ' ' + warn.join('; ') + '.' : '');
  }

  const api = { FORMAT, VERSION, MANIFEST, crc32, zipStore, readZip, photoFile, buildExport, sanitize, mergeDecision, importZip, summary };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTBackup = api;
})(typeof self !== 'undefined' ? self : this);
