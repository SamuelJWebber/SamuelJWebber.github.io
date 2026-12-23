# How well does a record hide plates and faces? The rules, fixed before any measurement (2026-12-10, 00:30 ET)

This file is committed alone, before any figure below exists. A change made after a result was seen is listed at the
end with its reason, and the figures say which values they used.

## What is measured
The covers a record draws (`lib/redact.js` `planCovers`, from `redact-worker.js`: the plate detector and the face
detector, each run on the whole picture and on overlapping tiles, boxes over a score floor, grown by a margin, merged,
drawn solid). Only the automatic covers count here; covers a rider adds by hand are not part of any figure.

## Plates
- **Data.** OpenALPR's public benchmark, `endtoend/us`: 222 photos, one labelled plate each (a box x, y, w, h in a
  `.txt` beside the photo), mostly Californian cars in daylight, mostly 1280 px wide. Kept outside this repository.
- **Hidden** means: the labelled plate's box lies fully inside the union of the automatic covers
  (`TTRedact.fullyCovered`, every part of the box). Partly covered counts as not hidden. All automatic covers count
  (plate and face covers together, as the record draws them); the figure with plate covers alone is reported beside it.
- **Split.** A photo is held out when the first byte of the SHA-256 of its lower-cased file name without extension is
  divisible by 3 (the rule fixed at 19:45 ET on 2026-12-09 for tonight's plate work, `TTRedact.heldOut`). The rest is
  the tuning part.
- **Starting point.** `TUNE` as committed at 69c1245, set by judgement, not measured: plate score floor 0.05, plate box
  grown by 25% of its width on each side, 45% of its height above and below, at least 6 px; tiles of 768 px with 25%
  overlap read at 384 px; face floor 0.3, face box grown 30% each side, 50% above, 25% below, at least 6 px.
- **What may be tuned, on the tuning part only:** the plate score floor and the plate margins (x share, y share,
  minimum px). The tiling and the detectors' input sizes stay as they are (changing them changes what the detectors
  return). Faces are not tuned on these photos.
- **How a choice is made.** Among floors {0.01, 0.02, 0.03, 0.05, 0.08, 0.1, 0.15} and margins x {0.15, 0.25, 0.35,
  0.5} by y {0.3, 0.45, 0.6, 0.8} (minimum 6 px), the values that fully hide the most tuning plates; on a tie, the
  ones that cover the least of the picture (median share of the picture's area under any automatic cover). The values
  change from the starting point only if they hide more tuning plates than it does.
- **Procedure.** One run of the app's own `redact-worker.js` in headless Chromium over all 222 photos, with the floors
  lowered (plate 0.01, face 0.1) so that every box is recorded. Coverage for any floor and margin is then computed in
  Node from those boxes. The held-out photos' boxes come from the same run but are not scored until the final values
  are chosen and committed; they are then scored once, and that figure is reported whatever it is.
- **Reported, least flattering first:** the held-out part with the final values, as k of n with a 95% Wilson
  interval; then the tuning part with the starting and with the final values; how close each miss came (the share of
  the plate's box covered); the median share of the picture covered (what over-covering costs a reader).

## Faces
- **Data.** 20 to 30 street photos with people in them from Wikimedia Commons (public domain or a Creative Commons
  licence), fetched with a plain `User-Agent: tattletale-nyc`, a few requests, stopping at the first 403 or 429; kept
  outside this repository, with a `SOURCE.md` naming each file's page and licence.
- **Run once** with `TUNE` as committed at the time (face values unchanged from 69c1245), and the covered pictures
  saved.
- **Counted by eye,** by the worker who built the covers (one person, no second rater): in each original, the faces at
  least 20 px high; in each covered picture, how many of those still show any of eyes, nose or mouth. Reported as
  "k of N faces at least 20 px high stayed visible, on M photos", with the photos that hold the misses named.
- **What it can show:** gross misses on daylight street scenes at Commons sizes. **What it cannot:** a rate for phone
  photos, night, rain, glass reflections, faces in profile or turned away, or any other population; the sample is
  small and was chosen, not drawn at random, and the rater is not independent.

## Not measured by either part
Night, rain, reflections in windows, plates at a steep angle beyond what the benchmark holds, motion blur, and anything
on a real phone.

## Changes after results were seen
(none yet)

## Faces, second measurement (2026-12-15)
Written and committed alone, before any figure of this second measurement exists. It replaces the by-eye count of
2026-12-10 as the face figure; that count stays in `HIDING-RESULTS.md` as history. A change made after a result was
seen goes under "Changes after results were seen (faces, 2026-12-15)" at the end, with its reason.

### Sets
- **Tuning:** the 26 Commons street photos of 2026-12-10 (1280 px wide). They are the only photos anything may be
  tuned on.
- **Held out:** 30 other Commons street photos fetched on 2026-12-15, chosen by search rank (at most five per search)
  before any detector ran on them. Photos that turn out to hold no people stay in the set. The worker who tunes never
  opens, lists or runs anything on them.
- Both sets stay outside this repository, each with a `SOURCE.md` naming every file's page and licence.

### Labels
- **What is labelled:** a box for every face at least 20 px high (in the photo as stored) whose eyes, nose or mouth
  could show: front or profile. Backs of heads are not faces. A face behind glass, partly behind someone or
  something, or in shadow is still a face if any of eyes, nose or mouth could show.
- **Marks** on each box, any that apply: `profile` (turned so that only one eye could show), `partly-hidden` (part of
  the face behind a person or object), `behind-glass`, `dark` (in shadow or night, hard to see).
- **The box** runs from the top of the forehead (the hairline) to the bottom of the chin, and from ear to ear for a
  front face (from the back of the cheek to the tip of the nose for a profile).
- **How the boxes are made, for each photo:**
  1. *Proposals:* one wide-open run of the app's own detector (`redact-worker.js`) with the face floor at 0.05 and the
     widest tiling considered below (the whole picture, 640 px tiles, 320 px tiles enlarged to 640, and every one of
     them also mirrored). Overlapping proposals are grouped; each group is shown as a numbered crop on a contact
     sheet and accepted (it is a face by the rule above; its box is then corrected by eye if it is off) or rejected.
  2. *Search:* every photo is then looked at in enlarged tiles (at least 1.5 times) with a pixel grid drawn on them,
     for faces that got no proposal; those are boxed by hand from the grid.
  3. A face that no setting finds is still a labelled face.
- **Label file:** one JSON line per photo, `{ "file", "W", "H", "faces": [{ "x1", "y1", "x2", "y2", "marks": [...] }] }`,
  in the photo's pixels. Photos with no labelled face have `"faces": []` and stay in the file.

### Hidden
- A labelled face is **hidden** when the middle of its box, the central 60% of its width (from 20% to 80%) and the
  rows from 20% to 85% of its height (where eyes, nose and mouth are), lies fully inside the union of the automatic
  covers (`TTRedact.fullyCovered`; plate and face covers together, as a record draws them). Anything less is
  **left visible**. For each face left visible, the share of that middle region the covers hide is reported.
- Covers a rider adds by hand are not part of any figure.

### What may be tuned, on the tuning set only
The face score floor, the face margins, the face tiling (tile size, overlap, an extra pass in which smaller tiles are
enlarged to the detector's 640 px), a mirrored pass, and the merge rule. Nothing about plates: plate floor, margins,
tiles and input size stay as they are.

The settings tried, fixed now: every combination of
- face floor in {0.3 (today), 0.2, 0.15, 0.1, 0.05};
- passes in {today's (whole picture + 640 px tiles, overlap 0.25); + an enlarged pass (320 px tiles, overlap 0.25,
  read at 640); + a mirrored pass (every region of the setting also read flipped left to right); + both};
- margins in {today's (30% of the box's width each side, 50% of its height above, 25% below, at least 6 px);
  today's, plus wider for low scores (a face box scoring under 0.5 grown 45% each side, 70% above, 35% below, at
  least 8 px)}.
That is 40 settings. The merge rule stays as it is (covers that overlap at all become their union): it already gives
the most cover any merge rule can, so no other rule can hide more. All 40 are scored in Node from the boxes of one
wide-open run (a box found by a pass carries the pass's name, so the boxes of any setting are a subset of that run's);
nothing else is tried unless it is listed under "Changes after results were seen".

### The choice
- The setting that hides the most labelled tuning faces, subject to two caps fixed now:
  1. the median share of a picture under automatic covers (over the 26 tuning photos) at most 8%;
  2. the whole detect step (plates and faces) for one 1920 px wide photo at most 8 s, in headless Chromium on the
     laptop used, with one thread (the worker's own setting). It is measured on the 26 tuning photos scaled to
     1920 px wide and the median is used. A phone is several times slower than this laptop: the cap is a laptop
     figure, not a phone figure.
- Ties: the least median area covered, then the fastest.
- Today's values stay if no setting hides more tuning faces than they do.

### Held out
- Labelled by a worker who built none of this, by the same label rules (its own wide-open proposals, its own sheets
  and tiles), before the final values are run on it.
- Then scored **once** with the final values, by the committed `tools/bench/hiding-score.mjs`, and reported whatever
  it is: k of n faces left visible with a 95% Wilson interval, and the same by mark.
- That worker also looks at every covered held-out picture and lists any face still showing eyes, nose or mouth
  (labelled or not). The larger of the two counts of faces left visible is the headline.

### Reported, least flattering first
The held-out figure (k of n left visible, 95% Wilson interval, by mark); then the tuning figures with today's and with
the final values (k of n left visible, by mark, each miss with the share of its middle covered); the median share of
a picture covered; the median seconds per 1920 px photo.

### What it still cannot show
Phone photos, rain, heavy night, reflections in glass, crowds denser than these photos hold, faces under 20 px, and
any rate for New York streets: both sets are Commons photos picked by search, from many cities, not a sample of what
a rider's phone sees.

## Changes after results were seen (faces, 2026-12-15)
No change was made after a hiding figure was seen: the 40 settings, the caps and the choice rule were applied as
written. Four departures from the label procedure were made while labelling, before any hiding figure existed:
1. **Proposals shown from 0.2, not 0.05.** The wide-open run (floor 0.05) gave 5,370 grouped proposals on the 26
   photos, almost all foliage, brick and lights; they cannot be judged one by one. The sheets and tiles show the
   groups whose best box scores at least 0.2 and is at least 16 px high (925); faces below that were to be found by
   the search by eye. The run itself, and the scoring, still use every box from 0.05.
2. **Size rule in practice.** A detector box runs from the brows to the chin, so a proposal box at least 18 px high
   was taken as a face at least 20 px high; one of 17 px or less was not labelled.
3. **Printed faces** (posters, bus advertisements, a shop sign) are not labelled: they are not people in the street.
4. **The search was not the same on every photo** (for time). All 1.6x tiles: f01 to f13 (f12 without its lowest
   third, which holds legs and pavement). Some 1.6x tiles: f14 (lower half, and two of its three sheets), f19 (one
   tile). The photo at its own size and the sheet: f15, f17, f18, f20, f22, f23, f24. **The sheet only, with no
   search for faces that got no proposal: f16, f21, f25, f26.** On the last 13 photos a face of 20 to 25 px with no
   proposal at 0.2 or above is more likely to have been missed than on the first 13.

Held-out set (labelled and scored by a second worker, 2026-12-15). No label, setting or script was changed after the
held-out figure was seen. Departures, all made before any held-out figure existed except where said:
5. **Proposals shown from 0.2 and 16 px**, as in item 1 (825 groups on the 30 photos). The search, unlike item 4, was
   the same on every photo: every 1.6x tile of all 30, plus closer crops of every band where people stand.
6. **Size rule** as in item 2, with one addition: a proposal under 18 px was labelled when the face measured at least
   20 px in a closer crop, with its box redrawn (6 faces). Boxes that sat off the face were redrawn too (13 redrawn in
   all, those 6 included).
7. **Printed faces.** The worker's brief asked for them to be labelled with a mark `not-a-person` and left out of the
   count. `hiding-sheet.py` accepts no such mark and `hiding-score.mjs` counts every face in the file it is given, so
   the 3 printed faces of 20 px or more (posters) went into a separate file that is not scored.
8. **A duplicate in the set.** Two of the 30 files are one photograph in two gradings (same size, the same faces at
   the same pixels), fetched from two Commons pages. Both stayed in, as the set was fixed before anything ran on it,
   and both carry the same 9 faces: two faces seen more clearly in the lighter copy were added to the darker copy
   before scoring. The results give the figure counting that photograph once beside the spec's figure.
9. **Seconds** for the held-out photos are estimated for a 1920 px photo from the 1280 px run's time per detector
   read (the estimate `hiding-score.mjs` makes), not measured at 1920 px as on the tuning set.
10. **The values before 2026-12-15** were scored on the held-out labels from the wide-open run's boxes (its whole
   picture and 640 px passes, floor 0.3, today's margins), not from a run of their own. This is the only second
   score; the final values were scored once, from their own run.

## Faces and plates, third measurement (2026-12-15): boxes of impossible size
Written and committed alone at about 13:25 New York time, before any figure of this third measurement exists.

### Why
The second measurement's held-out result came with a cost the tuning photos had not shown: the median picture 12.0%
covered (cap 8%), 9 of 30 pictures more than half covered, three pictures with no person in them covered entirely.
After that result was reported, the recorded boxes of those 30 photos were looked at (2026-12-15, about 13:15). What
was seen, and it is the only thing known when this is written:
- it is not the merge rule: with no merging at all the same pictures stay 50 to 92% covered (on the tuning photos,
  joining covers only above an overlap of 0.3 moves the median from 7.0% to 6.2% and the worst picture from 33% to
  16%, the same faces hidden);
- it is a few boxes of impossible size: "faces" about 920 x 800 px in a 1280 x 1877 picture from the whole-picture
  pass (scores 0.43 to 0.70); "faces" about 290 x 350 px, each filling its 320 px enlarged tile (scores 0.30 to
  0.40); one "plate" 752 x 733 px, square, score 0.78.
No rule below has been scored on anything yet.

### Sets
- **Development:** the 26 tuning photos (97 labelled faces) and the 30 photos held out in the second measurement
  (93 labelled faces). Those 30 are no longer held out: their boxes have been looked at. Every later figure on them
  is "seen on the data, tuned on". For plates: the 222 OpenALPR photos and their recorded boxes of 2026-12-10.
- **Held out:** 30 other Commons street photos fetched 2026-12-15 13:17 New York time, by search rank (at most five
  per search), before any detector ran on them; none is in an earlier set; they stay outside this repository with
  their source list. Labelled by a rater who builds nothing, by the label rules of the second measurement, before
  the final values are run on them; then scored once with the final values and reported whatever it is.

### What may be tuned, on the development photos and the plate boxes only
A box is dropped before it is grown and drawn when its size is not one a face or a plate can have there:
- (a) **a face box from the enlarged pass** whose longer side is more than a share `s` of the tile's side (320 px in
  the picture): `s` in {0.4, 0.5, 0.6, 0.75}. (That pass exists to enlarge small faces; a face that fills its tile
  is also read by the other passes.)
- (b) **a very large face box from the other passes**: longer side more than a share `g` of the picture's shorter
  side, kept only when its score is at least `q`: `g` in {0.25, 0.35, 0.5}, `q` in {0.6, 0.8, never kept}.
- (c) **a plate box that is both large and too tall for a plate**: area more than a share `a` of the picture and
  height more than `t` times its width: `a` in {0.03, 0.06}, `t` in {0.8, 0.9}.
- (d) **the merge rule**: covers joined when they overlap at all (today), or only above an overlap (IoU) of 0.3.
That is 4 x 9 x 4 x 2 = 288 settings, plus today's values (none of the rules). A box the plate reader itself read
(`readBoxes`) is never dropped. Nothing else changes: floors, margins, passes and tiles stay as the second
measurement left them.

### The choice
Among the settings that (1) leave no labelled development face visible that today's values hide (today: 1 of 97 and
1 of 93 left visible) and (2) leave every one of the 222 labelled plates fully inside the plate covers alone, as
today: the one with the fewest development pictures (of 56) more than 25% covered; then the lowest mean share of a
picture covered over the 56; then, on a tie, the setting that drops the fewest boxes (the largest `s`, `g`, `a`, `t`
and the lowest `q`), merge rule as today before the other. If no setting passes (1) and (2), nothing changes.

### Reported
Development (marked "tuned on"): for today's values and the chosen ones, faces left visible on each set, plates
hidden of 222, pictures more than 25% and more than 50% covered, median and mean share covered; what each rule
alone buys. Held out, least flattering first: faces left visible (k of n, 95% Wilson interval, by mark; the larger
of the script's count and the rater's look through the covered pictures), pictures more than 25% and more than
50% covered, median and mean share covered.

### What it cannot show
A rate for phone photos, night, rain or New York streets; whether a real face of impossible size (a person a hand's
width from the lens) is ever dropped: no development photo holds one, so rule (b) is judged only by what it does
not lose here. The rider's own look before sharing stays the last check.

### Changes after results were seen (third measurement)
1. **The look through the covered held-out pictures** (the second measurement's "Held out", last item) was not made
   by the rater: that run was cut off by the usage limit minutes after the score. It was made later the same day by
   another worker that built none of the covers and labelled none of the photos, after the script's count (2 of 69)
   was known, having read the label file and the rater's notes, and with the label boxes outlined on its enlarged
   crops. It could only add faces to the count, and it added none; a look made blind to the labels could have
   searched differently. No label, setting or score was changed.

## Faces behind glass, fourth measurement: the plan (2026-12-15, written and committed before any result)
Committed alone at about 15:15 New York time. Nothing below has been tried or scored.

### Why
With the covers as they are, every face left visible in three measurements is dark and behind glass: 4 of the 8
labelled faces behind glass stayed visible (tuning set 1 of 1, second set 1 of 5, third set 2 of 2) against 0 of
251 others. A driver behind the windshield of the reported car is the app's own scene. Eight faces, all of them
already looked at, cannot carry a tuning and a test.

### Sets
- **Development (may be tuned on, never reported as a result):** the 8 labelled faces behind glass of the three
  earlier sets, with their photos (26 + 30 + 30), and the other 251 labelled faces and the 222 labelled plates as
  the things a change must not lose.
- **Held out, to be made BEFORE any change is tried on it:** at least 40 public Commons photos showing a person
  behind a windshield or a car window (searches such as "driver behind windshield", "taxi driver car", "driver
  car window street", "bus driver windscreen", at most five per search, by search rank, none in an earlier set),
  fetched with the plain `User-Agent`, kept outside the repository with their source list. Labelled by a rater who
  builds nothing, by the label rules of the second measurement plus one mark, `reported-car` (the face is in the
  car that fills the picture), before any changed covers run on them. Aim: at least 30 labelled faces behind glass.
  Photos that turn out to hold no such face stay in (they count for the cost).
- The baseline (today's covers, commit 9e72c71) is scored on the held-out set in the same single run as the chosen
  change, so the result is a difference on photos neither was tuned on.

### What may be tried, on the development photos only (this list is closed)
1. **A lower face floor inside a car's glass.** A "glass region" is derived from each plate box the detectors or
   the reader find: as wide as 7 plate widths centred on the plate, from 1 to 6 plate widths above it (a front or
   rear window seen roughly head on). Inside it the face floor drops from 0.3 to one of {0.2, 0.15, 0.1}.
2. **An enlarged pass there:** the glass region read again in 320 px tiles enlarged to 640, or in 200 px tiles
   enlarged to 640.
3. **Light and glare:** the glass region read again after a tone change: gamma 0.5 (lifts shadow), or its range
   stretched between its 2nd and 98th percentiles, or both.
4. **A rule that needs no detector:** when the reported car's plate is placed (the reader's box), cover a band
   where heads sit behind the glass: 5 plate widths wide centred on the plate, from 2.5 to 4.5 plate widths above
   it. Offered to the rider as covers of their own kind (drawn by the app, one tap removes them), not silently.
Each is tried alone and with the ones before it. Nothing else changes (floors elsewhere, margins, size limits,
merge). No new model file.

### The choice (on development photos)
The change that hides the most of the 8 development glass faces, among those that (a) leave none of the other 251
labelled faces newly visible and all 222 plates hidden, (b) leave no development picture more than 25% covered that
is not so today, and (c) keep the detect step for a 1920 px photo under 10 s on the laptop. Ties: least mean share
covered, then fastest. With 8 faces this choice is weak by construction; the held-out set is the measurement.

### Reported, least flattering first
Held out: faces behind glass left visible, baseline against the chosen change (k of n, 95% Wilson interval, and
the same counting photos instead of faces, since faces in one car are not independent); the same for faces marked
`reported-car`; other faces left visible; pictures more than 25% covered; mean share covered; seconds per photo.
The rater then looks through the covered pictures; the larger count is the headline. If the change does not lower
the count of glass faces left visible on the held-out set, it is not shipped, and the warning stays as it is.

### What it cannot show
Night, rain, tinted glass, reflections of sky on the windshield, phone photos, and New York streets; rule 4's band
is drawn for a car seen roughly head on and will miss a driver seen from the side.

### Reading 1 of the fourth measurement (2026-12-15, about 15:15, before any number)
Made precise while writing the code, before anything was scored: a glass region is made only by a plate box the
detector scores at least 0.5 (and passes the size test of the third measurement), or by a box the plate reader
itself read; a face box counts inside a region when its centre lies in it; the band of rule 4 is drawn only above
the reader's own box. The code is in `lib/redact.js` (`glassRegions`, `glassBand`, `TUNE.face.glass`) and is off:
`TUNE` carries no `glass`, so the app's covers are unchanged.

### Reading 2 of the fourth measurement (2026-12-22; no held-out photo had been scored or looked at for it)
Made precise while writing rules 2 and 3 and scoring the development photos. The first four were fixed before any
development number of 2026-12-22 existed; the last three were made after development numbers were seen, and say so.
1. **Rule 2** reads each glass region again in square tiles of 320 or 200 px (overlapping by a quarter, each inside
   the region; a region smaller than a tile is read whole), each enlarged to the detector's 640. Regions that are
   nearly the same (the same plate found in two tiles, overlap above 0.7) are read once.
2. **Rule 3** reads the region again in tiles after the tone change: the stretch is between the 2nd and 98th
   percentiles of the region's own brightness (taken from a copy at most 256 px on a side), then gamma 0.5; "both"
   is the stretch first, then the gamma. Alone, its tiles are 320 px (the enlarged pass every picture already
   gets); with rule 2, rule 2's tiles, read plain and toned.
3. A box from these reads is a face box like any other: it counts from 0.3, or from rule 1's floor when rule 1 is
   on and its centre is in a region; the size test of the third measurement treats it as a box of the ordinary pass.
4. In the worker the regions come from the plate boxes just detected (0.5 or more, passing the size test) and from
   the reader's boxes when the page sends them; the bench has no reader box.
5. (After development numbers.) **The time cap (c)** is read on the median development photo at 1920 px, as the
   second measurement read its cap: the slowest development photo takes more than 10 s with the shipped covers, so
   read on the slowest photo the cap would rule out the baseline itself.
6. (After development numbers.) **A fault in rule 1 as left on 2026-12-15:** the worker decoded face boxes from 0.3
   up whatever the glass floor, so the rule, switched on, had no box to keep (its development figure came from
   wide-open runs, which keep boxes from 0.05). The worker now decodes down to the glass floor when rule 1 is on.
   Off, nothing changes.
7. (After development numbers.) `hiding-measure.mjs` cut scores to three places by rounding; it now cuts them
   without rounding up, so that a 0.2996 box in a run that keeps boxes from 0.2 is not scored as having reached 0.3.
   Runs recorded before 2026-12-22 were rounded.
The held-out set is scored once, baseline and choice from one run of the worker with the choice's values: scored
with the shipped values, only boxes from 0.3 up count, which are the shipped covers.
