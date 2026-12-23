# HANDOFF: TattleTale NYC (`/tattletale/`)

Rewritten 2026-12-22 near the end of that night's run (two assistants share this file; rewrite it, never append).
The site-wide HANDOFF is `../HANDOFF.md`. The night's own state file is `BURN-2026-12-22.md` (the run before:
`BURN-2026-12-15.md`); the plate reader's numbers of 2026-12-08 are in `README.md` ("Plate benchmark") and in this
file's history. Nothing personal in here.

## State on 2026-12-22
- **Live on `main`: service worker `tt-v14`** (since 2026-12-08). Nothing of the work below is published.
- **Branch `claude/burn-2026-12-22`** (cut from `claude/burn-2026-12-15` at ee4f283; that line goes back to
  `claude/burn-2026-12-09`, cut from `main` at 889ba61) holds everything since: "After 311" and the record (12-09),
  the rounds of 12-15 and 12-22. It is **`tt-v16`** (bumped 2026-12-22 for Check this phone and that night's cover
  and After 311 changes). Merging it into `main` publishes it; that is the owner's decision. `BURN-2026-12-22.md`
  lists what is merged and rerun.
- **Nothing has been seen on a phone, by anyone. Nothing was ever sent to 311.** Every figure is from a laptop,
  fixtures in headless Chromium, public data, or (once) the live city data.

## What the branch changes for a rider (against the live release)
- **One tap is stricter.** Besides a sure plate and a sure place, the same plate must be read again from a frame
  captured after the photo, so the car before's plate cannot go out with the next car's photo. Since 2026-12-22 the
  frame, photo, read and tap times are on the phone's steady clock (`performance.now`), so a clock change cannot make
  an old read count. A plate one character added, dropped or changed from one texted in the last 30 minutes (edit
  distance 1; 2 stopped every fleet van numbered in sequence in the browser test), from within 40 m or, with no GPS
  on either, the same street in the same borough, stops on the check screen. A reader that dies or does not answer
  (10 s for a camera read, 60 s for others) is restarted once; a second failure stops it with "The plate reader
  stopped. Reload the app." and no tap opens a text by itself. **Chosen photos** (gallery or share menu) go out in
  one tap on a single still read that is sure on its own: no second frame, no read after the photo. One line under
  the camera says what a tap will do; the check screen's first line says why it stopped; the buttons no longer move
  under the thumb; the 311 website steps are in the order the rider does them.
- **After 311** (My reports): a 311 number is not the key of the city's open data, so the app finds the city's row
  by time and place: 150 m, from 15 minutes before the text or website was opened to 6 hours after it, or after "I
  sent it" when that tap came within 12 hours of the opening; a later tap does not move the search and the panel
  says so. Also enforced on the phone. It asks for 50 rows, lists the 20 nearest; a cut-off search says there may be
  more. One row is a possible match until the rider picks it; a pick can be taken back. A row picked for one report
  is shown as taken on the others and can be moved; "Save my records as a file" writes one city row once. The
  city's closing words are quoted word for word; the labels are "Police saw no criminal violation" and "Corrected,
  no ticket" (older saved reports hold "Gone when police came" and "Moved along, no ticket": read through
  `TTReport.labelOf`, never rewritten unasked). The publishing delay is seen once, not measured, wherever it appears.
- **The record** ("closed, and still there"): two photos with plates and faces covered, the reported plate also at
  the box where the app's reader read it (a box under 8 by 4 px, or one that is no box, is not a cover); a photo whose
  plate cover cannot be checked is left out until the rider draws a cover at least plate-sized (2% by 1% of the
  photo's width) or says no plate shows ("No plate shows" lets it in on the rider's word alone, a choice, with a line
  saying the reader did not check its plate); a warning that the app "sometimes" does not cover a face behind a
  windshield or window, with the figure (5 of 21), and a tick before Share; a match the rider has not picked is
  never graded better than "fair".
- **Check this phone** (About, or `#check`; new 2026-12-22): a page that turns a first opening on a phone into
  figures; nothing is sent. What it measures is under "Only a real phone can tell" below.
- **Saved data:** a photo with no report is cleared only when still unclaimed a day later; a saved copy is checked
  against its checksums before anything is brought in; a report a full phone refused is written again when there
  is room. The app opens even when the After 311 scripts fail to load. Data saved by older releases: a city row
  `tt-v14` found by 311 number is read as a possible match ("Not mine", looked at again, its outcome not counted
  until picked); a look `tt-v15` cut off at 20 rows reads "at least 20"; a record whose row went to another report
  is said out of date and kept in the saved file (c609468; fixture-proven).

## Tests (2026-12-22, a Windows laptop, Node 24, Chromium via Playwright 1.64; `BURN-2026-12-22.md` has the last counts)
- Setup: `cd tools/tests && npm install && npm install --no-save playwright@1.64 && npx playwright install chromium`.
- `node --test` there: **239 of 239** at e48198e (2 s). From `tattletale/`, browser suites run tonight:
  `followup.playwright.mjs` 82 of 82 at 1041c59 (at 040013a one step failed, a fault in the test);
  `phonecheck.playwright.mjs` 9 of 9 with Chromium's fake camera at e48198e (8 of 8 with none at 86734f2);
  `update.playwright.mjs` 16 of 16 (the update from the live release keeps every saved report, photo and setting;
  fixture-proven, `tt-v14` and `tt-v15` to `tt-v16`; run while code was still changing); `flow.playwright.mjs` 45
  of 45 at 1041c59 (an earlier run had 8 failures from a two-character repeat rule, since cut to one);
  `rider.playwright.mjs --size 375x812 --out <folder>` (the walk) 52 screens, no errors. Update and the walk were
  not rerun after tonight's fixes.
- `live-followup.playwright.mjs` is run by hand only: at most 6 requests to NYC Open Data, through Node with a
  plain `User-Agent`, stopping at the first 403 or 429. Run once, 2026-12-15: 4 requests, all answered.
- `node tools/phone-preview.mjs`: serves this copy at `http://localhost:8377/tattletale/` on this computer only;
  with the phone on a USB cable and `adb reverse tcp:8377 tcp:8377` the phone can try it without publishing.
  Not tried with a phone.

## Hiding plates and faces in a record (`tools/bench/HIDING-SPEC.md`, `HIDING-RESULTS.md`)
- Plates: 67 of 67 held-out labelled plates fully covered (daylight, plate the main subject, photos the detector
  was chosen on; 49 of the 67 photos are one series). Not a figure for photos let in by "No plate shows" or a
  rider's own cover, which are the photos where the reader failed. All 222 covered (recorded boxes, 2026-12-10).
- Faces, second and third measurements (2026-12-15): rules before numbers, held-out sets labelled by raters who built
  nothing. Third (the covers as they are): **2 of 69 faces left visible** (95% 0.8 to 10.0%), both in shadow behind
  glass (drivers); no picture more than 25% covered.
- **Fourth measurement, 2026-12-22, held out:** 35 photos of people behind glass and in cars, labels frozen before
  scoring by the raters' own record, outside git (the label file's hash first appears in the results commit
  0d9cb7a), scored once: **3 of 69 left visible** (95% 1.5 to 12.0%); behind glass 1 of 13; in the reported car 1
  of 25. The choice frozen on development photos (glass rule 1, a lower face floor inside a car's glass) left the
  same three, so nothing shipped; rules 2 to 4 are in the code, off. A third person looked through the 35 covered
  pictures: no recognisable face, no readable plate; two pictures ruined by covers (about 80% and 60%).
- **Across all four sets: 5 of 21 faces behind glass stayed visible, against 2 of 307 others.** The warning says
  "sometimes" and leads with the reported car's windshield.
- The photos and labels stay outside the repository (public Commons photos; source lists beside them).

## Only a real phone can tell (Android, Chrome)
First thing on the phone: About > Check this phone (or `#check`). Press each of the six buttons, then Copy results
and pass the text on. It times items 1 and 4 (a live read of the invented test plate TST4567 against the 1.8 s a tap
waits; covering one drawn picture the size of a kept photo through the real detectors, speed only) and reads 6 (the
browser's quota and whether it agreed to keep the data), the camera's resolution, frame rate and lens, and whether
Messages opens with a text filled in (a test text with no number; the rider says what opened). Nothing is sent; the
copy holds figures only (browser and system by family and major version, no report counts). Seen in headless
Chromium on the laptop only, never on a phone. Its reader verdict is judged on the 1-in-10 slow read: twice it inside
the 1.8 s (no read over, none lost) = one tap usually works on the test plate; the median inside = often stops on
the check screen; the median over = usually stops. It says the test plate is the best case (one large drawn plate,
the camera off): street reads are slower by an amount not measured.
1. **How long a live read takes.** One tap needs a read of a frame captured after the photo within 1.8 s
   (`TAP_WAIT_MS` in `app.js`). If reads take much over a second, most taps will stop on the check screen saying
   "The plate was not read again after the photo"; then raise it (the burst plus the wait must stay under about
   4 s: Chrome counts a tap as the rider's for about 5).
2. **Whether a text to 311-692 files a parking complaint at all.** The city documents the website, the app and the
   phone for this, not texts. `FIRST-REPORTS.md` is the script for the first two or three real reports.
3. Whether the city's row then appears under After 311 a day or two later, alone or among several.
4. The record: how long covering two photos takes (11 to 14 s on the laptop), whether drag-to-cover and the
   full-size view work with a finger, whether the share sheet takes the picture.
5. From before: whether the dark rules fire (the phone brightens its own video), whether four 4K frames at a time
   are too heavy, Anti-blur, Phone camera, Light, zoom, heat, plates at 3 to 8 m, real New York and New Jersey
   plates ("Bad read" on every miss; About saves them as a .zip for `tools/bench`).
6. Storage: Chrome's real quota and eviction on the phone; a save surviving the app being killed.

## Unverified, or known and left
- **No real rider report has been matched to a city row yet.** The live look placed a made-up report at a real
  row's point. A "strong" possible match needs the only row, not cut off, within 60 m, logged after the text was
  opened and within 30 minutes of the later time, and the two times within an hour. Limits left: a stranger's row
  logged within 30 minutes after the opening still reads as strong; at a busy spot a late sender's own row can fall
  beyond the 50; a city row logged in the repeated hour when daylight time ends (1:00 to 1:59 AM) is read as the
  first of the two hours, so the rider's own row can be dropped from the candidates (one hour a year; not fixed).
- A misread the reader repeats in every frame (TST1284 for TST1234 from one parked car at one angle) passes every
  one-tap check and goes out in one tap: agreement between frames and the read after the photo check which car it
  is, not the characters (red team 2026-12-22, fixture-proven); the only figure for it is the reader benchmark's
  wrong-among-would-send, and the text shows the plate before Send.
- Going back to tt-v14 with a connection lets its own look-up overwrite the city row of reports tt-v16 matched; the
  pick survives in `follow.pick` and returns at the next look, but only within 14 days of sending.
- After a half-failed update the new app code runs under the old service worker: the app keeps working, but files it
  did not fetch on that visit (`redact-worker.js`, `check/test-plate.png`) are missing offline until the next visit
  with a connection, so a record then leaves its photos out.
- iOS Safari was never run. The idling video flow was not exercised. Fonts still load from Google.
- The photo gate fails closed: when the reader cannot find the plate again at record time, the photo is out until
  the rider draws a plate-sized cover or says no plate shows. On a phone where the reader often misses, that will
  happen often. Undo: revert commit 9207688.
- Two cars whose plates are one character apart (added, dropped or changed), texted within 30 minutes from within
  40 m (or the same street, with no GPS): the second stops on the check screen. A misread of two characters is not
  caught by this rule.
- Rule (b) of the size limits would drop a real face larger than a quarter of the picture's shorter side when it
  scores under 0.8: no measured photo holds one.
- With storage full, queued drafts are saved without their photo, and the message repeats once per refused write.
- The plate detector's licence caveat (GPL training code) stands as `NOTICE.md` states it. The face detector is
  YuNet (MIT); its training set's own terms were not checked.
- `research/closed-still-there/`: a pre-registered study of NYPD's closings in the public 311 data (spec committed
  2026-12-10 before any request), finished 2026-12-15: `STUDY-RESULTS.md` (23 tables on 629,843 complaints) and
  `EVIDENCE-DESIGN.md`, whose nine proposals for the app's words and thresholds are not applied yet.

## Still open from before (the owner's)
- **Its own home.** Storage belongs to a web address, and here every dashboard's scripts can read the plates. A
  private repository and an address of its own are the owner's to create; then `/tattletale/` becomes a mover page.
- **A pooled record of "closed, and still there"** (design only, no backend): `research/closed-still-there/`.
