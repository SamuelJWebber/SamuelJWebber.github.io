# HANDOFF: TattleTale NYC (`/tattletale/`)

Written 2026-11-30 by the cloud session for WO-R2-TATTLETALE-1. The site-wide HANDOFF is `../HANDOFF.md`;
this file covers the app only. Rewrite it, don't append. This folder is published: nothing personal here.

## State
- Branch `claude/tt-r2-1` of `SamuelJWebber.github.io`. Not merged: merging to `main` publishes the live
  app and is Sam's call. `main` still serves the old app (sw `tt-v4`).
- `SamuelJWebber/tattletale-nyc` did not exist when this was written, so the work sits here under `tattletale/`.

## What WO-R2-TATTLETALE-1 changed
- `lib/report.js` (new, pure): violations, `where`, `smsBody`, `webDescription`, `sendGate`, status rules,
  SR-number parsing, city query URLs, `cityRecord`, `cityMismatch`, `toCSV`. It sets `window.TTReport` and,
  under Node, `module.exports`.
- `lib/store.js` (new): IndexedDB database `tt-tattletale` with stores `tt-reports` (keyPath `id`) and
  `tt-photos` (blobs keyed `<id>`; re-check photos `<id>#k<n>`). The app reads an in-memory copy, so
  `store.all()` stays synchronous. On first start it moves `curb.reports.v1` in, then deletes that key, and
  only after the IndexedDB transaction completes. An unreadable key is left alone. It asks
  `navigator.storage.persist()` on the first save and drops photos with no report on start. Without
  IndexedDB it falls back to the old localStorage key. There is no 400-report cap any more.
- **Location gate.** One tap and quick pick send without review only when the fix behind the block has
  `acc <= 25` m, is at most 15 s old at capture and is within 40 m of the centerline match. Otherwise the
  review screen opens with warn lines. The watcher re-geocodes on every fix (`here.placeAt` = that fix), and
  the chip shows `GPS ±N m` when the fix is rough. Reports store `acc`, `locAt`, `locMatchM`, `locSource`.
  A photo's own EXIF GPS is judged on `GPSHPositioningError` and the map match, not on age. **Unverified on
  Sam's phone:** if Samsung photos lack `GPSHPositioningError`, every shared or chosen photo stops on review
  ("The photo doesn't record how accurate its GPS was"). That is the strict reading of the order. Loosen
  it only on Sam's word.
- **Photo.** The full frame (at most 1920 px, JPEG 0.85) with a caption strip underneath (plate, block, NY
  time) is saved for the one-tap, gallery and re-check paths. The caption is redrawn at send if the plate or
  block changed. "Save photo" sits on the sent bar and in the My reports editor; re-checks have their own
  Save. It uses `navigator.share({files})` where `canShare` allows, else a download. The text ends
  "I have a photo." only when the blob saved, otherwise "Photo not kept." A hand-edited message loses a
  false claim at send.
- **Status.** Opening Messages sets `opened` (`channel: 'sms'`). The 311-website path also sets `opened`
  (`channel: 'web'`), and its modal now asks "I submitted it" / "Not yet". This goes one step past the order,
  which only named Messages: copying the description proves no submission either. A report becomes
  `texted`/`web` when an SR number is saved, "I sent it" is tapped, or the city lookup matches by SR number.
  Stats count only `texted` and `web`, with opened shown as "+N opened, not confirmed". Migrated `texted` rows
  without a ref become `opened`.
- **City record.** With an SR number, the lookup asks for `unique_key=<digits>` alone (SODA simple filter,
  no descriptor, radius or time). It stores `descriptor`, `incident_address`, `cross_street_1/2`, `created`,
  the point, and `match: 'sr'`. A warn line appears when the descriptor or complaint type differs, or the
  point is more than 150 m from the report. Without a ref it keeps the nearest-match fallback, labelled
  "Possible match, not confirmed", and that never fills in the outcome. Fixed an old bug on the way:
  `311-12345678` used to become `31112345678`; now it is `12345678`.
- CSV adds `channel`, `acc`, `locSource`, `photo`, `match`, `city_descriptor`, `city_address`.
- About gains the gate and photo text and a storage line (reports count, MB used of the quota, whether
  persisted, Safari's 7-day rule). It also says other pages on this origin share the storage area.
- `sw.js` VERSION `tt-v5`, SHELL gains `lib/report.js` and `lib/store.js`. Path, manifest scope and file
  names are unchanged.

## Tests (2026-11-30, Linux cloud box; fixture-proven, not seen live)
- `cd tools/tests && npm install && node --test`: 25 pass. They cover gate cases (acc 60, a 20-second-old
  fix, the edges, unknown values, EXIF), the message with and without a photo, status migration, SR parsing,
  the SR-only URL, the Posted Parking Sign Violation vs Blocked Bike Lane mismatch line, a place mismatch,
  nearest-match labelling, CSV columns, migration of 300 reports (key gone), 500 reports × 200 KB photo,
  photo delete and orphans, persist-once, and the localStorage fallback. fake-indexeddb has no quota, so the
  500-photo test there proves the code path only.
- `node tools/tests/flow.playwright.mjs` (from `tattletale/`): 7 pass in headless Chromium, with a fake
  camera, Playwright geolocation, and every non-localhost request aborted. It covers migration in a real
  browser, a one-tap send with the photo kept (status `opened`), "I sent it" → `texted`, the ±60 m gate
  stopping on review with no text opened, My reports labels and Save photo, the About storage line, and
  500 × 200 KB photos in Chromium's IndexedDB (116 MB of a ~10.8 GB desktop quota; not a phone's quota). The
  live plate read is injected (`cam.live`), because the fake camera shows a test pattern.
- Pages tests: `python -m unittest discover -s tests -v` from the repo root, 10 OK.
- Not tested: a real phone, real 311 replies, the real SODA response for `unique_key=`, iOS Safari, the
  share sheet with files.

## Live check for Sam (after the merge, on the phone)
1. Open `/tattletale/` once online so `tt-v5` installs (an installed app may need one close and reopen).
   My reports should still list every old report. Ones that only opened Messages now say "Text opened, not
   confirmed sent".
2. **Text path:** at a real violation, camera on, tap the violation. If it stops on review with a GPS line,
   that is the gate; tap Text 311. Press Send in Messages. Back in the app the report reads "opened".
   When 311 texts back the SR number, paste it into the sent bar or My reports: it turns "Texted 311".
3. **Photo path:** for a second car, take a photo with the camera app, then "Choose a photo", pick the
   violation, check and send it the same way. Paste its SR number.
4. **Web path (optional third):** "Let me check before texting", then Use the 311 website, submit there,
   tap "I submitted it", and paste the SR number from 311's confirmation.
5. In My reports, open each one and tap Save photo: the photo should have the plate, block and time strip.
6. The next day, open My reports (or tap "Check the city's record"). The city line should say "Matched by
   your 311 number". If 311 filed the text under another descriptor or address, the warn line says so.
   That answers whether texting 311 files cleanly.

## Port to tattletale-nyc after round-1 WO-2
    git format-patch main..claude/tt-r2-1 --relative=tattletale -o /tmp/tt-r2-1
    # in tattletale-nyc:
    git am --directory=dist /tmp/tt-r2-1/*.patch
Tests then belong in the top-level `tests/`, which is never published: move `dist/tools/tests/` there and
fix the two `../../lib/` paths.

## Open, not in this order
- WO-R2-TATTLETALE-2 (batch queue) and -3 (station-house split in Stats) are not started.
- `bus` and `posted_sign` still share `Posted Parking Sign Violation` (WO-3).
- Storage stays per origin: any script on `samueljwebber.github.io` can read it. Only the move to its own
  origin fixes that.
