/* TattleTale NYC: the report log and its photos, in IndexedDB on this phone, in this browser.
   Database "tt-tattletale" holds two stores: "tt-reports" (one record per report, keyed by id) and
   "tt-photos" (full-size JPEG blobs, keyed by report id, re-check photos by "<id>#k<n>").
   The app reads from an in-memory copy, so store.all() stays synchronous; writes go to IndexedDB.
   A classic script: window.TTStore in the browser, module.exports under Node (tools/tests). */
(function (root) {
  'use strict';
  // VER stays 1: a higher version would lock every older release (a rollback) out of the database for good.
  const DB = 'tt-tattletale', VER = 1, REPORTS = 'tt-reports', PHOTOS = 'tt-photos', OLD_KEY = 'curb.reports.v1';
  // photos found with no report, and when they were first found: deleted at a start-up a day later if still so
  const ORPHANS = 'tt-orphan-photos', GRACE = 24 * 3600e3;

  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const done = tx => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error || new Error('aborted')); });
  function openDB(idb) {
    return new Promise((ok, no) => {
      let r; try { r = idb.open(DB, VER); } catch (e) { no(e); return; }
      r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(REPORTS)) db.createObjectStore(REPORTS, { keyPath: 'id' }); if (!db.objectStoreNames.contains(PHOTOS)) db.createObjectStore(PHOTOS); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
    });
  }
  const newestFirst = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  const isQuota = e => e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''));

  // deps: { indexedDB, localStorage, storage (navigator.storage), migrate (report -> report), onFull () }
  function create(deps = {}) {
    const idb = deps.indexedDB, ls = deps.localStorage, st = deps.storage, migrate = deps.migrate || (r => r), onFull = deps.onFull || (() => {});
    let db = null, cache = [], legacy = false, askedPersist = false;
    const s = {
      backend: '', migrated: 0, unsaved: 0, // unsaved: reports in this tab's list that the phone refused to store
      async init() {
        try { if (!idb) throw new Error('no IndexedDB'); db = await openDB(idb); s.backend = 'indexeddb'; }
        catch { legacy = true; s.backend = 'localstorage'; cache = readOld().map(migrate).sort(newestFirst); return cache; }
        const tx = db.transaction(REPORTS, 'readonly');
        cache = (await req(tx.objectStore(REPORTS).getAll())).sort(newestFirst);
        await s.migrateOld();
        return cache;
      },
      // one time: move the old localStorage log in, then delete the old key (only once IndexedDB has it all)
      async migrateOld() {
        if (!ls) return 0;
        let raw; try { raw = ls.getItem(OLD_KEY); } catch { return 0; }
        if (raw == null) return 0;
        let list; try { list = JSON.parse(raw); } catch { return 0; } // unreadable: leave it alone, never destroy it
        if (!Array.isArray(list)) return 0;
        const have = new Set(cache.map(r => r.id)), add = list.filter(r => r && r.id && !have.has(r.id)).map(migrate);
        if (add.length) {
          const tx = db.transaction(REPORTS, 'readwrite'), os = tx.objectStore(REPORTS);
          for (const r of add) os.put(r);
          await done(tx);
          cache = [...cache, ...add].sort(newestFirst);
        }
        try { ls.removeItem(OLD_KEY); } catch {}
        s.migrated = add.length;
        return add.length;
      },
      all() { return cache.map(r => ({ ...r })); },
      get(id) { const r = cache.find(x => x.id === id); return r ? { ...r } : null; },
      async save(r) {
        r.updatedAt = new Date().toISOString();
        const copy = { ...r }, i = cache.findIndex(x => x.id === r.id);
        if (i >= 0) cache[i] = copy; else cache.unshift(copy);
        s.persist();
        if (legacy) return writeOld();
        return write(copy);
      },
      // a report from a saved copy (lib/backup.js): stored as it is, so its own updatedAt still says which copy is newer
      async put(r) {
        const copy = { ...r }, i = cache.findIndex(x => x.id === r.id);
        if (i >= 0) cache[i] = copy; else { cache.push(copy); cache.sort(newestFirst); }
        s.persist();
        if (legacy) return writeOld();
        return write(copy);
      },
      async remove(id) {
        cache = cache.filter(x => x.id !== id);
        if (legacy) return writeOld();
        try {
          const tx = db.transaction([REPORTS, PHOTOS], 'readwrite');
          tx.objectStore(REPORTS).delete(id);
          const ps = tx.objectStore(PHOTOS); ps.delete(id); ps.delete(rangeOf(id));
          await done(tx);
        } catch { return false; }
        pending.delete(id); await flush(); // the room a delete makes goes first to reports the phone refused before
        return true;
      },
      // full-size photo evidence
      async putPhoto(key, blob) {
        if (legacy || !db || !blob) return false;
        s.persist();
        try { const tx = db.transaction(PHOTOS, 'readwrite'); tx.objectStore(PHOTOS).put(blob, key); await done(tx); return true; }
        catch (e) { if (isQuota(e)) onFull(); return false; }
      },
      async getPhoto(key) {
        if (legacy || !db) return null;
        try { const tx = db.transaction(PHOTOS, 'readonly'); return (await req(tx.objectStore(PHOTOS).get(key))) || null; } catch { return null; }
      },
      async photoKeys() {
        if (legacy || !db) return [];
        try { const tx = db.transaction(PHOTOS, 'readonly'); return await req(tx.objectStore(PHOTOS).getAllKeys()); } catch { return []; }
      },
      async delPhoto(key) {
        if (legacy || !db) return;
        try { const tx = db.transaction(PHOTOS, 'readwrite'); tx.objectStore(PHOTOS).delete(key); await done(tx); } catch {}
      },
      // Photos whose report is gone (a draft that was never saved, a crash mid-save). A photo is kept before its report
      // is saved (the check screen keeps it as soon as it is taken, the queue just before the draft), and that draft can
      // be open in another tab, of this release or an older one. So a photo is deleted only when an earlier start-up,
      // at least GRACE before, already found it with no report (the first sighting is noted in localStorage), and the
      // reports are read from the database, not from this tab's copy, which another tab may have outdated.
      // waiting: the id of a report that is on the check screen and in no list yet (app.js, WAIT_KEY): its photo stays.
      async dropOrphanPhotos(now = Date.now(), waiting = '') {
        if (legacy || !db) return 0;
        const reports = await req(db.transaction(REPORTS, 'readonly').objectStore(REPORTS).getAll());
        const ids = new Set(reports.map(r => String(r.id))), refs = new Set(); if (waiting) ids.add(String(waiting));
        for (const r of reports) for (const k of Array.isArray(r.rechecks) ? r.rechecks : []) if (k && k.photo) refs.add(String(k.photo));
        const owned = k => ids.has(k) || refs.has(k) || (/#k\d+$/.test(k) && ids.has(k.replace(/#k\d+$/, '')));
        let seen = {}; try { seen = JSON.parse((ls && ls.getItem(ORPHANS)) || '{}') || {}; } catch { seen = {}; }
        const tx = db.transaction(PHOTOS, 'readwrite'), os = tx.objectStore(PHOTOS);
        const keys = await req(os.getAllKeys()), next = {}; let n = 0;
        for (const k of keys) {
          const key = String(k); if (owned(key)) continue;
          const first = Number(seen[key]) || now;
          if (ls && now - first >= GRACE) { os.delete(k); n++; } else next[key] = first;
        }
        await done(tx);
        try { if (ls) { if (Object.keys(next).length) ls.setItem(ORPHANS, JSON.stringify(next)); else ls.removeItem(ORPHANS); } } catch {}
        return n;
      },
      persist() {
        if (askedPersist || !st || !st.persist) return; askedPersist = true;
        Promise.resolve().then(() => st.persisted ? st.persisted() : false).then(p => p || st.persist()).catch(() => {});
      },
      async estimate() {
        const out = { backend: s.backend, reports: cache.length, persisted: null, usage: null, quota: null };
        try { if (st && st.estimate) { const e = await st.estimate(); out.usage = e.usage; out.quota = e.quota; } } catch {}
        try { if (st && st.persisted) out.persisted = await st.persisted(); } catch {}
        return out;
      },
    };
    // Reports the phone refused (storage full) stay in this tab's list and are written again after the next write that
    // works (a delete that makes room, a smaller save), so the warning is not followed by a silent loss at the next start.
    const pending = new Set(); let flushing = false;
    async function write(copy) {
      try { const tx = db.transaction(REPORTS, 'readwrite'); tx.objectStore(REPORTS).put(copy); await done(tx); }
      catch (e) { if (isQuota(e)) { pending.add(copy.id); s.unsaved = pending.size; onFull(); } return false; }
      pending.delete(copy.id); await flush(); return true;
    }
    async function flush() {
      if (flushing || !pending.size) { s.unsaved = pending.size; return; }
      flushing = true;
      try {
        for (const id of [...pending]) {
          const r = cache.find(x => x.id === id); if (!r) { pending.delete(id); continue; }
          try { const tx = db.transaction(REPORTS, 'readwrite'); tx.objectStore(REPORTS).put({ ...r }); await done(tx); pending.delete(id); } catch { break; }
        }
      } finally { flushing = false; s.unsaved = pending.size; }
    }
    const KR = deps.IDBKeyRange || root.IDBKeyRange;
    // a report's second-look photos, "<id>#k<n>" (not "<id>#<anything>": that could be another report's own id)
    const rangeOf = id => KR.bound(id + '#k', id + '#k￿');
    function readOld() { try { const l = JSON.parse((ls && ls.getItem(OLD_KEY)) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } }
    function writeOld() { try { ls.setItem(OLD_KEY, JSON.stringify(cache.slice(0, 400))); return true; } catch { onFull(); return false; } }
    return s;
  }

  const api = { create, DB, REPORTS, PHOTOS, OLD_KEY, ORPHANS, GRACE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTStore = api;
})(typeof self !== 'undefined' ? self : this);
