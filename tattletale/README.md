# TattleTale NYC

Point your phone at a car blocking a bike lane, hydrant or crosswalk, tap what it's doing, and TattleTale opens a text to NYC 311 (311-692) with the plate, block and time filled in. You press Send.

- **On the phone only.** Plate reading (a plate detector, a plate reader and PaddleOCR PP-OCRv4, all on ONNX Runtime Web) and the address lookup (city street centerline, bundled as map tiles) run in the browser. No server, no account, no API keys.
- **Finding the plate.** A detector trained on license plates looks for the plate in what the viewfinder shows, however small it is in the frame; a reader trained on plates reads it; the general text reader then reads the same crop as a second opinion. A box appears round the plate that was found, so you can see which car it means.
- **A camera that helps.** The app asks the rear camera for its highest resolution and continuous focus, skips smeared frames, and on a tap takes a short burst (three to nine frames, longer while the lens is still focusing) and keeps the sharpest. Pinch or use the 2× and 3× buttons when the plate is small or far, and Lens if the phone lists more than one rear lens. When a plate needs checking, a full-size photo is taken for a better read.
- **Dark, or a shaking hand.** In dim light the reader is sent four frames at a time, lines them up and averages them, which takes out the grain a single dark frame is full of. The Light button is ringed in yellow when the picture is dark (About has a switch to let it come on by itself). "Anti-blur" appears on phones whose camera lets a page shorten the exposure: less smear, a darker picture. And "Phone camera" hands the shot to the phone's own camera app, with its night mode, steadying and every lens; the photo comes straight back and is read at full size, timed and placed as now and here. When most frames are smeared the plate chip says so.
- **One tap.** The camera reads plates continuously while it is open, and GPS keeps the block current, so tapping a violation opens the finished text right away. It does so only when the plate is sure and the place is sure. The plate: both readers read the same characters, the weakest is at least 80% likely, the format is a known one, the plate is at least 90 px wide in the frame (smaller, and the chip says to zoom in or step closer), a second frame read the same plate, no other plate of similar size is in view, and **the same plate is read again from a frame captured after the photo was taken** (a read stays on screen for up to 3 seconds and a read takes time to finish, so without this the plate of the car before could go out with the next car's photo; the tap waits up to 1.8 seconds for that read). The same plate never goes out twice in one tap within 30 minutes, and neither does a plate one character off it from the same spot (within 40 m): that stops on the review screen, where the text can still be opened. The place: a GPS fix within 25 m, at most 15 seconds old and within 40 m of a mapped street. Anything less stops on the review screen, whose first line says why ("The plate was not read again after the photo", "GPS is ±60 m: check the block"). One line under the camera says what a tap will do right now.
- **Evidence kept.** Each report keeps the full photo (up to 1920 px, JPEG 0.85) with the plate, block and New York time printed in a strip underneath, in IndexedDB on the phone. "Save photo" shares or downloads it. The text says "I have a photo." only when that photo saved.
- **Opened is not sent.** A report reads "opened" until you paste the 311 number, tap "I sent it", or the city's data shows that number. Stats count only confirmed sends.
- **Closed, and still there (fixture-tested; the look-up seen once against the live city data; unverified on a phone).** A 311 number is not the key of the city's open data, so My reports finds the city's row by time and place only (any illegal-parking complaint within 150 m, from 15 minutes before to 6 hours after the send) and calls it a possible match until you pick it as yours; until then nothing made from it is graded better than "fair", and a pick can be taken back. Rows outside that time and distance are dropped on the phone too, whatever the city's server returns. The city publishes once a day, about a day behind, so the app looks when you open My reports from 20 hours after the send; checked on two days, the last 72 hours on, with nothing there, it says "311 never published it". The city's closing words are shown word for word ("observed no criminal violation upon their arrival", "police action was not necessary", "the condition was corrected without the need to issue a summons"): they never say the car had gone, and the app no longer says so for them. When NYPD closes a complaint with no ticket, a photo from the same spot within 3 hours of the closing (or "It's gone" in one tap) is the test; the Report screen offers it when you pass the spot again. "311 told me it's closed" takes the time and the kind of closing from 311's message, as you enter them (nothing is filled in for you), as a draft until the city's arrives. The record is one picture made on the phone: the city's row key and words, both photos with every plate and face it finds covered (the plate also where the app's own reader read it, and any you cover by hand), the caption strip with the plate cut off, a strength grade with its reasons, what it shows, rests on and does not show. A photo in which the app cannot check that the reported car's plate is covered (no plate read, or the plate not found again when the record is made) is left out until you cover the plate yourself in that dialog or tap "No plate shows in this photo"; the record says which you did. If the detectors cannot load or stop, no photo goes in. **The app misses some faces**: with the covers as they are now, on 30 street photos it had never seen, labelled by someone who did not build the covers, 2 of 69 faces stayed visible (95% range 0.8 to 10%), both in shadow behind glass (a driver behind a windshield, a driver behind a side window), so the record screen says to look hardest at windshields and windows; before the size limits described next, it was 1 of 93 on another 30 photos (a dim face behind a shop window). Nothing was measured in the dark, in rain or on a phone (`tools/bench/HIDING-RESULTS.md`). So the record cannot be shared until you have ticked that you looked at both pictures, which open at full size. Boxes of a size no face or plate can have are dropped, so that a false one does not black out a whole picture. Covering two photos takes 11 to 14 seconds on a laptop and longer on a phone. Nothing leaves the phone until you share it. "Save my records as a file" writes rows with no plate, photo, name or 311 number and no GPS point; each holds the city's row key, and the city's public row for that key shows the address 311 gave the complaint.
- **Share a photo, tap what's wrong.** Once installed, TattleTale appears in Android's share menu. Share any photo to it, new or old, tap what's wrong, and the text to 311 opens. It uses the time and GPS stored in the photo. Android removes GPS from shared photos, so for one taken in the last 15 minutes it uses where you are now, and for older ones it reads the street signs in the photo. "Choose photos" opens the Files picker, which keeps the GPS. Anything uncertain (a location read from signs, a missing time or plate) stops on the review screen instead of texting. iPhone: Safari doesn't let web apps into the share menu, so use "Choose photos".
- **Ride now, report later (unverified until seen on a phone).** On the Report page, "Choose photos" takes several photos at once (on Android, sharing several photos to TattleTale does the same). Each becomes a queued draft with its time, GPS and plate, read one at a time; photos of one plate within 10 minutes and 50 m merge into one draft, the later ones kept as re-checks. You step through the cars: one tap opens that car's text, you press Send in Messages, and the next car opens when you come back. Skip and Discard are always there, and a car with no address or an unsure plate stops on the review screen instead. Nothing is sent for you, one Send per car.
- **A copy of everything (unverified until seen on a phone).** About has "Save a copy of everything": one .zip with every report, its full-size photos and a spreadsheet. "Bring in a saved copy" adds what is missing and never deletes; where both sides hold a report, the one saved last is kept. Every photo and the report list are checked against the checksums the copy was written with before anything is brought in: a damaged or cut-off copy changes nothing. Storage belongs to one web address in one browser on one phone, so this is how reports move to another phone, browser or address, and how they outlive the browser clearing its storage. Settings and keys are never in a copy. A photo with no report (a draft that was never saved) is cleared only when it is still unclaimed a day later, so a draft open in another tab keeps its photo; a report a full phone refused is written again once there is room.
- **Bad read.** When the plate is wrong or missing, "Bad read" on the review screen keeps that picture, what the reader said and the plate you then type, on the phone only. About can save them as a .zip that `tools/bench` replays, so real misses become the test set. Nothing leaves the phone unless you save that file.
- **311 website fallback.** "Let me check before texting" shows a review screen that can copy the description and open 311's illegal-parking form.
- **Idling reward (DEP).** Checks a timestamp-camera video against DEP's rules (length, plate, company name, timestamp), reads the plate and company, saves the two stills DEP asks for, and lays out DEP's form fields.
- **Stats.** Live numbers from NYC Open Data on what NYPD did with each complaint type, citywide and near you. Complaints logged within 100 m of seven police station houses are counted apart from street complaints, and a sentence says whether leaving them out moves the figure. For sidewalk parking it does: 8.3% of complaints closed in under 5 minutes overall, 0.56% on the street (12 months to November 2026). For bike lanes it does not: 13 of 19,883 complaints were at those station houses and none closed that fast, so the street figure equals the overall one (1.34%). The 266 bike-lane complaints that did close in under 5 minutes are spread over 39 precincts and about 200 addresses; the split cannot explain them.
- **Installable.** Works as a home-screen app and offline after the first visit. The plate reader is a one-time download of about 28 MB in two parts: the camera reads plates as soon as the first 14 MB is in, and a plate can go out in one tap once the second 14 MB (the reader that double-checks) has followed. The files are kept apart from the app's own, so a new release does not download them again.

## How the models fit

- **Plate reading, on the phone.** Four model files, about 29 MB together (25 MB as sent, plus 3 MB of runtime). A YOLOv9-t detector trained on license plates (open-image-models, 7.8 MB) finds the plate box. A compact transformer trained on plate crops (fast-plate-ocr CCT-S, 5.3 MB) reads it into up to ten characters, each with a probability. PaddleOCR PP-OCRv4 (about 15 MB), which reads any text, then reads the same crop. A read is *sure* only when the two readers give the same characters, the weakest is at least 80% likely and the plate has a known format (NY, NJ including its older ABC-12D series, PA, CT, CA, FL, MA and a few shared ones). Formats never change a character; they only decide whether a read may go out unchecked. A plate under 90 px wide is never sure either: at that size both readers can agree on the same wrong character. Below 50% on the weakest character the app shows no plate at all rather than a guess.
- **Which car.** With several plates in view the reader takes the one that is large and near the middle, and when a second plate of similar size is in view it will not send in one tap.
- **Live camera.** The reader is given only what the viewfinder shows, at the camera's own detail, one frame at a time in good light and four in dim light. A plate has to be sure and read the same way in two frames before one tap sends it, and a read is dropped after three seconds or two frames without it, so it cannot carry over to the next car.
- **When no plate box is found.** The general text reader takes over as before (zoomed tiles and rotated re-reads, capped at 8 seconds). A plate found only that way is never sure.
- **AI assist, four places to run it** (`lib/ai.js`):
  - *TattleTale's AI* (shared; on by default; nobody needs a key): the phone reads first, and a photo only leaves it for what the phone couldn't settle. It goes to a Cloudflare Worker (`tools/worker`, one-tap deploy) that asks the owner's computer (open JPT-4B) for up to 10 seconds, then Gemma 4 on Workers AI inside Cloudflare's free daily allowance, then optionally Jev on the owner's OpenRouter key. A computer that misses is skipped for 2 minutes. A reading model only confirms a plate by reading the same characters as the phone. Daily caps per person and in total are counted exactly in a Durable Object. Tested in Cloudflare's own runtime (Miniflare) against a fake computer, a fake Workers AI and a fake OpenRouter, and end to end from the app. Off until `config.js` has the Worker's address.
  - *Jev 1.14* (TypeSafe, closed) through OpenRouter on the user's own key: picks the violation with calibrated probabilities (used only at 80% or more), draws a box around the plate so the phone's reader can read just that patch, and chooses between the phone's candidate readings.
  - *Qwen3.5-9B* (open weights) through OpenRouter: reads the plate text itself and picks the violation; its confidence is its own estimate, not calibrated.
  - *Your own computer*: any Jev-compatible server, such as `llm2jev` serving the open JPT-4B (non-commercial license), reached through `tools/tattletale_relay.py` and a free Cloudflare tunnel. The relay adds the browser headers and checks a token.
  - "Also ask a second model" saves both models' answers with each report, next to what was actually sent, so the My reports CSV becomes a test set built from real NYC photos.
- **Model lab** (`lab.html`): scores the phone's reader, Jev, Qwen and your computer on OpenALPR's public US plate photos (loaded from GitHub at run time), with a CSV of every answer.

## Plate benchmark

OpenALPR's public US end-to-end set: 222 photos, mostly California plates, most of them 1280 px wide, the plate 50 to 329 px wide and half of them between 76 and 111 px (about what a 1080p phone frame shows at 3 to 5 m; a 4K frame shows the same plate three times as wide). One Windows laptop, headless Chromium, one thread, `tools/bench/`, 2026-12-08. Nothing here was measured on a phone.

| 222 photos as they are | Exactly right | Wrong | No read | Would send in one tap | Wrong among those | Median read |
| --- | --- | --- | --- | --- | --- | --- |
| General text reader alone (the app until 2026-12-08), chosen photo | 116 (52.3%) | 20 (9.0%) | 86 | 94 | 5 (5.3%; 95% range 2.3 to 11.9%) | 7.1 s |
| Plate models, `tt-v12` (live since 2026-12-08), chosen photo | 197 (88.7%) | 22 (9.9%) | 3 | 86 | 1 (1.2%; 95% range 0.2 to 6.3%) | 0.3 s |
| This release, `tt-v13`, chosen photo | 196 (88.3%) | 23 (10.4%) | 3 | 51 | 0 (0.0%; 95% range 0.0 to 7.0%) | 0.3 s |
| `tt-v12`, live camera stood in for by two frames | 193 (86.9%) | 25 (11.3%) | 4 | 89 | 3 (3.4%; 95% range 1.2 to 9.4%) |  |
| `tt-v13`, live camera stood in for by two frames | 194 (87.4%) | 24 (10.8%) | 4 | 47 | 0 (0.0%; 95% range 0.0 to 7.6%) | 0.6 s for both |

The target is under 2% wrong among plates that go out in one tap. `tt-v13` adds one rule to get there: a plate under 90 px wide is never sent in one tap, because every wrong one-tap read on these photos was a plate under 85 px wide, where both readers can agree on the same wrong character (B for 5, 4 for A, M for W). 51 one-tap plates with none wrong is under 2% as a figure but still not shown: the whole 95% range has to be under 2%, and that takes at least 189 one-tap plates with none wrong. The rule costs one-tap sends on this set, whose plates are small (34 clear reads are held back with "zoom in or step closer"); on a phone that gives 4K video a plate is 90 px wide from about 9 m. The "wrong" column counts plates shown on the review screen with a warning as well; those are not sent in one tap. The live rows were re-measured for both releases with this round's harness, which moves each frame a few pixels as a hand does; under it `tt-v12` sends 3 wrong plates in one tap, not the 1 reported on 2026-12-08 with still frames.

Phone-like versions of 45 of the photos, made in the browser from the same pixels (`--variants`). They are stand-ins, not phone photos. A tap that stops on the check screen, or a chosen photo: exactly right / wrong / no read, then one tap.

| Version | General reader alone | `tt-v12` | `tt-v13`, as the app now shoots |
| --- | --- | --- | --- |
| Further away (60% size) | 20 / 6 / 19; one tap 15, 3 wrong | 39 / 5 / 1; one tap 13, 0 wrong | 40 / 4 / 1; one tap 3, 0 wrong |
| Further still (45% size) | 12 / 7 / 26; one tap 10, 1 wrong | 31 / 9 / 5; one tap 10, 1 wrong | 33 / 7 / 5; one tap 2, 0 wrong |
| From the side (about 45 degrees) | 14 / 6 / 25; one tap 6, 2 wrong | 43 / 1 / 1; one tap 8, 0 wrong | 43 / 1 / 1; one tap 5, 0 wrong |
| A moving phone (10 px smear in every frame) | 7 / 1 / 37; one tap 6, 0 wrong | 9 / 2 / 34; one tap 6, 0 wrong | 9 / 1 / 35; one tap 6, 0 wrong |
| Dusk | 24 / 5 / 16; one tap 18, 2 wrong | 37 / 3 / 5; one tap 15, 0 wrong | 37 / 4 / 4; one tap 10, 0 wrong |
| Night | 8 / 4 / 33; one tap 7, 1 wrong | 10 / 7 / 28; one tap 5, 0 wrong | 23 / 8 / 14; one tap 9, 0 wrong |
| All six (270) | 85 / 29 / 156; one tap 62, 9 wrong | 169 / 27 / 74; one tap 57, 1 wrong | 185 / 25 / 60; one tap 35, 0 wrong |

In the dark the app now sends the reader four frames at a time, and the reader lines them up and averages them. That is the whole of the night gain: one frame of the night version reads 8 of 45 in `tt-v13`, four read 23. For the live camera the night figures are 9 of 45 in `tt-v12` and 25 in `tt-v13` (one tap 4 and 8, 0 wrong); dusk is 39 and 37. The frames in a burst differ only in their noise and by a few pixels of hand movement: a phone's own frames also smear, and a phone may already clean up its video, so the real gain will be smaller. Across the 222 photos and the six versions, one-tap sends went from 2 wrong in 143 (`tt-v12`) to 0 wrong in 86.

A smear that is the same in every frame (the "moving phone" row) cannot be fixed by choosing a frame, and stays unreadable. A shaking hand is different: some frames are nearly sharp. With every frame smeared by its own amount (10 px on average, the same as that row), and the sharpest frame of the burst read:

| A shaking hand, 45 photos | Exactly right / wrong / no read | One tap |
| --- | --- | --- |
| The one frame the tap lands on | 10 / 4 / 31 | 5, 0 wrong |
| The sharpest of three (how `tt-v12` shoots) | 15 / 8 / 22 | 4, 0 wrong |
| The sharpest of a burst of up to nine, six as a rule (how `tt-v13` shoots) | 20 / 4 / 21 | 7, 0 wrong |

All three rows are read by this release's reader; only the choice of frame differs.

**What limits the reader.** On both weak cases the detector still finds the plate (45 of 45 smeared, 41 of 45 at night); it is reading the characters that fails. Feeding the plate reader the detector's box on 45 photos, one thing changed at a time (40 right with nothing changed):

| Changed | Exactly right of 45 |
| --- | --- |
| Smear of 3, 5, 7, 10 px (the plates are about 90 px wide) | 37, 16, 8, 2 |
| Noise alone, light to heavy | 39, 38, 34, 27 |
| Darkness alone: 35%, 22%, 12% brightness | 38, 36, 29 |
| The same with a dark plate stretched to the full range before reading (kept) | 39, 39, 37 |
| Night (dark, noisy, slightly soft): 1 frame; 4 frames averaged; 8 frames (lined up perfectly; the app's own lining up gets 23 from four) | 7, 27, 33 |

So smear is what the reader cannot stand: it must stay under about 3% of the plate's width, which for a plate 5 m away and a 1/30 s exposure means the phone turning slower than about 3 degrees a second. Noise it tolerates. That is why the app picks frames for sharpness, why Anti-blur trades light for a shorter exposure, and why dark frames are averaged rather than brightened.

### Synthetic New York and New Jersey plates

**Synthetic, not real.** There is still no public photo set of New York or New Jersey plates with typed plate text that can be used without an account. As a first number, `--synth ny` and `--synth nj` paint a drawn plate in each state's current design over the plate in every benchmark photo, with an invented number starting `TST`, in the light the real plate was in (drawn in Bahnschrift, a condensed sans-serif standing in for the states' own lettering). This measures how the readers cope with that layout and those letter shapes in these scenes. It does not measure real plates on real streets: no plate frames, dirt, bolts, peeling or odd fonts, and the numbers vary only in their digits and, for New Jersey, the last letter. The real number comes from "Bad read" exports off a phone.

| Synthetic plates: exactly right / wrong / no read; one tap | New York (TST-1234) | New Jersey (TST-12A) |
| --- | --- | --- |
| The 222 photos as they are | 222 / 0 / 0; one tap 108, 0 wrong | 222 / 0 / 0; one tap 107, 0 wrong |
| Further away (60% size) | 45 / 0 / 0; one tap 3, 0 wrong | 45 / 0 / 0; one tap 3, 0 wrong |
| Further still (45% size) | 41 / 4 / 0; one tap 2, 0 wrong | 42 / 3 / 0; one tap 2, 0 wrong |
| From the side (about 45 degrees) | 45 / 0 / 0; one tap 6, 0 wrong | 45 / 0 / 0; one tap 6, 0 wrong |
| A moving phone (10 px smear in every frame) | 31 / 12 / 2; one tap 10, 0 wrong | 22 / 12 / 11; one tap 9, 0 wrong |
| Dusk (bursts of four) | 45 / 0 / 0; one tap 25, 0 wrong | 45 / 0 / 0; one tap 26, 0 wrong |
| Night (bursts of four) | 42 / 3 / 0; one tap 23, 0 wrong | 40 / 4 / 1; one tap 22, 0 wrong |

Read these as a ceiling, not an estimate: a clean drawn plate is much easier than a real one. At night the same 45 photos read 42 (New York) and 40 (New Jersey) of 45 with drawn plates, against 23 of 45 with their real California plates; smeared, 31 and 22 against 9. What the runs do show: nothing in either state's layout, colours or lettering trips either reader, and no synthetic plate went out wrong in one tap (0 of 352 across both states and every version). The state was recognised on 107 of the 222 New York plates, from the plate's own words (too small to read on the rest; the app starts from NY when it cannot tell), and on all 222 New Jersey plates, there from the pattern of the number.

Earlier releases, on the same 222 photos (headless Chrome on a 2-core machine): first release rules 18.9% exactly right and 3.6% wrong; the general reader's first pass 42.8% and 2.7%; with its second look 53.2% and 9.9%. Forcing reads into state formats by swapping lookalike characters (O/0, I/1, Z/2) was tested then and dropped: it pushed wrong reads to 27 to 49%. Formats are now used only to decide whether a read may go out unchecked, never to change a character.

## First visit

Measured with `tools/tests/firstrun.playwright.mjs`: the app served the way GitHub Pages serves it (gzip), through one shared link, with a drawn plate played as the camera, on the laptop (2026-12-08). Seconds from opening the page.

| | `tt-v12`, 5 Mbit/s | `tt-v13`, 5 Mbit/s | `tt-v12`, 1.6 Mbit/s | `tt-v13`, 1.6 Mbit/s |
| --- | --- | --- | --- | --- |
| The page works (a report can be typed) | 2.9 | 0.4 | 0.6 | 1.4 |
| **First plate read from the camera** | 55.1 (after 29.0 MB) | **26.3** (after 14.7 MB) | 154.8 | **77.5** |
| Everything downloaded (29.0 MB) | 54.5 | 51.3 | 154.2 | 152.8 |
| A plate sure enough for one tap | 55.9 | 51.8 | 155.6 | 153.2 |
| Then, network off and the page reloaded: is a plate read? | **No** (the reader's own script was not kept) | Yes, after 1.5 s, nothing fetched | not run | not run |

The camera no longer waits for the general text reader, so the first plate is read in half the time; a plate read before that reader arrives always stops on the check screen. The download itself is the same 29 MB (28 MB of reader, as GitHub Pages sends it: runtime 2.9, plate models 6.8 and 4.0, general reader 4.4 and 10.0). The offline row is a fault in `tt-v12`: on a first visit the reader's files are asked for before the service worker is in charge of the page, so they were not kept, and a phone that lost its signal before a second visit could not read plates. From `tt-v13` the reader keeps its own files in a cache of their own (`tt-models-1`), which also means a new release of the app does not download them again. The progress line used to say "of 40 MB" and stood still while the plate models came down; it now counts the bytes actually sent, part by part.

## Tests

`tools/tests/`: `npm install` there once, then `node --test` (the rules in `lib/report.js` and `lib/capture.js`, the store, the photo queue, the copy out and in, the bad reads, the follow-up and the record, the covers, the files kept for offline use, the preview server, and the benchmark's scoring, on fake-indexeddb). The browser suites run in headless Chromium from this folder (they need Playwright: `npm install --no-save playwright` and `npx playwright install chromium`), with synthetic data only (invented `TST` plates, drawn images, hand-written city rows) and every outside request aborted:

- `node tools/tests/flow.playwright.mjs`: one tap, the gate, the camera, the plate models, the dim-light burst, Anti-blur, Phone camera, first visit and offline, bad reads, migration, the queue, the copy and storage.
- `node tools/tests/followup.playwright.mjs`: every state of "closed, and still there" at 375 and 412 px wide, its records checked pixel by pixel.
- `node tools/tests/update.playwright.mjs`: the update a phone makes from the live release (`origin/main`) to this copy, with reports, photos, a queue, second looks, bad reads and settings made by the old release's own code and compared field by field and byte by byte afterwards; a download that fails half-way; two tabs; going back to the old release; a full phone; a tab killed mid-save.
- `node tools/tests/rider.playwright.mjs --size 375x812 --out <folder>`: the rider's walk, every screen photographed, taps and seconds counted.
- `node tools/tests/firstrun.playwright.mjs --mbps 5` times a first visit over a slow link (from opening the page to the first plate read) and then reloads with the network off.
- `node tools/tests/live-followup.playwright.mjs` is run by hand only: it lets the real "After 311" screen ask NYC Open Data about one real public complaint (at most 6 requests, answered through Node with a plain `User-Agent`, stopping at the first 403 or 429). Run once on 2026-12-15: 4 requests, all answered, the row found by time and place.

`node tools/phone-preview.mjs` serves this copy at `http://localhost:8377/tattletale/` on this computer only; with an Android phone on a USB cable and `adb reverse tcp:8377 tcp:8377`, the phone can open the same address and try the app, camera and all, without anything being published.

`tools/bench/` scores the plate reader, and the covers a record draws over plates and faces, on folders of real photos kept outside this repository; see its README.

## Deploy

It is a static site. Serve the folder over HTTPS (GitHub Pages, Netlify, any static host). Camera and GPS need HTTPS.

To offer TattleTale's AI, deploy `tools/worker` (one tap: [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/SamuelJWebber/SamuelJWebber.github.io/tree/main/tattletale/tools/worker); details in its README) and put its address in `config.js`.

## Limits

NYC 311 has no public API for submitting complaints, so the final step is the user's: pressing Send in Messages, or Submit on the 311 website. The plate reader can miss dirty, angled or distant plates; the text shows the plate before sending.

See NOTICE.md for third-party components. Not affiliated with the City of New York.
