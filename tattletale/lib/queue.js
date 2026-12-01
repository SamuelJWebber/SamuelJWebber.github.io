/* TattleTale NYC: the photo queue ("ride now, report later").
   Pure logic: which photos are the same car, what still needs a person, and a one-at-a-time ingest loop.
   Nothing here opens Messages or sends anything. A classic script: window.TTQueue in the browser,
   module.exports under Node (tools/tests). */
(function (root) {
  'use strict';
  const R = typeof module === 'object' && module.exports ? require('./report.js') : root.TTReport;

  // photos of one plate this close in time and place are one car that stayed: later ones become re-checks
  const MERGE = { ms: 10 * 60 * 1000, m: 50 };

  const exifStamp = raw => { const m = String(raw || '').match(/(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}` : ''; };

  // what a photo's EXIF says: when (New York time), where, and how sure the GPS was
  function metaFromExif(raw) {
    const out = { when: '', lat: null, lon: null, acc: null, gpsBlanked: false, source: '' };
    if (!raw) return out;
    const stamp = exifStamp(raw.DateTimeOriginal || raw.CreateDate || raw.DateTime);
    const off = String(raw.OffsetTimeOriginal || raw.OffsetTime || '').match(/^([+-])(\d{2}):?(\d{2})$/);
    if (stamp && off) { // shot in another time zone: convert the absolute time to New York time
      const [y, mo, d, h, mi, s] = stamp.split(/[-T:]/).map(Number);
      const mins = (off[1] === '-' ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3]));
      out.when = R.toLocalInput(new Date(Date.UTC(y, mo - 1, d, h, mi, s) - mins * 60000));
    } else out.when = stamp;
    if (out.when) out.source = 'photo';
    const hasTags = 'GPSLatitude' in raw || 'GPSLongitude' in raw || 'latitude' in raw;
    const ok = isFinite(raw.latitude) && isFinite(raw.longitude) && !(raw.latitude === 0 && raw.longitude === 0);
    if (ok) { out.lat = raw.latitude; out.lon = raw.longitude; const e = Number(raw.GPSHPositioningError); if (isFinite(e) && e > 0) out.acc = e; }
    else if (hasTags) out.gpsBlanked = true;
    return out;
  }

  const queuedOf = list => (list || []).filter(r => r && r.status === 'queued').sort((a, b) => String(a.observedAt || '').localeCompare(String(b.observedAt || '')));

  // same plate, within 10 minutes and 50 m (both photos need a position: without one the distance is unknown)
  function sameCar(a, b) {
    if (!a || !b || !a.plate || a.plate !== b.plate) return false;
    if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return false;
    const dt = Math.abs(R.fromLocalInput(a.observedAt) - R.fromLocalInput(b.observedAt));
    return dt <= MERGE.ms && R.metersBetween({ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon }) <= MERGE.m;
  }
  // the queued draft this photo belongs to, nearest in time, or null
  function findMerge(list, r) {
    let best = null, bestDt = Infinity;
    for (const q of queuedOf(list)) {
      if (!sameCar(q, r)) continue;
      const dt = Math.abs(R.fromLocalInput(q.observedAt) - R.fromLocalInput(r.observedAt));
      if (dt < bestDt) { best = q; bestDt = dt; }
    }
    return best;
  }
  // a later photo of the same car, as the re-check record the log already shows
  function recheckOf(base, r, key, thumb) {
    return { at: new Date(R.fromLocalInput(r.observedAt)).toISOString(), lat: r.lat, lon: r.lon, plate: r.plate || '', thumb: thumb || '', photo: key || '' };
  }

  // why a queued draft needs a person before its text is opened ([] = it is ready for one tap)
  function stopsFor(r) {
    const out = [];
    if (!r.street) out.push('Needs an address');
    if (!r.plate) out.push('No plate read'); else if (r.plateUnsure) out.push('Check the plate');
    if (r.timeSource === 'file') out.push('No capture time in the photo');
    if (r.locSource === 'signs') out.push('Place guessed from street signs');
    if (r.street) out.push(...R.sendGate(r, R.fixOf(r), Date.parse(r.createdAt) || Date.now()).warn);
    return [...new Set(out)];
  }

  // Reads the files one at a time, never in parallel: the plate reader is single-threaded.
  // deps: prepare(file) -> { r, ... } | null, list() -> reports, add(cand), merge(base, cand), progress(done, total)
  async function ingest(files, deps) {
    const out = { added: [], merged: [], failed: [] };
    for (let i = 0; i < files.length; i++) {
      if (deps.progress) deps.progress(i, files.length);
      let cand = null;
      try { cand = await deps.prepare(files[i]); } catch { cand = null; }
      if (!cand || !cand.r) { out.failed.push(i); continue; }
      const base = findMerge(deps.list(), cand.r);
      if (base) { await deps.merge(base, cand); out.merged.push({ into: base.id, file: i }); }
      else { await deps.add(cand); out.added.push(cand.r.id); }
    }
    if (deps.progress) deps.progress(files.length, files.length);
    return out;
  }

  const api = { MERGE, exifStamp, metaFromExif, queuedOf, sameCar, findMerge, recheckOf, stopsFor, ingest };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTQueue = api;
})(typeof self !== 'undefined' ? self : this);
