# HANDOFF: TattleTale NYC (`/tattletale/`)

Written 2026-12-08 by a Claude Code session: the "finish" brief of 12-07, then the 12-08 priority (plates misread or
not found on the phone). The site-wide HANDOFF is `../HANDOFF.md`. Rewrite this file, don't append. Nothing personal.

## State on 2026-12-08
- Live on `main`: WO-1 only (`tattletale/` last changed at 88ef3ab, sw `tt-v5`). Nothing here is merged; no PR is open.
- Newest branch: **`claude/tt-plates-1`** (sw `tt-v12`) = `claude/tt-all-1` + the plate work. It changes only
  `tattletale/` and merges into `main` cleanly. `claude/tt-all-3` = the same + the parked Stats split.
  A merge publishes.
- Every number here is from fixtures or a laptop, **not from a phone**. Nothing was sent to 311.

## Plate numbers
OpenALPR's US photos (222, mostly California; plate 63 to 141 px wide, about what a phone sees at 3 to 6 m), one
laptop, `tools/bench`. Before = the general text reader alone (as live today). After = this branch.

| 222 photos as they are | Exactly right | Wrong | No read | One tap | Wrong among one-tap | Median read |
| --- | --- | --- | --- | --- | --- | --- |
| Before, chosen photo | 116 (52.3%) | 20 (9.0%) | 86 | 94 | 5 (5.3%; 95% range 2.3 to 11.9%) | 7.1 s |
| **After, chosen photo** | **197 (88.7%)** | 22 (9.9%) | 3 | 86 | **1 (1.2%; 0.2 to 6.3%)** | 0.3 s |
| Before, live stand-in (two frames) | 115 (51.8%) | 14 (6.3%) | 93 | 98 | 4 (4.1%; 1.6 to 10.0%) | |
| **After, live stand-in** | **196 (88.3%)** | 23 (10.4%) | 3 | 84 | **1 (1.2%; 0.2 to 6.4%)** | 0.6 s |

Phone-like versions of 45 of those photos (made from the same pixels, not phone photos), chosen-photo path,
exactly right / wrong / no read, then one-tap count and wrong among them:

| Version | Before | After |
| --- | --- | --- |
| Further away (60% size) | 20 / 6 / 19; one tap 15, 3 wrong | 39 / 5 / 1; one tap 13, 0 wrong |
| Further still (45% size) | 12 / 7 / 26; one tap 10, 1 wrong | 31 / 9 / 5; one tap 10, 1 wrong |
| From the side (about 45 degrees) | 14 / 6 / 25; one tap 6, 2 wrong | 43 / 1 / 1; one tap 8, 0 wrong |
| A moving phone (10 px smear) | 7 / 1 / 37; one tap 6, 0 wrong | 9 / 3 / 33; one tap 6, 0 wrong |
| Dusk | 24 / 5 / 16; one tap 18, 2 wrong | 37 / 3 / 5; one tap 15, 0 wrong |
| Night | 8 / 4 / 33; one tap 7, 1 wrong | 10 / 7 / 28; one tap 5, 0 wrong |
| All six (270) | 85 / 29 / 156; one tap 62, 9 wrong | 169 / 28 / 73; one tap 57, 1 wrong |

- **The bar** (under 2% wrong among one-tap plates): before 5 of 94 (5.3%), a miss. After 1 of 86 (1.2%) on the
  photos and 1 of 57 on the phone-like versions: 2 of 143 in all (1.4%; before 14 of 156, 9.0%). Under 2% as a
  figure, not yet shown: that takes 189 one-tap plates with none wrong. "Wrong" in the tables includes plates
  shown with a warning for checking. A smeared frame (9 of 45) and night (10 of 45) stay hard for any reader:
  skipping smeared frames, the sharpest of three, zoom and Light are the answer there, and only a phone can show it.
- The two one-tap misses after: a 5 read as B by both readers, and a V read as U at 45% size.
- **One tap now needs:** the plate reader and the general reader read the same characters; the weakest is at least
  80% likely; a known format; no second plate of similar size in view; on the live camera, a second frame that read
  the same. Formats never change a character. Below 40% on the weakest character no plate is shown at all.
- **Still no NY or NJ number.** No public set of them has typed plates under a usable licence without an account
  (nearest: Roboflow `reported/license-plates-7rhxw`, MIT, needs a free account, which is Sam's).
- **The app's own camera path, simulated** (a benchmark photo played as the camera, plate mid-frame), 30 scenes:
  the plate shown was right in 27; 15 went out in one tap, none wrong, about 1.2 s after the camera saw the plate;
  the 3 wrong ones (Z for 2, O for 0, 3 for E) all stopped on the check screen.

## Why it failed on the phone (read from the code; no phone was in hand)
1. The reader was handed the whole frame shrunk to 1280 px. A plate 5 m away is then 45 to 60 px wide and its
   characters about 12 px tall: too small for a reader of general text.
2. It asked the camera for 1920x1440, never for more, and never for a still: a tap read one video frame, sharp or not.
3. It read parts of the frame the viewfinder does not show, so it could pick a car the rider was not looking at.
4. A plate stayed "live" for 8 s, long enough to carry over to the next car. No zoom, no light, no sign of what it saw.
5. The general text reader finds the right plate somewhere in its output for only 64% of these photos.

## What changed (`claude/tt-plates-1`)
- **Reader:** a plate detector (YOLOv9-t 384, open-image-models, MIT, 7.8 MB) finds the plate; a plate reader
  (fast-plate-ocr CCT-S v2, MIT, 5.3 MB) reads it; the old reader reads the same crop as a second opinion and is the
  fallback. The plate that is large and central wins, not the surest box. First download is now about 40 MB.
- **Camera:** asks for 4K and continuous focus; reads only what the viewfinder shows, at full detail; skips smeared
  frames; keeps the sharpest of three on a tap; takes a full-size still when a plate needs checking; pinch or 2x/3x
  to zoom (the camera's own zoom where offered, else a crop); Light; Lens when several rear lenses are listed; tap to
  focus; a box round the plate found; a plate read expires after 3 s.
- **Bad read:** a button on the check screen keeps the picture, the reader's answer and the plate then typed, on the
  phone only (`lib/misses.js`, its own database). About saves them as a .zip that `tools/bench` replays.
- `tools/bench`: `--variants` (phone-like versions), `--reader text` (the old reader, for before and after).

## Only a real phone can tell (Sam, S24 Ultra, Chrome). About > "The plate reader" prints what the camera gave
1. The video size granted (4K asked), which lens, and whether Lens lists a telephoto one.
2. Whether zoom is the camera's own (real detail) or absent, and whether Light works.
3. Whether the full-size still arrives in 1.2 s, its size, and whether the preview stutters (switch in About).
4. How long one read takes (About shows the last one; 0.3 to 0.6 s on the laptop) and whether the phone gets hot.
5. Whether plates at 3 to 8 m, at dusk and at night are now found: tap "Bad read" on every miss, then save the .zip.

## Branches, all on origin, none merged
- `claude/tt-plates-1`: everything below plus plates. Or piece by piece: `tt-finish-1` (review fixes), `tt-r2-2b`
  (photo queue), `tt-export-1` (copy out and in), `tt-bench-1` (benchmark), together as `tt-all-1`.
- **Parked, needs a decision:** `tt-r2-3`, the Stats split (street complaints apart from seven police station
  houses). WO-3's test fails for bike lanes (266 of 19,883 closed in under 5 minutes either way; 13 complaints near
  the station houses). For Blocked Sidewalk it matters: 8.3% under 5 minutes overall, 0.56% on the street (the app's
  own query, seen live 12-08). Recommended: yes. `tt-all-3` has it with everything else.

## The other phone checks (only Sam)
1. Send two or three real reports and paste the 311 numbers: does a text file the right complaint at the right
   address? Never checked. Next day My reports should say "Matched by your 311 number" with no warning line.
2. After a merge: three photos from one ride through "Choose photos" and the queue; About > "Save a copy".

## Unverified
- Everything on a real phone, above all the camera. iOS Safari was never run. NY and NJ plates.
- The new models' licences are MIT for both projects; the detector's architecture (YOLOv9) has a GPL reference
  implementation, and which code trained these weights is not stated upstream. Flagged, not resolved.
- NYC Open Data answered 503 to 6 of 15 requests on 12-07/08; the live Stats page may be failing for riders at times.
- The idling video flow and the 311 form link were not exercised. Fonts still load from Google.

## Tests (2026-12-08, a Windows laptop, Chromium via Playwright 1.64.1; all pass)
- `claude/tt-plates-1`: `node --test` 58, flow 17 steps, bench self-test OK. `claude/tt-all-3` (sw `tt-v13`): 67 and
  18. Pages tests: 10 OK.
- Earlier branches: `tt-finish-1` 25 / 9, `tt-r2-2b` 33 / 10, `tt-export-1` 36 / 8, `tt-bench-1` 32, `tt-r2-3`
  34 / 8, `tt-all-1` 51 / 13, `tt-all-2` 60 / 14. On `tt-r2-2b`, `tt-export-1` and `tt-r2-3` the flow test still
  uses Python's `http.server`, which drops connections under load: run it again if every step fails.
- Setup: `cd tools/tests && npm install && npm install --no-save playwright && npx playwright install chromium`.

## Its own home: the plan (nothing executed)
Storage belongs to a web address, and on `samueljwebber.github.io` every dashboard's scripts can read the plates.
1. **Sam:** create the private repo `tattletale-nyc` and choose an address. A second Pages repo with no custom domain
   is the same origin, so it needs a domain or another host (Cloudflare Pages, Netlify): an account or a purchase.
2. Agent: copy the `tattletale/` tree to the new repo's `dist/`, tests to a top-level `tests/`, add CI, deploy.
3. `/tattletale/` stays as a mover page, not a redirect: only a page at the old address can read the old reports.
   It offers "Save a copy of everything" (built) and links to the new address for "Bring in a saved copy".

## Design only: a pooled record of "closed, and the car was still there" (no backend built)
- New: prior work shows complaints rarely end in tickets; nobody counts closures that a later photo contradicts.
- A row, sent only when the rider opts in per report: block (no house number, no GPS point), type sent and type 311
  filed, 311's logged time, NYPD's closing time and text, the re-check (minutes after closing; still there, gone or
  unclear; metres moved), the 311 number, a hash of the photo. Never a plate, a photo, an id or notes.
- "Gone" re-checks are stored too, or there is no denominator. The pool never sees the photo: a row is a claim.
- Where: a small write-only service that checks each row against NYC Open Data, keeps no IP addresses and
  publishes a dated CSV a week later. Risks: a rider's rows are a commute diary (publish late, round times, show
  the precinct until a block has several riders); a block and a time can point at one car without a plate.
- Needs first: test 1 passed, the app at its own address, Sam's yes to running a service.
