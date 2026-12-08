# HANDOFF: TattleTale NYC (`/tattletale/`)

Written 2026-12-08 by a Claude Code session working the "finish" brief of 12-07. The site-wide HANDOFF is
`../HANDOFF.md`; this file covers the app only. Rewrite it, don't append. This folder is published: nothing personal.

## State on 2026-12-08
- Live on `main` (88ef3ab, sw `tt-v5`): WO-1 only. Nothing below is merged and no PR is open. A merge publishes.
- Every result here is **fixture-proven, not seen live**. Nothing was sent to 311 by text, form or API.
- `SamuelJWebber/tattletale-nyc` still does not exist, so the work sits here under `tattletale/`.

## Ready to merge on Sam's yes
**`claude/tt-all-1`** carries all four pieces below, tested together, as a fast-forward from `main` (sw `tt-v10`).
- **Review fixes, `claude/tt-finish-1`.** From a walk through every screen at 375x812: all five tabs fit (About was
  off-screen); Text 311 sits under the checks, not three screens down; "I didn't send it" keeps the report and its
  photo instead of deleting them; dark-mode chips are readable; About > Privacy says what really leaves the phone
  (fonts from Google, every NYC Open Data lookup); the copy no longer states that one text gets a complaint filed.
- **Photo queue, `claude/tt-r2-2b`.** WO-2 as built on `tt-r2-2`, plus one fix: at phone width each car in the queue
  list was squeezed into a 60 px column with the Review button over the address. `tt-r2-2` is superseded.
- **A copy out and in, `claude/tt-export-1`.** About: "Save a copy of everything" (one .zip: reports, full photos,
  CSV) and "Bring in a saved copy" (adds what is missing, keeps the report saved last, never deletes). Keys and
  settings are never in a copy. This is how reports follow the app to a new address.
- **Plate benchmark, `claude/tt-bench-1`.** Tools only (`tools/bench/`); the app does not change.

Merging pieces one at a time instead: each sets its own `VERSION` in `sw.js` (v7, v6, v9), so a second merge
conflicts on that line and on `SHELL`. Keep every `lib/` entry and use a version never used before (v11 up).

## Built, parked, needs Sam's decision: the Stats split (`claude/tt-r2-3`, sw `tt-v8`)
WO-3's own acceptance test failed, so it is **not** in `tt-all-1`. `claude/tt-all-2` (sw `tt-v11`) is `tt-all-1`
plus this, tested together, for a yes.
- **Method, from the 11-28 Drive report:** a station-house complaint is one logged at a precinct's own address. The
  report matched `incident_address` exactly for the seven station houses among the eight most-complained-about
  addresses, checked them against NYPD's precinct directory, and suggested tagging within about 100 m. The branch
  uses 100 m circles round the points where the 311 data itself places those seven addresses
  (`geo/station-houses.json`). One request returned the report's Aug-Oct counts for all seven to the unit.
- **Blocked Bike Lane, citywide, logged 2025-12-01 to 2026-11-30 and closed:** all complaints, 266 of 19,883
  closed in under 5 minutes (1.34%); street only, 266 of 19,870 (1.34%). Only 13 bike-lane complaints sit within
  100 m of a station house and none closed that fast. **No difference**, so the order's test fails.
- **Where the station houses do matter:** of 32,471 closed Illegal Parking complaints within 100 m of the seven in
  those 12 months, 31,012 are Blocked Sidewalk (7,052 under 5 minutes, 22.7%) and 920 are Parking Permit Improper
  Use (118, 12.8%). The report's 2.06% to 0.84% is for all types together; the app shows one type at a time.
@@SIDEWALK@@
- **What the branch does:** one request per figure returns street and station rows apart; tiles show street
  complaints; a sentence says what was left out and whether it moves the figure; "too fast for anyone to have come
  and checked" is gone, on Stats and in My reports (the data cannot show that); minutes to close are measured across
  a month end (59 of 19,883 crossed one and were left out before); a repeat visit the same day reuses answers.
- **Bus stops:** @@BUS@@
- **The choice:** (a) merge it: bike-lane figures stay as they are and say so, sidewalk and placard figures become
  honest; (b) keep only the wording and month-end fixes; (c) leave Stats alone. Recommended: (a).

## The phone check only Sam can do
1. **Does a text to 311 file the right complaint at the right address?** Never checked. Needs no merge: WO-1 is
   live. Send two or three real reports: one from the camera (tap, press Send), one from a chosen photo, optionally
   one through the 311 website. Paste each 311 number into the sent bar or My reports, and note whether 311 texted
   back a question first. Next day, My reports > "Check the city's record" should say "Matched by your 311 number"
   with no warning line. A warning line means 311 filed another type, or an address over 150 m away.
2. **Three photos from one ride through the queue** (after `tt-all-1` or `tt-r2-2b` is merged): take three photos of
   three cars with the camera app, then Report > "Choose photos" and pick all three from Files. Expect a Queue tab
   with three cars, each with its own block, one text per tap, and the next car on coming back from Messages. If
   every photo stops with "The photo doesn't record how accurate its GPS was", the phone's photos lack that tag and
   the gate needs loosening on Sam's word.
3. **A copy:** About > "Save a copy of everything", then open the .zip in Files.
4. **Plates:** after a week of use, label the saved photos and run the benchmark (below).

## Plate numbers
- **No NY or NJ number exists.** A search on 12-07 found no public photo set of NY and NJ plates with typed plate
  text under a licence that allows research use without an account. Nearest: Roboflow Universe
  `reported/license-plates-7rhxw` (MIT; about 1,054 NY, 722 NY taxi and 183 NJ plate crops; plate text only as
  file names, unchecked; resized; download needs a free account and its terms, which are Sam's to accept). Wikimedia
  Commons has tens of usable photos and no plate text. OpenALPR's own set is AGPL-3.0 and has no state field.
@@PLATES@@
- **The target** (under 2% wrong among one-tap plates) is met only when the whole 95% range is under 2%, which
  takes at least 189 one-tap plates with none wrong. A smaller set can show a miss, never a pass.
- **Ready for Sam's own photos:** `node tools/bench/bench.mjs <folder outside the repo> --make-labels`, type the
  plate seen in each photo into `labels.csv`, run again. The plate in a saved photo's file name is the reader's own
  answer, so it cannot be the truth. The harness cuts the caption strip off saved photos before reading.

## Unverified
- Test 1 above. Everything on the branches on a real phone: Android's multi-select Files picker, sharing several
  photos, the return from Messages, the share sheet for the .zip. iOS Safari was never run.
- NY and NJ plate reading. Camera refused, the idling video flow and the 311 form link (`KA-01986`) were not exercised.
- NYC Open Data answered "Service unavailable" (503) to @@FAILS@@ of this session's requests, some sent 8 minutes
  after the one before. The live Stats page sends four in a row; how often riders see "Could not reach NYC Open
  Data" is unknown.
- Fonts still load from Google Fonts (About now says so). Self-hosting them would add about six font files.

## Tests (2026-12-07 and 12-08, a Windows laptop, Chromium via Playwright 1.64.1)
| Branch | `node --test` | flow steps |
| --- | --- | --- |
| `main` | 25 | 7 |
| `claude/tt-finish-1` | 25 | 9 |
| `claude/tt-r2-2b` | 33 | 10 |
| `claude/tt-export-1` | 36 | 8 |
| `claude/tt-bench-1` | 32 | not run (no app change) |
| `claude/tt-r2-3` | 34 | 7 |
| `claude/tt-all-1` | 51 | 13 |
| `claude/tt-all-2` (all-1 plus the Stats split) | 60 | 14 |
- All pass. Pages tests (`python -m unittest discover -s tests -v`, repo root): 10 OK before each push.
- Setup: `cd tools/tests && npm install && npm install --no-save playwright && npx playwright install chromium`.
- Not in the repo: a walk-through script (every screen, fake camera and GPS), and a queue run with the real plate
  reader on drawn `TST` plates: 4 photos became 3 cars (one merged as a later photo), one text per tap.

## Its own home: the plan (nothing executed)
Storage belongs to a web address. On `samueljwebber.github.io` every dashboard's scripts can read the stored plates,
GPS points and any saved model key. Only a different address fixes that.
1. **Sam:** create the empty private repo `tattletale-nyc` and choose the address. A second repo on GitHub Pages with
   no custom domain is still under `samueljwebber.github.io`, the same origin. So it needs a domain pointed at Pages,
   or a host with its own name (Cloudflare Pages, Netlify), which needs an account. Pages from a private repo also
   needs a paid GitHub plan; those hosts do not.
2. Agent: copy `tattletale/` into the new repo's `dist/`, move `tools/tests` to a top-level `tests/` (fix the
   `../../lib/` paths), add CI, deploy `dist/`.
3. Sam, on the phone: open the new address, install it, check camera, GPS, the share menu and one report.
4. `/tattletale/` stays, as a mover page and not a blind redirect, because reports saved at the old address can only
   be read by a page served from it. The page says how many reports this browser holds there, offers "Save a copy of
   everything" (built), links to the new address for "Bring in a saved copy", and deletes nothing. Same path, same
   `sw.js` and manifest scope, `VERSION` bumped so installed copies drop the old shell. Publishing it is Sam's yes.
5. The shared-AI worker's `ALLOWED_ORIGIN` must name the new address before it is ever deployed. `curb-report/`
   keeps forwarding to `/tattletale/` and is not touched.

## Design only: a pooled record of "closed, and the car was still there" (no backend built)
- **What would be new:** Reported, Streetsblog (2023), the city's DOI (2024) and Ensari and Arnav (2024) show that
  complaints rarely end in tickets. Nobody keeps a standing count of closures that a later photo contradicts.
- **One row, sent only when the rider opts in for that report after seeing the row:** the block (street, cross
  streets, borough; no house number, no GPS point); the type sent and the type 311 filed; 311's logged time and
  NYPD's closing time; the city's resolution text; the re-check (minutes after the closing; same plate still there,
  gone, or could not tell; metres from the first spot, rounded to 10); the 311 number, so anyone can check the row
  against NYC Open Data; a SHA-256 of the re-check photo. **Never:** a plate, a photo, a device or user id, notes.
- "Gone" re-checks are stored too. Without them there is no denominator.
- **Where:** a small write-only service (a Cloudflare Worker with one table) that checks each row against NYC Open
  Data before keeping it (the number exists, is closed, the re-check came after the closing, the block matches),
  counts use without storing IP addresses, and publishes a dated CSV to a public repo a week later.
- **Privacy risks:** a rider's rows on the same blocks at the same hours are a commute diary even with no id, so
  publish late, round times to the hour and show the precinct until a block has rows from several riders. A block
  and a time can point neighbours at one car without a plate. The 311 number ties a row to a city record the rider
  may have filed with contact details, which the city holds. Request logs would identify reporters: keep none.
- **Limits:** the pool never sees the photo, so a row is a rider's claim; the hash lets them prove it later. Riders
  re-check when they expect the car to be there, so the share is of re-checked closures, not of all closures.
- **Needs first:** test 1 passed, the app at its own address, and Sam's yes to running a service.

## Port to tattletale-nyc after round-1 WO-2
Once `tt-all-1` is on `main`, copy the `tattletale/` tree into `dist/` (the branch has merge commits, so
`git format-patch` will not replay it cleanly). Tests then belong in the top-level `tests/`, never published.
