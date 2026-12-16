# HANDOFF: TattleTale NYC (`/tattletale/`)

Written 2026-12-08 by a Claude Code session (round 2 of the plate work: night, smear, first visit, licence, Stats);
updated 2026-12-16 by a Claude chat session for the 311 number read from 311's text (branch `claude/tt-sms-1`).
The site-wide HANDOFF is `../HANDOFF.md`. Rewrite this file, don't append. Nothing personal.

## The 311 number from 311's text (2026-12-16, branch `claude/tt-sms-1`, NOT merged: merge = publish, Sam's yes)
- Sam asked for the app to get the 311 number itself by reading texts. A web page cannot read SMS on Android (WebOTP
  only takes one-time codes that end in `@site #code`, which 311 never sends), so there are three routes, all ending
  in `takeTexts` and `lib/sms311.js` (pure, 12 node tests; `tools/tests/sms311-cases.json` holds invented replies):
  1. **TattleTale 311 Reader**, a 23 KB Android helper in the private repo `tattletale-android-test`, `sms-helper/`,
     branch `claude/sms-helper-1`. It sees texts as they arrive, keeps only those from 311-692 carrying a 311 number,
     and posts a notification; the tap opens `#sms=<the text as JSON>` (fragment only, never sent to a server) in the
     installed WebAPK if it finds one, else Chrome. No INTERNET permission. Sideloaded, so Android 15/16 need
     "Allow restricted settings" before SMS can be allowed; not publishable on Google Play (SMS policy).
  2. **Share sheet**: the manifest's share target already declared `text`; the service worker now keeps a text-only
     share (`tt-share` cache, key `shared-text`) and `takeShared` files it.
  3. **Paste the whole reply** into the sent bar's or My reports' 311-number field: only the number is kept.
- Which report: a text to 311 (`channel: 'sms'`, opened or texted, no number yet) sent up to 24 h before the reply
  (2 min of clock slack). One waiting: that one. Several: the one whose plate, then house number and street, the reply
  names; else the oldest (311 answers in order), with "Move it to ..." buttons. None: a chooser of the last week's
  reports without a number. A number already filed is never filed twice; a later "closed"/"resolved" text is kept in
  `smsUpdates` and shown under "Did NYPD really come?" with minutes since sending. A number from a text counts as sent.
- New fields on a report: `refFrom: 'text'`, `refAt`, `smsUpdates[]`. Not in the CSV yet.
- Release `tt-v15` (sw, app.js stamp, `lib/sms311.js` in SHELL and index.html).
- Tests 2026-12-16 (Linux, Chromium headless shell 156 via Playwright 1.64): `node --test` 92/92,
  `sms.playwright.mjs` 11/11 (link, share sheet through the real service worker, paste, Move it, chooser, closed
  text), `flow.playwright.mjs` 23/23 unchanged, Pages tests 10/10. Helper: 10 JVM tests, lint 0 errors, APK built.
- **Unseen until a real reply:** 311's wording (every case is invented), whether Samsung Messages reports the sender
  as `311692`, whether the notification opens the installed app or a Chrome tab, and the Android share sheet offering
  TattleTale for text. Whether the SR number equals Open Data's `unique_key` was already unverified.

## State on 2026-12-08
- **Live on `main` since 2026-12-08 (merge 7bb70f9): sw `tt-v14`**, which is `claude/tt-plates-2` (d102add, night, shake,
  first visit, offline reader) plus `claude/tt-r2-3b` (1ce7794, the Stats split). README.md and sw.js were merged by
  hand and the app.js version stamp moved to `tt-v14`; 80 unit tests and 23 browser steps passed on the merged tree.
  Below, `tt-v12` means the release that was live until then, and the `tt-v13` figures are the reader now live.
- **Nothing has been seen on a phone, by anyone.** Every number is from a laptop or a fixture. Nothing went to 311.

## Plate numbers (2026-12-08, one laptop, `tools/bench`, both releases under the same harness)
OpenALPR's US photos (222, mostly California, plate 50 to 329 px wide, half of them 76 to 111 px).

| 222 photos as they are | Exactly right | Wrong | No read | One tap | Wrong among one-tap (95% range) |
| --- | --- | --- | --- | --- | --- |
| `tt-v12` (live), tap or chosen photo | 197 (88.7%) | 22 | 3 | 86 | 1 (0.2 to 6.3%) |
| **`tt-v13`**, tap or chosen photo | 196 (88.3%) | 23 | 3 | 51 | 0 (0.0 to 7.0%) |
| `tt-v12`, live stand-in (two frames) | 193 (86.9%) | 25 | 4 | 89 | 3 (1.2 to 9.4%) |
| **`tt-v13`**, live stand-in | 194 (87.4%) | 24 | 4 | 47 | 0 (0.0 to 7.6%) |

Phone-like versions of 45 of them (made from the same pixels, not phone photos). Exactly right / wrong / no read;
one tap. `tt-v13` as the app now shoots: one frame in good light, four averaged in the dark.

| Version | `tt-v12` | `tt-v13` |
| --- | --- | --- |
| Further away (60%) | 39 / 5 / 1; one tap 13, 0 wrong | 40 / 4 / 1; one tap 3, 0 wrong |
| Further still (45%) | 31 / 9 / 5; one tap 10, 1 wrong | 33 / 7 / 5; one tap 2, 0 wrong |
| From the side | 43 / 1 / 1; one tap 8, 0 wrong | 43 / 1 / 1; one tap 5, 0 wrong |
| Smeared 10 px, every frame the same | 9 / 2 / 34; one tap 6, 0 wrong | 9 / 1 / 35; one tap 6, 0 wrong |
| Dusk | 37 / 3 / 5; one tap 15, 0 wrong | 37 / 4 / 4; one tap 10, 0 wrong |
| **Night** | 10 / 7 / 28; one tap 5, 0 wrong | **23 / 8 / 14; one tap 9, 0 wrong** |
| All six (270) | 169 / 27 / 74; one tap 57, 1 wrong | 185 / 25 / 60; one tap 35, 0 wrong |

- **Night:** 10 / 7 / 28 -> 23 / 8 / 14 on a tap; 9 / 9 / 27 -> 25 / 12 / 8 live, where one tap went 4, 0 wrong -> 8, 0 wrong.
  All of it is the four-frame average: one frame in `tt-v13` still reads 8 / 4 / 33. Dusk does not move.
- **A shaking hand** (every frame smeared by its own amount, 10 px on average; 45 photos): the frame the tap lands
  on 10 / 4 / 31; the sharpest of three, as `tt-v12` shoots, 15 / 8 / 22; the new burst (six frames as a rule)
  20 / 4 / 21. One tap 5, 4 and 7, none wrong. A smear that is the same in every frame stays unreadable.
- **The bar** (under 2% wrong among one-tap plates): on a tap, over the 222 photos and the six versions, `tt-v13`
  sends 0 wrong in 86 (`tt-v12`: 2 in 143). Under 2% as a figure, not shown at 95% (needs 189 clean). The new rule:
  **a plate under 90 px wide never goes in one tap.** Every wrong one-tap read was under 85 px. Cost: fewer one-taps
  on this small-plate set (34 clear reads held back with "zoom in"); at 4K a plate is 90 px wide from about 9 m.
- The live rows differ from the 2026-12-08 morning report (1 wrong of 84): the harness now moves each frame a few
  pixels, as a hand does, and under it `tt-v12` sends 3 wrong of 89. The reader did not change; the test got harder.
- **What limits it (measured):** the detector still finds the plate (45 of 45 smeared, 41 of 45 night). Reading
  fails. Smear of 3, 5, 7, 10 px on a 90 px plate: 37, 16, 8, 2 right of 40. Noise alone: 39 to 27. Darkness alone:
  36, or 39 with the dark plate stretched (kept). So: smear under 3% of the plate's width, about 3 degrees a second
  of phone movement at 1/30 s and 5 m; noise is tolerated; night is noise against a faint plate, which averaging fixes.

## Synthetic New York and New Jersey plates: a first number, NOT real plates
Drawn plates in each state's current design, invented `TST` numbers, painted over the plate in each benchmark photo
(`--synth ny|nj`; drawn in Bahnschrift, a condensed sans-serif standing in for the states' own lettering).
Layout and letter shapes only: no plate frames, dirt, bolts or real streets, and the numbers vary only in their
digits (New Jersey: and the last letter).
- New York, 222 photos: 222 / 0 / 0; one tap 108, 0 wrong. Night with bursts: 42 / 3 / 0; one tap 23, 0 wrong.
- New Jersey, 222 photos: 222 / 0 / 0; one tap 107, 0 wrong. Night with bursts: 40 / 4 / 1; one tap 22, 0 wrong.
- Read these as a ceiling, not an estimate: a clean drawn plate is much easier than a real one (night: 42 and 40 of
  45 drawn, against 23 of 45 for the real California plates in the same photos; smeared: 31 and 22 against 9).
- What they do show: nothing in either state's layout, colours or lettering trips either reader, and no synthetic
  plate went out wrong in one tap (0 of 352 over both states and every version). The state was recognised on 107
  of the 222 New York plates (from the plate's words, too small on the rest; the app starts from NY) and on all
  222 New Jersey plates (from the number's pattern).
- The real number still comes from Sam's "Bad read" exports.

## What changed (`claude/tt-plates-2`)
- **Dark:** the live view and a tap send the reader four frames when the picture is dim; it lines them up (a search
  of +-48 px) and averages them. Light is ringed in yellow when dark; About can let it come on by itself (off by
  default). A dark plate crop is stretched to the full range before reading.
- **Smear:** a tap takes 3 to 9 frames (longer while the lens is still focusing) and keeps the sharpest. "Anti-blur"
  shows only where the camera lets a page set the exposure: 1/500 s, lengthening if the frame goes black, off by
  default. The chip says "Shaky" when most frames are smeared.
- **Phone camera** button: the phone's own camera app (night mode, steadying, every lens) takes the picture; it
  comes back as now and here and is read at full size.
- **First visit:** the reader arrives in two parts of about 14 MB each. Plates are read after the first; one tap
  needs the second. The five big files have their own cache (`tt-models-1`), filled by the reader itself, so a first
  visit works offline afterwards and a new release does not download them again. The bar moves with bytes sent.
- `lib/capture.js` holds the capture rules (tested). `tools/bench`: `--burst`, `shake`, `--synth`.
  `tools/tests/firstrun.playwright.mjs` times a first visit on a throttled link.

## First visit (laptop, the app served gzip as GitHub Pages does, a drawn plate as the camera)
- 5 Mbit/s: first plate read from the camera 55.1 s after opening the page in `tt-v12` (it waits for all 29 MB) and
  **26.3 s in `tt-v13`** (after 14.7 MB). 1.6 Mbit/s: 154.8 s and **77.5 s**. Everything is down at the same time as
  before (51 s; 153 s), and only then can a plate go in one tap.
- **Offline after one visit: `tt-v12`, live today, does NOT read plates** (its reader files are asked for before the
  service worker is in charge, so they were not kept; a second online visit keeps them). `tt-v13` does: a plate
  read 1.5 s after a reload with the network off, nothing fetched. The reader now keeps its own files.
- As GitHub Pages sends them (gzip, checked on the live site): runtime 2.9 MB, plate models 6.8 + 4.0, general
  reader 4.4 + 10.0. The old progress line said "of 40 MB" and stalled; the new one counts bytes sent.

## The detector's licence: no switch, caveat sharpened
- The detector's author says its weights were trained with his fork of the reference YOLOv9 code, which is GPL-3.0
  (open-image-models issues 22 and 14, fast-alpr issue 47). His project's code is MIT; whether GPL training code
  reaches the weights is unsettled and he does not say. `NOTICE.md` now states exactly this.
- Two detectors whose weights, training code and data are all permissive were measured on the same 222 photos (is
  the top box the labelled plate?). In the app: 219 of 222, 7.8 MB, 0.1 s a frame.
  OpenCV LPD-YuNet (Apache-2.0, 4 MB, trained on Chinese plates): 107 at the same cost, 191 with nine tiles at 1.1 s.
  RT-DETRv2-R18 fine-tuned on Open Images (Apache-2.0, on Hugging Face): 219, but 79 MB and 2.0 s a frame.
  Neither is "no worse", so nothing was switched. Both files are in `code/.codex-temp/tt-models/`, outside the repo.
- What would settle it: a small detector retrained with permissive code (RF-DETR nano or YOLOX-nano on Open Images
  plates). That is a training job; none is published.

## Stats split (`claude/tt-r2-3b`): cannot pass WO-3's bike-lane test
- The test wants the street-only share of bike-lane complaints closed in under 5 minutes to be lower than the
  overall share. It is the same: 266 of 19,883 overall, 266 of 19,870 on the street (13 complaints at the seven
  station houses, none of them fast). 12 months to 2026-11-30.
- Where the 266 are (two more requests, 2026-12-08): 39 of 78 precincts (78th 43, 77th 36, 107th 20, 88th 18, 5th 14)
  and about 200 addresses. One address has 19 (69-21 164 St, Queens: not a station house), two have 7, four have 4.
  Only 76 and 78 Richmond Terrace (the 120th's own block, 8) are a station house; 461 Dean St (7) is behind the 78th's.
- So fast closing of bike-lane complaints is a habit of some precincts, spread along the street. Listing all 77
  station houses instead of seven could move the street figure by about 0.1 points at most: still "no difference".
- Recommended as before: merge the split for sidewalks (8.3% overall, 0.56% on the street) and placards.
  NYC Open Data: 18 of 20 requests used over both rounds (9 answered, 7 x 503, 2 lost in a network drop). No 429.

## Only a real phone can tell (Sam, S24 Ultra, Chrome). About > "The plate reader" prints the camera's answers
1. **Whether the dark rules fire at all.** They key on picture brightness (bursts under 70 of 255, Light under 45).
   A phone brightens its own video at night, so the picture may never look dim. About shows the brightness.
2. Whether four 4K frames at a time are too slow or too heavy, and whether real night frames gain from averaging.
3. Whether the camera reports its exposure, whether Anti-blur is offered, and whether it leaves a usable picture.
4. Phone camera: does the page survive the trip to the camera app, and does the photo come back with a plate read?
5. Light: does it reach a plate at 5 m, and does a reflective plate wash out close up?
6. Everything from round 1: the video size granted, zoom, the full-size still, read time, heat, plates at 3 to 8 m.
7. Send two or three real reports. With the helper installed, tap its notification when 311 answers; without it,
   share 311's reply to TattleTale. Check the number lands on the right report. Tap "Bad read" on every miss.

## Unverified
- All of the above on a phone. iOS Safari was never run. Real NY and NJ plates.
- The burst gain assumes frames differ by noise and a few pixels. Real frames also smear.
- The idling video flow and the 311 form link were not exercised. Fonts still load from Google.

## Tests (2026-12-08, a Windows laptop, Chromium via Playwright 1.64.1; all pass)
- `claude/tt-plates-2`: `node --test` 71, flow 22 steps, bench self-test OK, Pages tests 10 OK.
- `claude/tt-r2-3b`: `node --test` 67, flow 18 steps, Pages tests 10 OK (pushed, 1ce7794).
- Setup: `cd tools/tests && npm install && npm install --no-save playwright@1.64 && npx playwright install chromium`.
- Results and scripts outside the repo: `code/.codex-temp/tt-plates/` (`p2f-*`, `p2s-*`, `scripts/`).

## Still open from before
- **Its own home.** Storage belongs to a web address, and here every dashboard's scripts can read the plates. Sam
  creates a private repo `tattletale-nyc` and picks an address (a domain or another host: an account or a purchase);
  the agent copies `tattletale/` there; `/tattletale/` stays as a mover page with "Save a copy of everything".
- **Pooled record of "closed, and the car was still there"** (design only, no backend): opt-in rows with the block,
  the times, NYPD's closing text and the re-check, never a plate or photo; needs test 7 passed and Sam's yes.
