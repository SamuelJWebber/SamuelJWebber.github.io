# HANDOFF: TattleTale NYC (`/tattletale/`)

Written 2026-12-01 by the cloud session for WO-R2-TATTLETALE-2. The site-wide HANDOFF is `../HANDOFF.md`;
this file covers the app only. Rewrite it, don't append. This folder is published: nothing personal here.

## State
- WO-1 is live on `main` (88ef3ab, sw `tt-v5`): IndexedDB store, full photo kept, GPS gate, opened vs sent,
  SR-number match of the city record. Details are in `lib/report.js`, `lib/store.js` and their tests.
- WO-2 (this file's subject) is on branch `claude/tt-r2-2`, **not merged**: merging to `main` publishes the live
  app and is Sam's call. The branch sets sw `tt-v6`.
- `SamuelJWebber/tattletale-nyc` did not exist when this was written, so the work sits here under `tattletale/`.

## What WO-R2-TATTLETALE-2 changed: ride now, report later
- **Pick several.** "Choose photos" (was "Choose a photo") takes many files (`multiple` on the input, and on
  Android's Files picker). One file behaves exactly as before (`fromGallery`, signature unchanged); two or
  more go to the queue. Videos are left out of a batch.
- **Share target.** `sw.js` now stores every shared file under `shared-media-<i>` (it kept only the first).
  `takeShared` reads those keys, plus the old `shared-media` key; one file goes to `fromGallery`, several to
  the queue. Manifest, scope and path are untouched.
- **Queue.** Queued drafts are ordinary reports with `status: 'queued'` in the IndexedDB `tt-reports` store
  (so they survive a reload and use WO-1's photo store; no schema change). Photos are read **one at a time**
  (`TTQueue.ingest`), earliest first: EXIF time and GPS, reverse geocode, the local plate reader, full photo
  kept with its caption strip. The AI assist and the sign-reading fallback are not run for queued photos.
  A "Queue (N)" tab shows the list: thumbnail, plate, block, time, and why a car needs you.
- **Review.** "Review first car" or a row's Review opens the usual check-and-send screen with a bar:
  "Car i of n", Skip, Discard, Back to the list. A car that passes `solidDraft`/`sendGate` opens its text from
  one tap on a violation button; anything else shows the same warn lines as before. After the text opens the
  queue waits on the list ("Press Send there, then come back"); the next car opens when the page becomes
  visible again. Returning opens no text by itself, and one tap opens at most one text. Skip keeps a car in the
  queue; Discard deletes it and its photos; "Just save it" takes it out of the queue as `logged`.
- **Duplicates.** `TTQueue.sameCar`: same plate, within 10 min and 50 m (both photos need a GPS point). The
  later photo is attached to the earlier draft as a re-check (same record My reports already shows) and its
  photo is kept as `<id>#k<n>`.
- **Moved to `lib/queue.js`** (pure, `window.TTQueue` / `module.exports`): the EXIF to meta step out of
  `photoMeta` (`metaFromExif`), `sameCar`, `findMerge`, `recheckOf`, `stopsFor`, `ingest`. `sw.js` SHELL has it.
- Test-only hooks on `window.__curbTest`: `readPlate(file)` (names the plate, as the fixture images are test
  patterns), `smsLog` (every text body opened), `queue` (the ingest result).
- My reports labels a queued row "In the photo queue, not reported". Stats count only `texted` and `web`.

## Tests (2026-12-01, Linux cloud box; fixture-proven, not seen live)
- `cd tools/tests && npm install && node --test`: 33 pass (25 from WO-1, 8 new in `queue.test.mjs`). Photos are
  built in the test by `jpeg.mjs` (a hand-written EXIF APP1 segment) with invented `TST` plates:
  5 files give 5 drafts with never two reads in flight; two same-plate photos 3 min apart merge; 11 min, 60 m,
  different plate, no plate and no GPS do not merge; a photo with no GPS stops with "Needs an address"; a
  bad file is counted and the rest queue; time-zone and blanked-GPS EXIF; the JPEG reads back through the
  app's own EXIF reader.
- `node tools/tests/flow.playwright.mjs` (from `tattletale/`): 10 pass in headless Chromium. New steps: 5
  fixture JPEGs through the real picker (file chooser) reach 5 drafts in 174 to 244 ms on this box (limit
  60 s; the plate reader is stubbed by `readPlate`, so this is not a timing of real OCR); stepping through
  gives exactly one text per tap, returns open no text, Skip keeps and Discard deletes; a merge and a no-GPS
  car that opens no text.
- Pages tests: `python -m unittest discover -s tests -v` from the repo root, 10 OK.
- **Not tested:** a real phone, Android's multi-select Files picker, a multi-file share from the gallery,
  the real plate reader on a batch (speed and accuracy), a real return from Messages (the test dispatches
  `visibilitychange`), iOS Safari, any 311 reply. No 311 call was made.

## Live check for Sam (after the merge, on the phone)
1. Open `/tattletale/` once online so `tt-v6` installs (an installed app may need a close and reopen).
2. Ride (or walk) and take 3 photos of 3 different cars with the camera app. At a stop, open Report, tap
   "Choose photos", pick the 3 from Files (not the Photo Picker: it blanks the GPS).
3. The Queue tab lists 3 cars, each with its own block. Review the first, tap what is wrong, press Send in
   Messages, come back: the second car should open. Repeat. Expect three separate texts, each with its own block.
4. A car with a shaky GPS or an unsure plate should stop on the check screen, not text.
5. Also try sharing 3 photos to TattleTale from the gallery (Android).
6. Two photos of one parked car a few minutes apart should become one draft with "+1 later photo".

## Port to tattletale-nyc after round-1 WO-2
    git format-patch main..claude/tt-r2-2 --relative=tattletale -o /tmp/tt-r2-2
    # in tattletale-nyc:
    git am --directory=dist /tmp/tt-r2-2/*.patch
Move `dist/tools/tests/` to the top-level `tests/` and fix the `../../lib/` paths.

## Open, not in this order
- WO-R2-TATTLETALE-3 (station-house split in Stats) is not started.
- `bus` and `posted_sign` still share `Posted Parking Sign Violation` (WO-3).
- Queued photos are not re-captioned if you edit the plate or block on review (the caption was drawn at
  queue time; the sent text is always current). The "web" path in a queue leaves the car's status `opened` and
  does not advance the queue by itself.
- Storage stays per origin: any script on `samueljwebber.github.io` can read it.
