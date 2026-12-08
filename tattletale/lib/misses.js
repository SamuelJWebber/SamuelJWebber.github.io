/* TattleTale NYC: plates the reader got wrong, kept on this phone so the same pictures can be replayed later.
   "Bad read" on the check screen saves the picture as the reader saw it, what the reader said, the plate the rider
   typed (if they did) and the camera's settings. Nothing here is ever sent anywhere: it leaves the phone only when
   the rider saves it as a .zip, and that file is laid out for tools/bench (pictures plus labels.csv).
   A database of its own ("tt-misses"), so the report log's database is never upgraded or touched.
   A classic script: window.TTMisses in the browser, module.exports under Node (tools/tests). */
(function (root) {
  'use strict';
  const DB = 'tt-misses', STORE = 'misses', MAX = 100;
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const done = tx => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error || new Error('aborted')); });
  const clean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  // deps: { indexedDB }
  function create(deps = {}) {
    const idb = deps.indexedDB; let db = null;
    const open = () => db ? Promise.resolve(db) : new Promise((ok, no) => {
      if (!idb) { no(new Error('no IndexedDB')); return; }
      const r = idb.open(DB, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = () => { db = r.result; ok(db); }; r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
    });
    const all = async () => { const d = await open(); return (await req(d.transaction(STORE, 'readonly').objectStore(STORE).getAll())).sort((a, b) => String(a.at).localeCompare(String(b.at))); };
    const put = async rec => { const d = await open(), tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(rec); await done(tx); };
    return {
      MAX,
      // rec: { blob (JPEG), w, h, read, shown, truth, truthState, camera, source }. -> its id, or '' when the list is full
      async add(rec) {
        if ((await all()).length >= MAX) return '';
        const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        await put({ ...rec, truth: clean(rec.truth), id, at: new Date().toISOString() });
        return id;
      },
      // the plate the rider says it is, once they have typed it
      async setTruth(id, plate, state) { const d = await open(), rec = await req(d.transaction(STORE, 'readonly').objectStore(STORE).get(id)); if (!rec) return false; await put({ ...rec, truth: clean(plate), truthState: state || rec.truthState || '' }); return true; },
      async list() { return all(); },
      async count() { try { const d = await open(); return await req(d.transaction(STORE, 'readonly').objectStore(STORE).count()); } catch { return 0; } },
      async bytes() { try { return (await all()).reduce((n, r) => n + (r.blob ? r.blob.size : 0), 0); } catch { return 0; } },
      async clear() { const d = await open(), tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).clear(); await done(tx); },
      // One .zip a person can unzip and hand to tools/bench: the pictures, labels.csv (the plate where the rider typed
      // one, blank where a person still has to), and misses.json with what the reader said for each.
      // zipStore: TTBackup.zipStore. -> { blob, name, count } or null when there is nothing to save
      async exportZip(zipStore, now = new Date()) {
        const recs = await all(); if (!recs.length) return null;
        const file = r => `miss-${r.id}.jpg`, q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
        const labels = ['file,plate,state,app_plate', ...recs.map(r => [file(r), r.truth || '', r.truth ? (r.truthState || '') : '', (r.read && r.read.plate) || r.shown || ''].map(q).join(','))].join('\n') + '\n';
        const meta = recs.map(({ blob, ...rest }) => ({ ...rest, file: file(rest), bytes: blob ? blob.size : 0 }));
        const readme = 'Plates TattleTale NYC read wrongly, kept from this phone for testing.\n\nEach .jpg is the picture as the reader saw it. labels.csv has the plate where it was typed in the app;\nfill in the blank ones by looking at the picture. misses.json has what the reader said.\nTo replay them: unzip this somewhere outside the code, then run\n  node tools/bench/bench.mjs <that folder>\nThese are pictures of real cars and plates. Keep the file private, and never put it in a public repository.\n';
        const blob = await zipStore([{ name: 'README.txt', data: readme }, { name: 'labels.csv', data: labels }, { name: 'misses.json', data: JSON.stringify(meta, null, 1) }, ...recs.filter(r => r.blob).map(r => ({ name: file(r), data: r.blob }))], now);
        return { blob, name: `tattletale-bad-reads-${now.toISOString().slice(0, 10)}.zip`, count: recs.length };
      },
    };
  }
  const api = { create, DB, STORE, MAX };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTMisses = api;
})(typeof self !== 'undefined' ? self : this);
