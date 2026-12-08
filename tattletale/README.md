# TattleTale NYC

Point your phone at a car blocking a bike lane, hydrant or crosswalk, tap what it's doing, and TattleTale opens a text to NYC 311 (311-692) with the plate, block and time filled in. You press Send.

- **On the phone only.** Plate reading (a plate detector, a plate reader and PaddleOCR PP-OCRv4, all on ONNX Runtime Web) and the address lookup (city street centerline, bundled as map tiles) run in the browser. No server, no account, no API keys.
- **Finding the plate.** A detector trained on license plates looks for the plate in what the viewfinder shows, however small it is in the frame; a reader trained on plates reads it; the general text reader then reads the same crop as a second opinion. A box appears round the plate that was found, so you can see which car it means.
- **A camera that helps.** The app asks the rear camera for its highest resolution and continuous focus, skips smeared frames, and on a tap takes a short burst (three to nine frames, longer while the lens is still focusing) and keeps the sharpest. Pinch or use the 2× and 3× buttons when the plate is small or far, and Lens if the phone lists more than one rear lens. When a plate needs checking, a full-size photo is taken for a better read.
- **Dark, or a shaking hand.** In dim light the reader is sent four frames at a time, lines them up and averages them, which takes out the grain a single dark frame is full of. The Light button is ringed in yellow when the picture is dark (About has a switch to let it come on by itself). "Anti-blur" appears on phones whose camera lets a page shorten the exposure: less smear, a darker picture. And "Phone camera" hands the shot to the phone's own camera app, with its night mode, steadying and every lens; the photo comes straight back and is read at full size, timed and placed as now and here. When most frames are smeared the plate chip says so.
- **One tap.** The camera reads plates continuously while it is open, and GPS keeps the block current, so tapping a violation opens the finished text right away. It does so only when the plate is sure and the place is sure. The plate: both readers read the same characters, the weakest is at least 80% likely, the format is a known one, the plate is at least 90 px wide in the frame (smaller, and the chip says to zoom in or step closer), a second frame read the same plate, and no other plate of similar size is in view. The place: a GPS fix within 25 m, at most 15 seconds old and within 40 m of a mapped street. Anything less stops on the review screen with the reason ("The reader is not sure of it", "GPS is ±60 m: check the block").
- **Evidence kept.** Each report keeps the full photo (up to 1920 px, JPEG 0.85) with the plate, block and New York time printed in a strip underneath, in IndexedDB on the phone. "Save photo" shares or downloads it. The text says "I have a photo." only when that photo saved.
- **Opened is not sent.** A report reads "opened" until you paste the 311 number, tap "I sent it", or the city's data shows that number. Stats count only confirmed sends.
- **What 311 actually filed.** With a 311 number, "Did NYPD really come?" looks up exactly that service request and warns when 311 filed it under another descriptor or more than 150 m away. Without a number it shows the nearest complaint as a possible match, not confirmed.
- **Share a photo, tap what's wrong.** Once installed, TattleTale appears in Android's share menu. Share any photo to it, new or old, tap what's wrong, and the text to 311 opens. It uses the time and GPS stored in the photo. Android removes GPS from shared photos, so for one taken in the last 15 minutes it uses where you are now, and for older ones it reads the street signs in the photo. "Choose photos" opens the Files picker, which keeps the GPS. Anything uncertain (a location read from signs, a missing time or plate) stops on the review screen instead of texting. iPhone: Safari doesn't let web apps into the share menu, so use "Choose photos".
- **Ride now, report later (unverified until seen on a phone).** On the Report page, "Choose photos" takes several photos at once (on Android, sharing several photos to TattleTale does the same). Each becomes a queued draft with its time, GPS and plate, read one at a time; photos of one plate within 10 minutes and 50 m merge into one draft, the later ones kept as re-checks. You step through the cars: one tap opens that car's text, you press Send in Messages, and the next car opens when you come back. Skip and Discard are always there, and a car with no address or an unsure plate stops on the review screen instead. Nothing is sent for you, one Send per car.
- **A copy of everything (unverified until seen on a phone).** About has "Save a copy of everything": one .zip with every report, its full-size photos and a spreadsheet. "Bring in a saved copy" adds what is missing and never deletes; where both sides hold a report, the one saved last is kept. Storage belongs to one web address in one browser on one phone, so this is how reports move to another phone, browser or address, and how they outlive the browser clearing its storage. Settings and keys are never in a copy.
- **Bad read.** When the plate is wrong or missing, "Bad read" on the review screen keeps that picture, what the reader said and the plate you then type, on the phone only. About can save them as a .zip that `tools/bench` replays, so real misses become the test set. Nothing leaves the phone unless you save that file.
- **311 website fallback.** "Let me check before texting" shows a review screen that can copy the description and open 311's illegal-parking form.
- **Idling reward (DEP).** Checks a timestamp-camera video against DEP's rules (length, plate, company name, timestamp), reads the plate and company, saves the two stills DEP asks for, and lays out DEP's form fields.
- **Stats.** Live numbers from NYC Open Data on what NYPD did with each complaint type, citywide and near you.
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

OpenALPR's public US end-to-end set: 222 photos, mostly California plates, the plate 63 to 141 px wide (about what a phone sees at 3 to 6 m). One Windows laptop, headless Chromium, one thread, `tools/bench/` (2026-12-08). "Before" is the general text reader alone, which is how the app read until the plate models were added; run it with `--reader text`.

| 222 photos as they are | Exactly right | Wrong | No read | Would send in one tap | Wrong among those | Median read |
| --- | --- | --- | --- | --- | --- | --- |
| Before, chosen or shared photo | 116 (52.3%) | 20 (9.0%) | 86 | 94 | 5 (5.3%; 95% range 2.3 to 11.9%) | 7.1 s |
| After, chosen or shared photo | 197 (88.7%) | 22 (9.9%) | 3 | 86 | 1 (1.2%; 95% range 0.2 to 6.3%) | 0.3 s |
| Before, live camera stood in for by two frames | 115 (51.8%) | 14 (6.3%) | 93 | 98 | 4 (4.1%; 95% range 1.6 to 10.0%) |  |
| After, live camera stood in for by two frames | 196 (88.3%) | 23 (10.4%) | 3 | 84 | 1 (1.2%; 95% range 0.2 to 6.4%) | 0.6 s for both |

The target is under 2% wrong among plates that go out in one tap. Before, the reader missed it (5.3%). After, 1 of 86 is wrong, which is under 2% as a figure but not yet shown: the whole 95% range has to be under 2%, and that takes at least 189 one-tap plates with none wrong. The "wrong" column counts plates shown on the review screen with a warning as well; those are not sent in one tap. The right plate now appears in the reader's raw output for 90.5% of photos, up from 64%.

Phone-like versions of 45 of the photos, made in the browser from the same pixels (`--variants`): the photo at 60% and 45% size inside the frame, squeezed and sheared, smeared, and darkened with noise. They are stand-ins, not phone photos. Chosen-photo path, exactly right / wrong / no read, then one tap:

| Version | Before | After |
| --- | --- | --- |
| Further away (60% size) | 20 / 6 / 19; one tap 15, 3 wrong | 39 / 5 / 1; one tap 13, 0 wrong |
| Further still (45% size) | 12 / 7 / 26; one tap 10, 1 wrong | 31 / 9 / 5; one tap 10, 1 wrong |
| From the side (about 45 degrees) | 14 / 6 / 25; one tap 6, 2 wrong | 43 / 1 / 1; one tap 8, 0 wrong |
| A moving phone (10 px smear) | 7 / 1 / 37; one tap 6, 0 wrong | 9 / 3 / 33; one tap 6, 0 wrong |
| Dusk | 24 / 5 / 16; one tap 18, 2 wrong | 37 / 3 / 5; one tap 15, 0 wrong |
| Night | 8 / 4 / 33; one tap 7, 1 wrong | 10 / 7 / 28; one tap 5, 0 wrong |
| All six (270) | 85 / 29 / 156; one tap 62, 9 wrong | 169 / 28 / 73; one tap 57, 1 wrong |

A smeared frame is still unreadable (9 of 45), which is why the app skips smeared frames and keeps the sharpest of three; and at night most plates are not found, which is what Light is for. Across everything measured here, one-tap sends went from 14 wrong in 156 before to 2 wrong in 143 after.

**There is still no number for New York and New Jersey plates.** A search in December 2026 found no public photo set of them with typed plate text under a licence that allows research use without an account. "Bad read" in the app is how a rider's own misses become that test set.

Earlier releases, on the same 222 photos (headless Chrome on a 2-core machine): first release rules 18.9% exactly right and 3.6% wrong; the general reader's first pass 42.8% and 2.7%; with its second look 53.2% and 9.9%. Forcing reads into state formats by swapping lookalike characters (O/0, I/1, Z/2) was tested then and dropped: it pushed wrong reads to 27 to 49%. Formats are now used only to decide whether a read may go out unchecked, never to change a character.

## Tests

`tools/tests/`: `npm install` there once, then `node --test` (the rules in `lib/report.js` and `lib/capture.js`, the store, the photo queue, the copy out and in, the bad reads, the files kept for offline use, and the benchmark's scoring, on fake-indexeddb), and `node tools/tests/flow.playwright.mjs` from this folder for one-tap, gate, camera, plate-model, dim-light burst, Anti-blur, Phone camera, first-visit and offline, bad-read, migration, queue, copy and storage runs in headless Chromium (it needs Playwright: `npm install --no-save playwright` and `npx playwright install chromium`). Synthetic data only: invented `TST` plates and drawn images.

`node tools/tests/firstrun.playwright.mjs --mbps 5` times a first visit over a slow link (from opening the page to the first plate read) and then reloads with the network off.

`tools/bench/` scores the plate reader on a folder of real photos kept outside this repository; see its README.

## Deploy

It is a static site. Serve the folder over HTTPS (GitHub Pages, Netlify, any static host). Camera and GPS need HTTPS.

To offer TattleTale's AI, deploy `tools/worker` (one tap: [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/SamuelJWebber/SamuelJWebber.github.io/tree/main/tattletale/tools/worker); details in its README) and put its address in `config.js`.

## Limits

NYC 311 has no public API for submitting complaints, so the final step is the user's: pressing Send in Messages, or Submit on the 311 website. The plate reader can miss dirty, angled or distant plates; the text shows the plate before sending.

See NOTICE.md for third-party components. Not affiliated with the City of New York.
