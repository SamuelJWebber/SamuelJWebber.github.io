# TattleTale NYC

**What it does.** A car is blocking the bike lane: point the phone at it, tap what it is doing, and the app reads the plate and the block and opens a text to NYC 311 (311-692) with the complaint written out; you press Send. From 20 hours later it looks for your complaint in the city's public data and shows what the city wrote.

**What was tested, and where.** On release `tt-v21`: the unit suite (291 of 291), and in headless Chromium on a Linux machine, with made-up data only, one tap and the camera (53 of 53), each report keeping to its own car (18 of 18), the idling report (12 of 12), who can use it with a keyboard, a screen reader's lines or large text (20 of 20), After 311 (80 of 82; the other two measure a line's height and fail on that machine's font), the 311 number by text (26 of 26), the update from the live release `tt-v16` (17 of 17) and from `tt-v14` (17 of 17), Check this phone (9 of 9) and the full walk (69 pictures, no errors).

**No real phone and no real 311 text has been tried yet.** Nothing was ever sent to 311, and whether a text to 311 files a parking complaint at all is not known.

![Three phone screens: the camera with a sure plate, the bar after the text was opened, and the After 311 panel](docs/img/walk-three-screens.png)

*Screens from the test walk at 375 x 812, with a drawn street scene, an invented `TST` plate and hand-written city rows. Taken at 44824c2, before the last wording fixes: the app no longer adds "The data runs about a day behind." to the not-closed line.*

| | Proof level (2026-12-23) |
| --- | --- |
| Tap, plate, block, text opened, report saved | Fixture-proven on made-up data: the unit suite and the browser suites |
| The 311 number read out of 311's reply text | Fixture-proven on invented replies. No real reply has been seen, so 311's wording is a guess |
| Finding a complaint in the city's data by time and place | Seen live once (2026-12-15, 4 requests), with the search as it was then (20 rows, from the opening time only) and a made-up report placed at a real public row. The search as it is now (50 rows, the later of two times) is fixture-proven only. No real rider report has been matched |
| Covering plates and faces on a shared record | Seen on the data, on a laptop: 67 of 67 plates covered on daylight photos the plate detector was chosen on (49 of them one series). Faces behind glass are the weak spot: 5 of 21 left visible across four photo sets, against 2 of 307 other faces (details below) |
| A real phone, a real text to 311, night, rain, real New York plates | Unverified |

The app has no server, no account and no API key. It is a static site with no build step: the files at the root of this repository are the app.

## How it works: the rider's walk

| Step | On the phone | What leaves the phone |
| --- | --- | --- |
| 1. Open the app | The first visit downloads the plate reader (about 28 MB, once) from the same site. After that the app works offline, but the street map of a new area (pieces about 3 km across) needs a connection the first time. It can be put on the home screen. | Requests for the app's own files. The page also loads its fonts from Google. |
| 2. Point the camera at the car | The camera reads plates all the time it is open. GPS gives the position, and the city's street map, kept on this site in pieces, turns it into a block on the phone. A box is drawn round the plate that was found. One line under the camera says what a tap will do right now. | The first time in an area, a request to this site for that piece of the map (about 3 km across). No photo, no plate. |
| 3. Tap what the car is doing | The app takes a short burst and keeps the sharpest frame. If the plate is sure and the place is sure, Messages opens with the text to 311-692 filled in. If not, a check screen opens and its first line says why. The photo is saved on the phone with the plate, block and New York time printed in a strip underneath. | When the check screen opens: a query to NYC Open Data for complaint counts near the spot (to about 10 m), even if the photo is never sent. No photo, no plate. |
| 4. Press Send in Messages | The rider sends. The app sends nothing by itself, ever. | The text, through the phone's own messaging: five lines (below). The photo is not attached. |
| 5. Come back to the app | A bar asks "I sent it" and takes the 311 number, or 311's whole reply, when it arrives. A report reads "opened" until then. Stats count only confirmed sends. | Nothing. |
| 6. Later: After 311, in My reports | The app asks the city's public 311 data for illegal-parking complaints within 150 m of the spot, from 15 minutes before the text or website was opened to 6 hours after it, or after "I sent it" when that tap came within 12 hours of the opening. One row is a "possible match" until the rider picks it as theirs. The city's closing words are shown word for word. | Queries to NYC Open Data that hold a point (to about 1 m) and a time window; for a closed report that is opened, its precinct, kind of complaint and closing time. No plate, no photo. |
| 7. Closed, and the car is still there | When NYPD closes a complaint with no ticket, a second photo from the same spot within 3 hours of the closing is the test. The phone then makes one picture, the record: the city's row and words, and both photos with plates and faces covered. | With the second photo, a request to this site for its time, to check the phone's clock. The record itself only when the rider has looked at both pictures, ticked that they did, and shares it. |

The text, for a made-up car:

```
311 complaint: Illegal Parking - Blocked Bike Lane
Where: 76 Prince St, Manhattan, between Crosby St and Lafayette St
Vehicle: plate TST1234 (NY), parked in the bike lane
Seen: Tue, 12/22, 8:14 AM
Please file this with NYPD. I have a photo.
```

![The camera screen with the one-tap line](docs/img/camera-one-tap.png) ![The bar after the text was opened](docs/img/after-send-bar.png) ![The check screen, when the plate was not sure](docs/img/check-screen.png)

### When one tap is allowed

One tap opens the text only when the plate is sure and the place is sure. Anything less stops on the check screen, where the text can still be opened, but not while the plate is still being read (there is a "Don't wait"). What is read from a photo goes only on that photo's report, however late it comes.

- **The plate is sure** when all of these hold: two readers read the same characters; the weakest character is at least 80% likely; the format is a known one; the plate is at least 90 px wide in the frame (smaller, and the app says to zoom in or step closer); a second frame read the same plate; no other plate of similar size is in view; and the same plate is read again from a frame captured after the photo was taken. The last rule is there because a read stays on screen for up to 3 seconds, so without it the plate of the car before could go out with the next car's photo. The tap waits up to 1.8 seconds for that read. These times are taken on the phone's steady clock, so a change of the phone's clock cannot make an old read count.
- **"Read again" does not check the characters.** It checks that the reader still sees the same plate. A misread that repeats in every frame (TST1284 for TST1234) passes every rule and goes out in one tap; the text shows the plate before you press Send.
- **Chosen photos** (from "Choose photos" or the share menu) go out in one tap on a single still read that is sure on its own: two readers agree, the weakest character at least 80%, a known format, at least 90 px, no other plate of similar size. There is no second frame and no read after the photo, because the photo is the frame that was read.
- **The reader is running.** If the plate reader dies or does not answer (10 seconds for a camera read, 60 for others), it is restarted once; if it fails again it stops, the camera says "The plate reader stopped. Reload the app.", and no tap opens a text by itself.
- **The place is sure** when the GPS fix is within 25 m, at most 15 seconds old, and within 40 m of a mapped street.
- **No repeats.** The same plate never goes out twice in one tap within 30 minutes. Neither does a plate one character added, dropped or changed from it (a two-character misread is not caught), from within 40 m, or, when either report has no GPS, from the same street in the same borough. Those stop on the check screen, where Text 311 still works.

### The camera

- The app asks the rear camera for its highest resolution and continuous focus, and skips smeared frames. On a tap it takes three to nine frames, more while the lens is still focusing, and keeps the sharpest.
- Pinch, or use the 2x and 3x buttons, when the plate is small or far. Lens appears if the phone lists more than one rear lens. When a plate needs checking, a full-size photo is taken for a better read.
- In dim light the reader gets four frames at a time, lines them up and averages them, which takes out the grain. The Light button is ringed in yellow when the picture is dark; About has a switch to let it come on by itself.
- "Anti-blur" appears on phones whose camera lets a page shorten the exposure: less smear, a darker picture.
- "Phone camera" hands the shot to the phone's own camera app, with its night mode and every lens. The photo comes straight back and is read at full size.

### Other ways in

- **A photo you already have.** Once installed, TattleTale is in Android's share menu: share a photo to it, tap what is wrong, and the text opens. It uses the time and GPS stored in the photo. Android removes GPS from shared photos, so for one taken in the last 15 minutes the app uses where you are now, and for older ones it reads the street signs in the photo. "Choose photos" opens the Files picker, which keeps the GPS. Anything uncertain stops on the check screen. On an iPhone, Safari does not let web apps into the share menu: use "Choose photos".
- **Ride now, report later** (fixture-proven, unverified on a phone). "Choose photos" takes several photos at once. Each becomes a queued draft with its time, GPS and plate. Photos of one plate within 10 minutes and 50 m merge into one draft. You step through the cars: one tap opens that car's text, you press Send, and the next car opens when you come back. What you typed on a car stays when you skip it, go back to the list or reload. One Send per car; nothing is sent for you.
- **An unsent report is not lost.** One report on the check screen waits in the browser through a reload or a visit to another tab ("Not sent yet", with Open it and Discard); when another car takes the screen it goes to the photo queue. "Just save it" on a report already sent leaves that report as it was sent and keeps the change as a copy marked as not sent.
- **The 311 website.** "Let me check before texting" shows a check screen that can copy the description and open 311's illegal-parking form. The steps are listed in the order the rider does them.
- **Idling (DEP).** Reads the plate, the company and the time from a timestamp-camera video, holds them and the length against DEP's rules, saves the two stills DEP asks for, and lays out DEP's form fields. The rider swears to that form, so the app answers none of its questions: each waits for a tap (for a truck four taps and two ticks), what the app only read is shown as read, and the description says nothing the rider did not answer. The place in the video, or where the phone is now, is offered in words ("In front of 76 Prince St") and counts only when tapped. "Meets DEP's requirements" shows only when nothing is missing and nothing is left to check: the whole address, both times, none of them in the future. Fixture-proven on a drawn video; no real video and no phone was tried.

### The 311 number, from 311's text

Fixture-proven; no real reply from 311 has been seen, so its wording is a guess. 311 may answer a text with a service request number. A web page cannot read texts, so the number gets in one of three ways, all read by `lib/sms311.js`: share the reply from Messages to TattleTale; paste the whole reply into a 311-number field, and only the number is kept; or a small Android helper (kept in a repository of its own) opens the app with the reply. The app puts the number on a report by itself in one case only: the helper says the text came from 311-692, and the reply names the plate or the address (house number and street) of a report that is waiting for a number. Otherwise it goes on no report, and the app shows the text and asks which report it is: a text without a known sender (every shared one), a reply naming no plate or address or another plate, or only the corner of a report with no house number, two numbers or a duplicate, or nothing waiting. The question comes back after a reload. A number the rider puts on no report ("None of these") stays in My reports, under "311 numbers on no report", until they choose its report or delete it. If the phone's storage is full, the numbers saved before stay and the app says which one is not saved. The app takes the helper's word for the sender: a link made to look like the helper's, which also names the plate or address of a waiting report, would be believed. "Move it" and clearing the field bring back the report as it was before the number, also after a reload. It counts as "I sent it", at the time of the reply. It never changes which city row a report is matched to: a 311 number is not the key of the city's data. A later text saying 311 closed it is kept with its time.

### After 311, in detail

![An After 311 panel: a possible match, not confirmed](docs/img/after-311.png)

- A 311 number is not the key of the city's open data. So the app finds the city's row by time and place only: any illegal-parking complaint within 150 m, logged from 15 minutes before the text or website was opened to 6 hours after it, or after "I sent it" when that tap came within 12 hours of the opening. A later tap does not move the search, and the panel says so. Nothing made from a row the rider has not picked is graded better than "fair". A pick can be taken back.
- Rows outside the time and distance are dropped on the phone too, whatever the city's server returns.
- The city's table is refreshed once a day (the dataset says "Daily"). How long a complaint takes to appear in it was seen once (2026-12-09: the newest row was 20 to 44 hours old), not measured. The app looks when you open My reports from 20 hours after the send. Looked for on two different days, the last at least 72 hours after the later of the two times the app knows, with nothing there, it says "Not found in the city's data". It never says 311 did not publish it: the app does not know that.
- The city's closing words ("observed no criminal violation upon their arrival", "police action was not necessary", "the condition was corrected without the need to issue a summons") never say the car had gone, and the app does not say so for them.
- "311 told me it's closed" takes the time and the kind of closing from 311's message as you enter them, as a draft until the city's row arrives. Nothing is filled in for you.
- A city row is one complaint. A row picked for one report is shown as taken on the others and can be moved ("Move it to this report"). One closing is counted once, and "Save my records as a file" writes one city row once.
- Every match by time and place says "It may be someone else's complaint about the same place". A possible match is called strong only when it is the only row found, the search was not cut off, the row is within 60 m, it was logged after the text was opened and within 30 minutes of the later of the two times the app knows, and those two times are within an hour of each other.
- The app knows two times: when the text or the website was opened, and when the rider said it was sent ("I sent it", or a 311 number pasted on a report still marked opened). The second counts only when it is within 12 hours after the first. It does not know when 311 received it.
- The query asks for 50 rows, earliest first, and lists the 20 nearest in time and place. A cut-off search says there may be more.
- Known limits: a stranger's row logged within 30 minutes after the opening still reads as a strong possible match. At a busy spot a late sender's own row can fall beyond the 50. On the night daylight time ends, 1:00 to 1:59 AM comes twice and the city's time does not say which: the app takes the pass nearer the report, says so in the panel, and never calls such a match strong.

## What stays on the phone

- **The photo.** Kept in the browser's storage on the phone (up to 1920 px, JPEG 0.85). It leaves only when you tap "Save photo", share a record, save a copy of everything, save the bad reads, or turn on an AI option (below). The text to 311 says "I have a photo." only when that photo was saved.
- **The plate.** Read on the phone. It leaves in the text you send to 311, in the description copied for the 311 website, under a saved photo and in its file name, and in the spreadsheet, the saved copy and the bad-read file you save. No request the app makes by itself holds it, unless you turn on an AI option. A shared record has plates covered and the caption strip's plate cut off.
- **The location.** Turned into a block on the phone, from map pieces about 3 km across that this site sends the first time you are in one: the site's host can tell roughly which part of the city that was. It leaves in the text to 311 (the address, plus a GPS point only when the place names a street and nothing more), and as a point in the check screen, After 311 and Stats queries to NYC Open Data.
- **AI assist is off in this copy.** `config.js` holds no shared service address. If a rider turns on an AI option with their own key or their own computer (below), every photo they choose or share to the app is sent there at once; the live camera's are not.
- **Storage belongs to one web address in one browser on one phone.** On the live site every page under the same address could read it: plates, photos, places, times and a saved AI key. An address of its own is an open item for the owner.

### What a shared record contains

The record is one picture: the address, the city's row key and closing words, both photos, a strength grade with its reasons, and what it shows, rests on and does not show.

- Every plate and face the app finds is covered. The reported plate is also covered at the box where the app's own reader read it (a box under 8 by 4 px, or one that is no box, does not count as a cover), and anywhere you cover by hand.
- A photo in which the app cannot check that the reported car's plate is covered is left out, until you draw a cover at least plate-sized (2% by 1% of the photo's width: 39 by 20 px on a 1920 px photo; a tap in the full-size view makes a square a twentieth of the photo's shorter side, at least 40 px, which counts unless the photo's edge cuts it) or tap "No plate shows in this photo". "No plate shows" lets the photo in on your word alone: that is a choice (you say there is no plate), and the record then says the plate reader did not check this photo's plate. The record says which you did. If the detectors cannot load, no photo goes in.
- Boxes of a size no face or plate can have are dropped, so a false one does not black out a whole picture.
- The record cannot be shared until you have ticked that you looked at both pictures, which open at full size.

![The record preview: covers on both photos, and the tick before sharing](docs/img/record-preview.png) ![The top of a draft record, as shared](docs/img/record.png)

*Made-up pictures: a drawn car, and a crop of a 500-year-old painting standing in for a face.*

**The app misses some faces, and sometimes misses a face behind glass.** Measured on a laptop, on public street photos, with the covers as they are now (`tools/bench/HIDING-RESULTS.md`; seen on the data, raters who built none of it):

| Measurement | Left visible |
| --- | --- |
| Plates, 67 held-out photos (daylight, the plate the main subject, photos the detector was chosen on; 49 of the 67 photos are one series) | 0 of 67 (95% range: up to about 1 in 20 missed). Not a figure for photos let in by "No plate shows" or a rider's own cover |
| Faces, a fresh set of 30 photos (third measurement) | 2 of 69 (95% range 0.8 to 10%), both in shadow behind glass: a driver behind a windshield, a driver behind a side window |
| Fourth measurement, 35 held-out photos of people behind glass and in cars (2026-12-22, scored once; labels frozen before scoring by the raters' own record, outside git: the label file's hash first appears in the results commit) | 3 of 69 (95% 1.5% to 12.0%); behind glass 1 of 13; in the reported car 1 of 25. A lower face floor inside a car's glass, chosen on other photos beforehand, left the same three visible, so it was not shipped. The covers also blacked out much of some pictures: median 10.1% covered, 5 of the 35 over a quarter, 2 over half (a third person called those two ruined) |
| Faces behind a windshield or a window, all four sets | 5 of 21 (4 of 8 in the first three sets, 1 of 13 in the fourth) |
| All other faces, all four sets (the first two sets were used to tune the covers) | 2 of 307 (0 of 251, then 2 of 56) |

A driver behind the reported car's windshield is the app's own scene, so the record screen leads with it: look at the car's windshield and windows, and cover any face you see. The faces in each set come from few photos (the fourth set's 69 from 24), so the true range is wider than the one printed. Nothing was measured in the dark, in rain or on a phone. Covering two photos takes 11 to 14 seconds on a laptop; on a phone it was never timed (Check this phone times one photo).

### Copies and exports

- **"Save a copy of everything"** (About; fixture-proven, unverified on a phone): one .zip with every report, its full-size photos and a spreadsheet. "Bring in a saved copy" adds what is missing and never deletes; where both sides hold a report, the one saved last is kept. Every photo and the report list are checked against the copy's checksums before anything is brought in, so a damaged copy changes nothing. This is how reports move to another phone or browser. Settings and keys are never in a copy.
- **"Save my records as a file"** writes rows with no plate, photo, name, 311 number or GPS point. Each holds the city's row key, and the city's public row for that key shows the address 311 gave the complaint.
- **"Bad read"** on the check screen keeps the picture, what the reader said and the plate you then type, on the phone only. About can save them as a .zip that `tools/bench` replays, so real misses become the test set.
- A photo with no report is cleared only when it is still unclaimed a day later. A report a full phone refused is written again once there is room.

## What the research found

`research/closed-still-there/STUDY-RESULTS.md`: 23 tables on the 629,843 illegal-parking complaints logged from 2025-12-01 to 2026-11-30 in NYC Open Data (snapshot 2026-12-15). The spec was committed before any request. A reviewer who built none of it recomputed the headline figures from the rows and they matched. Proof level: seen on the data. Least flattering first, where "flattering" means support for the idea that closings are implausible:

1. **Closings within 5 minutes of logging are rare:** 2.1% of the eight kinds of complaint the app files (11,684 of 558,410); bike lane 1.6% (312 of 19,883).
2. **Nearly two thirds of those are at police station houses:** 65.3% (7,633 of 11,684) are within 100 m of seven station houses. There, 23.5% of closings come in under 5 minutes; elsewhere, 0.77%.
3. **Another complaint at the same place within an hour of a no-ticket closing, away from station houses: 3.0%** (11,368 of 380,867). The data cannot show it was the same car.
4. **23.8% of closings end with the summons text** (133,130 of 558,410); for bike lanes, 7.6% (1,516 of 19,883).

A closing time is when a result was entered. Nothing in the study says an officer did or did not come. The app's Stats page shows live figures from the same public data, citywide and near you, with complaints within 100 m of those seven station houses counted apart.

## How to try it

- **Live:** <https://samueljwebber.github.io/tattletale/> on a phone, in Chrome on Android. iOS Safari was never run. The camera and GPS need HTTPS. These are the files of release `tt-v21`. The release on the site before it is `tt-v16`, since 2026-12-24 (`tt-v14` before that): it has the one-tap report, After 311, the record and Check this phone, but not the 311 number from a text.
- **A phone preview over a cable, nothing published:** `node tools/phone-preview.mjs` serves this copy at `http://localhost:8377/tattletale/` on this computer only. With an Android phone on a USB cable and `adb reverse tcp:8377 tcp:8377`, Chrome on the phone opens the same address, camera and all. Its storage is apart from the live site's. Fixture-proven (3 tests); not tried with a phone.
- **The first real reports:** `FIRST-REPORTS.md` (in the app's own repository, not on the site) is the script for them, with what would show the app is wrong.

## Check this phone

About > Check this phone (or the address `#check`) turns a first opening on a phone into figures: how long a live plate read of a drawn test plate (`TST4567`, shipped with the app) takes against the 1.8 s a tap waits, what the camera gives, how long covering a record's photo takes, how much the browser keeps, whether Messages opens with the text filled in (a test text to nobody, "TattleTale test, do not send"), and what the browser says about itself. Each check runs only when its button is pressed. The reader's verdict is judged on a slow read (1 in 10), not the median: twice that slow read inside the 1.8 s, and no read over it, "One tap will usually work on the test plate"; the median inside but slow reads too slow, "will often stop on the check screen"; the median over 1.8 s, "will usually stop". It says the test plate is the best case: on a street reads are slower by an amount not measured. The Messages verdict says only that the messages app opened with the test text and no number; a text to 311's own number, and its delivery, are not tested. Nothing is sent: Copy results gives a figures-only summary (browser and system by major version only, such as "Chrome 156 on Android 14"; no model, build, locale or carrier; no place, no photo, nothing from a report, and no report or photo counts, which show on screen only). It has run only in headless Chromium on a laptop (`tools/tests/phonecheck.playwright.mjs`), never on a phone.

## Tests

```
cd tools/tests
npm ci
node --test
```

That is the unit suite: **291 of 291**. It covers the rules for what a report says and when one tap is allowed, the reader's restart, the store, the photo queue, the copy out and in, the bad reads, the 311 number in a text, the follow-up and the record, the covers, the files kept for offline use, the preview server, Check this phone's verdicts, the benchmark's scoring, and that no file here holds an e-mail address, a local path, a key or a real-looking plate. The workflow in `.github/workflows/tests.yml` runs it when started by hand only.

The browser suites run in headless Chromium, from the repository's root, with made-up data only (invented `TST` plates, drawn images, hand-written city rows and 311 replies) and every outside request aborted. They need Playwright (`npm install --no-save playwright@1.64` in `tools/tests`, then `npx playwright install chromium`) and are not run on GitHub. The counts are from 2026-12-25, commit 26feb1a, Node 22 on Linux, one suite at a time. The flow suite runs the page's clock at an eighth of real time (`tools/tests/clock.mjs`), so that a busy machine does not change its result: 5 to 25 minutes. `--clock 1` is real time, 2 minutes on a quiet machine; the count was the same.

| Suite | What it walks | Count |
| --- | --- | --- |
| `node tools/tests/flow.playwright.mjs` | One tap, the gate, the camera, the plate models, the dim-light burst, Anti-blur, Phone camera, first visit and offline, bad reads, migration, the queue, the copy and storage | 53 of 53 |
| `node tools/tests/mixups.playwright.mjs` | Each report keeps to its own car: the photo's read, street signs, GPS, the AI's answer and the queue are held back and let go after the next car is on the screen; typing kept through Skip, Back to the list and a reload; "Just save it" on a report already sent | 18 of 18 (`tt-v20`: 1 of 17) |
| `node tools/tests/followup.playwright.mjs` | Every state of After 311 at 375 and 412 px wide, its records checked pixel by pixel | 80 of 82: that machine's font makes one line 112 px high, over the 110 allowed; 82 of 82 on Windows on 2026-12-24 |
| `node tools/tests/sms.playwright.mjs` | The 311 number arriving by text: the helper's link, the share sheet through the service worker, a pasted reply, which report, the doubtful cases that ask, "Move it" and "Clear it here", a closed text, and the city row left alone | 26 of 26 |
| `node tools/tests/update.playwright.mjs` | The update a phone makes to this copy from the live release (`tt-v16`), and with `--ref v14` from the one before it (`tt-v14`): it keeps every saved report, photo and setting; a download that fails half-way; two tabs; a release within the ten minutes a browser keeps files, and going back within them; a full phone | from `tt-v16` 17 of 17, from `tt-v14` 17 of 17 |
| `node tools/tests/idling.playwright.mjs` | The idling report at 390 px: a drawn video read by the app's own reader, nothing answered for the rider, each answer by one tap, the place only offered, a missing or future time or part of the address, 180 px wide, typing while the video is read, starting over, saving | 12 of 12 |
| `node tools/tests/access.playwright.mjs`, and with `--size 390x844` | Can everyone finish a report: the focus, the lines a screen reader gets, contrast, 200% zoom, a stray tap, a page translated by the browser, no camera, no location. A stand-in plate reader; no TalkBack, VoiceOver or real finger | 20 of 20, 20 of 20 |
| `node tools/tests/phonecheck.playwright.mjs` | Check this phone, every check, in Chromium posing as an Android phone | 9 of 9 with Chromium's fake camera, 8 of 8 with none |
| `node tools/tests/rider.playwright.mjs --size 390x844 --out <folder>` | The rider's walk, every screen photographed, taps and seconds counted. The pictures in this README come from it (as it was on 2026-12-22) | 69 pictures, no errors |

Two more are run by hand. `firstrun.playwright.mjs --mbps 5` times a first visit over a slow link and then reloads with the network off. `live-followup.playwright.mjs` lets the real After 311 screen ask NYC Open Data about one real public complaint (at most 6 requests, a plain `User-Agent`, stopping at the first 403 or 429); it was run once, on 2026-12-15: 4 requests, all answered, the row found by time and place.

`tools/bench/` scores the plate reader, and the covers a record draws, on folders of real photos kept outside this repository; see its README.

## What it does not do, and what is not known

- **No real phone.** Every figure here is from a laptop, fixtures in headless Chromium, public data, or (once) the live city data. iOS Safari was never run.
- **No real 311 text.** Nothing was ever sent to 311 from the app. The city says a live representative answers 311-692 and that its text team can "handle most NYC311 reports based on complexity" (311's page KA-03695, read 2026-12-25). No city page found says parking is one of them, and the city's data counts illegal-parking complaints as online, mobile, phone or unknown, never as a text: **whether a text to 311-692 files a parking complaint is not known**, and the one-tap idea rests on it.
- **It does not send for you.** NYC 311 has no public API for complaints, so the last step is the rider's: Send in Messages, or Submit on the 311 website.
- **No real rider report has been matched to a city row.**
- **How long a live plate read takes on a phone is not known.** If reads take much over a second, most taps will stop on the check screen (safe, but not one tap). Check this phone measures it; it has never run on a phone.
- **Night and rain were not measured on real photos.** The night figures below come from darkened copies of daylight photos.
- **Real New York and New Jersey plates were not measured.** The benchmark photos are mostly Californian; the New York and New Jersey figures are for drawn plates and are a ceiling.
- **The plate reader misses** dirty, angled, distant and smeared plates, and a misread it repeats in every frame goes out in one tap. The text shows the plate before you send it.
- **The covers sometimes miss faces behind glass** (above).
- Two cars whose plates differ by one character (added, dropped or changed), texted within 30 minutes from within 40 m (or the same street, when either has no GPS): the second stops on the check screen.

## Plate reader: how the models fit

- **Plate reading, on the phone.** Four model files, about 29 MB together (25 MB as sent, plus 3 MB of runtime). A YOLOv9-t detector trained on license plates (open-image-models, 7.8 MB) finds the plate box. A compact transformer trained on plate crops (fast-plate-ocr CCT-S, 5.3 MB) reads it into up to ten characters, each with a probability. PaddleOCR PP-OCRv4 (about 15 MB), which reads any text, then reads the same crop. A read is *sure* only when the two readers give the same characters, the weakest is at least 80% likely and the plate has a known format (NY, NJ including its older ABC-12D series, PA, CT, CA, FL, MA and a few shared ones). Formats never change a character; they only decide whether a read may go out unchecked. A plate under 90 px wide is never sure either: at that size both readers can agree on the same wrong character. Below 50% on the weakest character the app shows no plate at all rather than a guess.
- **Which car.** With several plates in view the reader takes the one that is large and near the middle, and when a second plate of similar size is in view it will not send in one tap.
- **Live camera.** The reader is given only what the viewfinder shows, at the camera's own detail, one frame at a time in good light and four in dim light. A plate has to be sure and read the same way in two frames before one tap sends it, and a read is dropped after three seconds or two frames without it, so it cannot carry over to the next car.
- **When no plate box is found.** The general text reader takes over as before (zoomed tiles and rotated re-reads, capped at 8 seconds). A plate found only that way is never sure.
- **AI assist, four places to run it** (`lib/ai.js`):
  - *TattleTale's AI* (shared; nobody needs a key; on for everyone once `config.js` names a Worker, which this copy does not, so it is off here): the phone reads first, and a photo leaves it unless the rider has tapped the violation and the plate is sure. It goes to a Cloudflare Worker (`tools/worker`, one-tap deploy) that asks the owner's computer (open JPT-4B) for up to 10 seconds, then Gemma 4 on Workers AI inside Cloudflare's free daily allowance, then optionally Jev on the owner's OpenRouter key. A computer that misses is skipped for 2 minutes. A reading model only confirms a plate by reading the same characters as the phone. Daily caps per person and in total are counted exactly in a Durable Object. Tested in Cloudflare's own runtime (Miniflare) against a fake computer, a fake Workers AI and a fake OpenRouter, and end to end from the app.
  - *Jev 1.14* (TypeSafe, closed) through OpenRouter on the user's own key: picks the violation with calibrated probabilities (used only at 80% or more), draws a box around the plate so the phone's reader can read just that patch, and chooses between the phone's candidate readings.
  - *Qwen3.5-9B* (open weights) through OpenRouter: reads the plate text itself and picks the violation; its confidence is its own estimate, not calibrated.
  - *Your own computer*: any Jev-compatible server, such as `llm2jev` serving the open JPT-4B (non-commercial license), reached through `tools/tattletale_relay.py` and a free Cloudflare tunnel. The relay adds the browser headers and checks a token.
  - "Also ask a second model" saves both models' answers with each report, next to what was actually sent, so the My reports CSV becomes a test set built from real NYC photos.
- **Model lab** (`lab.html`): scores the phone's reader, Jev, Qwen and your computer on OpenALPR's public US plate photos (loaded from GitHub at run time), with a CSV of every answer.

## Plate benchmark

These tables were measured on 2026-12-08, when `tt-v13` was the release under test. Proof level: seen on the data, on a laptop.

OpenALPR's public US end-to-end set: 222 photos, mostly California plates, most of them 1280 px wide, the plate 50 to 329 px wide and half of them between 76 and 111 px (about what a 1080p phone frame shows at 3 to 5 m; a 4K frame shows the same plate three times as wide). One Windows laptop, headless Chromium, one thread, `tools/bench/`, 2026-12-08. Nothing here was measured on a phone.

| 222 photos as they are | Exactly right | Wrong | No read | Would send in one tap | Wrong among those | Median read |
| --- | --- | --- | --- | --- | --- | --- |
| General text reader alone (the app until 2026-12-08), chosen photo | 116 (52.3%) | 20 (9.0%) | 86 | 94 | 5 (5.3%; 95% range 2.3 to 11.9%) | 7.1 s |
| Plate models, `tt-v12` (live since 2026-12-08), chosen photo | 197 (88.7%) | 22 (9.9%) | 3 | 86 | 1 (1.2%; 95% range 0.2 to 6.3%) | 0.3 s |
| `tt-v13`, chosen photo | 196 (88.3%) | 23 (10.4%) | 3 | 51 | 0 (0.0%; 95% range 0.0 to 7.0%) | 0.3 s |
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

All three rows are read by the `tt-v13` reader; only the choice of frame differs.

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

These timings are from 2026-12-08. The face detector used for the record (232 KB) was added after them.

## Deploy

It is a static site. The live copy is the folder `tattletale/` of the public site repository; `HANDOFF.md`, in the app's own repository, says how a release gets there. To serve it elsewhere, any static host with HTTPS will do. Camera and GPS need HTTPS. The path `/tattletale/` must not change: saved reports belong to the address.

To offer TattleTale's AI, deploy `tools/worker` (one tap: [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/SamuelJWebber/SamuelJWebber.github.io/tree/main/tattletale/tools/worker); details in its README) and put its address in `config.js`.

## Licence and notices

There is no licence file yet; that is the owner's choice. Third-party components, their licences and two open licence questions (the plate detector's training code, the face detector's training data) are in `NOTICE.md`. Not affiliated with the City of New York.
