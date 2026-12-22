# HANDOFF: TattleTale NYC (`/tattletale/`)

Rewritten 2026-12-15 at the end of that day's run (two assistants share this file; rewrite it, never append). The
site-wide HANDOFF is `../HANDOFF.md`. The day's own state file is `BURN-2026-12-15.md`; the plate reader's numbers
of 2026-12-08 are in `README.md` ("Plate benchmark") and in this file's history. Nothing personal in here.

## State on 2026-12-15
- **Live on `main`: service worker `tt-v14`** (since 2026-12-08). Nothing of the work below is published.
- **Branch `claude/burn-2026-12-15`** (cut from `claude/burn-2026-12-09`, which was cut from `main` at 889ba61) holds
  everything since: "After 311" and the record (12-09), and today's rounds. It is **`tt-v15`**. Merging it into
  `main` publishes it; that is the owner's decision. `BURN-2026-12-15.md` lists what is merged and rerun.
- **Nothing has been seen on a phone, by anyone. Nothing was ever sent to 311.** Every figure is from a laptop,
  fixtures in headless Chromium, public data, or (once) the live city data.

## What the branch changes for a rider (against the live release)
- **One tap is stricter.** Besides a sure plate and a sure place, the same plate must be read again from a frame
  captured after the photo, so the car before's plate cannot go out with the next car's photo; a plate one
  character off one texted in the last 30 minutes from the same spot stops on the check screen. One line under the
  camera says what a tap will do; the check screen's first line says why it stopped; the buttons no longer move
  under the thumb; the 311 website steps are in the order the rider does them.
- **After 311** (My reports): a 311 number is not the key of the city's open data, so the app finds the city's row
  by time and place (150 m, from 15 minutes before the text or the website was opened to 6 hours after the later
  of that and the time the rider said it was sent, also enforced on the phone; since 2026-12-22) and calls
  it a possible match until the rider picks it; a pick can be taken back. The city's closing words are quoted word
  for word; the labels are "Police saw no criminal violation" and "Corrected, no ticket" (older saved reports hold
  "Gone when police came" and "Moved along, no ticket": read through `TTReport.labelOf`, never rewritten unasked).
- **The record** ("closed, and still there"): two photos with plates and faces covered, the reported plate also at
  the box where the app's reader read it; a photo whose plate cover cannot be checked is left out until the rider
  covers it or says no plate shows; a warning with the measured figures and a tick before Share; a match the rider
  has not picked is never graded better than "fair".
- **Saved data:** a photo with no report is cleared only when still unclaimed a day later; a saved copy is checked
  against its checksums before anything is brought in; a report a full phone refused is written again when there
  is room. The app opens even when the After 311 scripts fail to load.

## Tests (2026-12-15, a Windows laptop, Chromium via Playwright 1.64; see `BURN-2026-12-15.md` for the last counts)
- Setup: `cd tools/tests && npm install && npm install --no-save playwright@1.64 && npx playwright install chromium`.
- `node --test` there (unit, about 190 tests, 2 s). From `tattletale/`: `node tools/tests/flow.playwright.mjs`,
  `followup.playwright.mjs`, `update.playwright.mjs` (the update from `origin/main` to this copy: reports, photos,
  queue, second looks, bad reads, settings compared byte for byte; a half-failed update; two tabs; going back),
  `rider.playwright.mjs --size 375x812 --out <folder>` (the walk, every screen photographed).
- `live-followup.playwright.mjs` is run by hand only: at most 6 requests to NYC Open Data, through Node with a
  plain `User-Agent`, stopping at the first 403 or 429. Run once, 2026-12-15: 4 requests, all answered.
- `node tools/phone-preview.mjs`: serves this copy at `http://localhost:8377/tattletale/` on this computer only;
  with the phone on a USB cable and `adb reverse tcp:8377 tcp:8377` the phone can try it without publishing.
  Not tried with a phone (no `adb` on the laptop that day).

## Hiding plates and faces in a record (`tools/bench/HIDING-SPEC.md`, `HIDING-RESULTS.md`)
- Plates: 67 of 67 held-out labelled plates fully covered (daylight, plate the main subject, photos the detector
  was chosen on). All 222 still covered after today's changes (recorded boxes).
- Faces, second measurement: rules before numbers; tuned on 26 photos; **held out, 30 photos, a rater who built
  nothing: 1 of 93 faces left visible** (95% 0.2 to 5.8%), 4 of 93 before the tuning. It cost covered area: 9 of
  those 30 pictures more than half black.
- Third measurement: boxes of impossible size are dropped and covers joined only above an overlap of 0.3. On the
  56 development pictures (tuned on): pictures more than half covered 9 -> 0, the same faces and all plates hidden.
  **Held out, 30 further photos, a rater who built nothing: 2 of 69 faces left visible** (95% 0.8 to 10.0%), both
  in shadow behind glass (drivers); no picture more than 25% covered. The record screen's warning quotes this.
  Every face missed in all three measurements is dark and behind glass: **4 of the 8 faces behind glass stayed
  visible, against 0 of 251 others.** A driver behind the windshield of the reported car is the app's own scene,
  so the warning leads with it. Nothing was tried to make the detector see through glass.
- The photos and labels stay outside the repository (public Commons photos; source lists beside them).

## Only a real phone can tell (Android, Chrome). About > "The plate reader" prints what the camera gave the app
1. **How long a live read takes.** One tap now needs a read of a frame captured after the photo within 1.8 s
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
  row's point. Since 2026-12-22 the search runs from 15 minutes before the text or the website was opened to 6
  hours after the later of that and the time the rider said it was sent ("I sent it", or a pasted 311 number);
  the app does not know when 311 received it. The query asks for at most 50 rows, earliest first, keeps the 20
  nearest in time and place, and the panel says when the search was cut off. A city row picked for one report
  is shown as taken on another, with "Move it to this report"; every time-and-place match says "It may be
  someone else's complaint about the same place". A "strong" possible match needs the only row, not cut off,
  within 60 m, logged after the text was opened and within 30 minutes of the later time, and the two times
  within an hour. Limits left: a stranger's row logged within 30 minutes after the opening still reads as
  strong; with a very late "I sent it" and over 50 rows the latest rows are the ones dropped. How long a
  complaint takes to appear in the city's data is not measured (seen once, 2026-12-09: 20 to 44 hours).
- iOS Safari was never run. The idling video flow was not exercised. Fonts still load from Google.
- The photo gate fails closed: when the reader cannot find the plate again at record time, the photo is out until
  the rider covers it or says no plate shows. On a phone where the reader often misses, that will happen often.
  Undo: revert commit 9207688.
- Fleet vans with plates one character apart, parked together, stop on the check screen (the near-duplicate rule).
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
