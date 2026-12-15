# How well a record hides plates and faces: results (plates 2026-12-10; faces 2026-12-10 and 2026-12-15, by the rules in HIDING-SPEC.md)

Seen on the data, on a laptop (headless Chromium, the app's own `redact-worker.js`). Nothing here was measured on a
phone. Least flattering figure first.

## Plates (OpenALPR `endtoend/us`, 222 photos, one labelled plate each)
- **Held out, final values: 67 of 67 labelled plates fully inside the covers (95% interval 94.6 to 100%).** The data
  are consistent with up to about 1 plate in 20 being missed on photos like these.
- Tuning part: 155 of 155 with the starting values, so by the spec the values stayed as committed at 69c1245 (no
  value on the grid hid more). All 222: 222 of 222 (95% interval 98.3 to 100%). Plate covers alone give the same.
- Cost: the median photo has 2.0% of its area covered (tuning 2.2%, held out 1.6%).
- **Why this is weaker than it looks.** The plate detector is the one the app's reader uses, and it was chosen on these
  same 222 photos (it puts its top box on the labelled plate in 219 of them), so this set says more about the margins
  than about the detector. The photos are daylight, mostly Californian cars, mostly 1280 px wide, and the plate is
  usually the main subject. Plates far in the background, at a steep angle, dirty, at night or smeared were not
  measured.

## Faces behind glass, fourth measurement (2026-12-15): started, no result yet
By `HIDING-SPEC.md`, "Faces behind glass, fourth measurement" (plan committed 16543f5 at 15:09 New York time, before
anything was tried). **There is no held-out figure.** 35 held-out photos are fetched; their labelling had started.

### Development only (the three earlier sets, 86 pictures; seen on the data, **tuned on**, not a result)
Scored in Node from the wide-open boxes already recorded; the covers the app ships are unchanged (the rule is off).

| | faces behind glass left visible | other faces left | pictures more than 25% covered | mean share covered |
| --- | --: | --: | --: | --: |
| the covers as shipped | 4 of 8 | 0 of 251 | 1 of 86 | 6.5% |
| rule 1, face floor 0.2 inside a car's glass | 3 of 8 | 0 of 251 | 1 | 6.7% |
| floor 0.15 | 3 of 8 | 0 of 251 | 1 | 7.0% |
| floor 0.1 | 3 of 8 | 0 of 251 | 1 | 7.3% |
| floor 0.05 | 3 of 8 | 0 of 251 | 6 | 8.9% |

- Rule 1 alone hides one more (a taxi driver behind his windshield, at any floor from 0.2 down). The other three
  stay visible at every floor: for a driver behind a food truck's windshield and a driver seen through a side
  window the detector gives no box at all there, and the dim face behind a shop window has no plate under it, so
  no glass region. A lower floor is not enough.
- Rule 4, the band over where heads sit (with rule 1), scored the same way at 15:18, the reader's box stood in for
  by the detector's plate boxes scoring 0.5 or more (the recorded runs hold no reader box): 3 of 8 left at both
  band sizes tried (2.5 to 4.5 plate widths above the plate, 5 wide; and 1.5 to 5 above, 6 wide), the same three;
  pictures more than 25% covered 4 -> 5 and 4 -> 8, mean share 7.9% -> 9.2% and 10.3% (this baseline counts the
  stand-in plate boxes as covered too). The three faces it cannot reach are not above a plate seen head on: a
  driver behind a food truck's windshield (no plate found under him), a face behind a shop window (no car), a
  driver seen through a side window. **So neither cheap rule fixes the misses seen so far**; rules 2 and 3 (an
  enlarged pass and a tone change inside the glass) are not written. The held-out set (35 photos, being labelled)
  is the measurement that decides; nothing is shipped from this section.

## Faces and plates, third measurement (2026-12-15): boxes of impossible size
By `HIDING-SPEC.md`, "Faces and plates, third measurement"; the rules were committed (d362da3, 13:19 New York time)
before any figure here existed. Scored in Node from boxes already recorded, with `tools/bench/hiding-limits.mjs`.

### Held out (30 other photos, labelled by a rater who built none of this; seen on the data, one rater)
- **Faces left visible with the chosen values: 2 of 69 (2.9%; 95% interval 0.8 to 10.0%).** Both are faces behind
  glass in the dark: a driver behind a windscreen, 46 px high, and one in profile behind glass, 20 px high; nothing
  of either was covered. By mark: behind glass 2 of 2, dark 2 of 9, profile 1 of 23, partly hidden 0 of 11, no mark
  0 of 32 (a face can carry several marks). With the two earlier measurements' misses (a driver behind a windscreen,
  a dim face behind a shop window), **every face left visible so far is dark and behind glass.**
- **Covered area: no picture more than 25% covered** (the most covered: 19.4%); median 3.0%, mean 4.8%. On the
  30 photos of the second measurement, before the limits, 9 were more than half covered.
- **The look through the 30 covered pictures finds the same 2 faces showing, and no other face of 20 px or more.**
  Still showing eyes, nose or mouth: the taxi driver behind the windscreen (46 px, front, in shade: his face and the
  hand at it can be made out through the glass when enlarged) and a driver seen through a car's side window (20 px,
  profile, dark); both labelled, both the script's misses. Under 20 px, not counted by the label rule but showing:
  two more drivers behind glass (about 11 px behind a windscreen full of reflections; about 12 px in profile behind
  a van's side window), a girl in profile in a 1930s crowd (about 14 px), and far faces of 8 to 15 px in the crowd
  and long-street photos; one printed face (a billboard) is uncovered. Headline, the larger of the two counts:
  **2 of 69**. Every picture was looked at whole and every band holding people enlarged 2 to 10 times, dark windows
  also brightened, by a worker that built none of the covers and labelled none of the photos, on 2026-12-15, after
  the script's count was known and with the label boxes outlined on the crops (spec, "Changes after results were
  seen (third measurement)"). One look, by one worker: a second rater could call a face of 20 px or so differently.
- Labelled 2026-12-15 by a worker that built none of the covers: 494 proposals shown, 67 accepted (8 boxes redrawn),
  2 faces added by hand, 3 printed faces set apart and not counted; 69 faces on 14 photos (16 hold none); every one
  of the 132 enlarged tiles searched. The label file's SHA-256 (2e1bea9d...) was recorded at 14:01:58 New York
  time; the covers first ran on these photos at 14:02:38. Scored once, with `hiding-score.mjs` and the committed
  `TUNE` (commit f803b5a), median 4.1 s per photo as the script estimates it.
- **What it cannot show:** one rater and 69 faces, so 3% cannot be told from 1% or 10%; Commons photos picked by
  search, none from a phone held by a rider; night, rain, glare; and nothing about the large-box rule, since no
  photo here holds a face that large. Faces behind glass are what the detector does not find: a driver sitting in
  the reported car is exactly that case, so the rider's look before sharing matters most there.

### Development photos (the 26 tuning photos and the 30 photos of the second measurement; seen on the data, **tuned on**)
The 30 photos of the second measurement are no longer held out: their boxes were looked at to find the cause.

| 56 pictures, 190 labelled faces; 222 labelled plates | values until now | chosen values |
| --- | --: | --: |
| faces left visible, tuning photos | 1 of 97 | 1 of 97 |
| faces left visible, the 30 photos of the second measurement | 1 of 93 | 1 of 93 |
| labelled plates fully inside the plate covers alone | 222 of 222 | 222 of 222 |
| pictures more than 25% covered | 11 | 1 |
| pictures more than 50% covered | 9 | 0 |
| median share of a picture covered | 8.4% | 5.6% |
| mean share of a picture covered | 19.7% | 7.3% |

- **Chosen** (all 288 settings of the grid passed both conditions, so the choice was made on covered area alone, as
  the rule says): a face box from the enlarged pass longer than 0.4 of its 320 px tile (128 px) is dropped; a face
  box from the other passes longer than 0.25 of the picture's shorter side is kept only when it scores 0.8 or
  more; a plate box that covers more than 6% of the picture and is taller than 0.9 times its width is dropped;
  covers are joined into one rectangle only above an overlap (IoU) of 0.3, or when one lies inside the other. The
  same two faces stay visible as before (a driver behind a windscreen; a dim face behind a shop window).
- **What each rule buys alone** (pictures over 25% / over 50% covered of 56; mean share): none 11 / 9, 19.7%;
  the enlarged-pass limit at 0.5: 9 / 7, 16.9%; the large-box rule at 0.35 and 0.8: 11 / 9, 19.7% (nothing by
  itself at that value); the plate rule at 3% and 0.8: 8 / 4, 15.1%; the merge threshold: 10 / 7, 16.5%. Together
  at the chosen values: 1 / 0, 7.3%. The rules work on different pictures, and a picture is freed only when every
  box that blacks it out is dropped.
- **Why this is weaker than it looks.** The rules were written after looking at the very boxes that caused the
  over-covering on 30 of these 56 pictures, and their values were chosen on all 56. No development photo holds a
  real face large enough to meet the large-box rule, so nothing here says what that rule would lose: a person a
  hand's width from the lens whose face scores under 0.8 would now go uncovered. The rider's look before sharing is
  the check for that, and such a face is the hardest one to overlook. The plate figure uses the plate covers
  alone, on photos the plate detector was chosen on.

## Faces, second measurement (2026-12-15, by HIDING-SPEC.md "Faces, second measurement")

### Held out (30 photos, labelled by a worker who built none of this; seen on the data, one rater)
- **Faces left visible with the final values: 1 of 93 (1.1%; 95% interval 0.2 to 5.8%).** Two of the 30 files turned
  out to be one photograph in two gradings; counting it once, with the darker copy kept, **1 of 84 (0.2 to 6.4%)**
  (0 of 84 with the lighter copy kept). By mark: no mark 0 of 38, profile 0 of 23, partly hidden 0 of 12, dark 1 of
  25 (0.7 to 19.5%), behind glass 1 of 5. The intervals by mark are wide: 12 partly hidden faces allow up to 24%.
- Faces still showing eyes, nose or mouth on the covered pictures, by eye (all 30 looked at, enlarged where people
  are): 1, the same face; no face the labels had missed was found showing. Headline (the larger): **1 of 93**.
- **The face left:** a dim face behind a dark shop window, 22 px high, in the darker grading of a rainy New York street
  photo. The detector scores it 0.21 there, under the 0.3 floor; in the lighter grading of the same photo it scores
  0.77 and is hidden. Like the tuning set's one miss (a driver behind a windscreen), it is dark and behind glass.
- **What the tuning bought on photos it never saw:** with the values before 2026-12-15, 4 of 93 were left (4.3%; 1.7
  to 10.5%): a couple cheek to cheek (both faces), a face behind a raised hand, and the shop-window face. Partly
  hidden went from 3 of 12 to 0 of 12.
- **What it cost, worse than on the tuning set:** the median share of a picture under covers went from 6.1% to
  **12.0%, above the 8% cap the values were chosen under** (7.0% on the tuning photos). 9 of the 30 pictures are more
  than half covered (5 before). Three pictures with no person in them are covered entirely (two views of parked
  cars from above, a close-up of a wet bike-lane marking) and a fourth, a motion-blurred street sweeper, 94% (4%
  before). The 13 photos with no labelled face have a median of 11.0% covered (4.1% before). Median seconds per
  1920 px photo: 5.0 (2.0 before; both estimated from the runs' time per detector read, not measured at 1920 px), 6
  of 30 over 8 s.
- Labelled by: an Opus worker that built none of the covers, on 2026-12-15, from the detector's wide-open proposals
  (825 shown, at least 0.2 and 16 px high; 91 accepted, 13 of them with a redrawn box) and a search by eye of every
  1.6x tile of all 30 photos plus closer crops of every crowd; 2 faces added by hand; 93 faces on 17 photos (13 hold
  none); 3 printed faces (posters) kept apart and not counted. The label file's SHA-256 was recorded before the final
  values were run on these photos. Scored once, with `hiding-score.mjs` at commit 55bd77a (branch at 1257978); the
  values before 2026-12-15 were scored from the same labels and the wide-open run's boxes.
- **What it cannot show:** one rater, and 93 faces, so a rate of a few percent cannot be told from zero; Commons
  photos picked by search, mostly daylight or dusk, from many cities, none from a phone held by a rider; faces under
  20 px (the crowd photos hold many of 15 to 19 px, not counted, though almost all happen to be under a cover); heavy
  night, glare and reflections; any time on a phone.

### Tuning set (26 photos, 97 labelled faces on 18 of them; seen on the data, laptop, headless Chromium)
These figures were tuned on: they say how the choice was made, not how well it hides on new photos.

| | today's values (until 2026-12-15) | final values |
| --- | --: | --: |
| faces left visible | 4 of 97 (95% 1.6 to 10.1%) | 1 of 97 (95% 0.2 to 5.6%) |
| by mark: profile | 2 of 23 | 0 of 23 |
| partly hidden | 0 of 8 | 0 of 8 |
| behind glass | 1 of 1 | 1 of 1 |
| dark | 3 of 4 | 1 of 4 |
| no mark | 0 of 63 | 0 of 63 |
| median share of a picture covered | 2.9% | 7.0% |
| median seconds per photo, 1920 px wide, one thread | 2.8 (estimated) | 6.2 (run; 3.1 to 11.3) |

- **Final values:** face floor 0.3 (unchanged), plus a pass of 320 px tiles enlarged to the detector's 640 px (a
  20 px face is read at 40 px), plus wider margins for a face box scoring under 0.5 (45% each side, 70% above, 35%
  below, at least 8 px). No mirrored pass. Plates unchanged. Chosen by the spec's rule among 40 settings: the most
  hidden within the caps (median area at most 8%, at most 8 s per 1920 px photo), then the least area.
- **Left visible with today's values:** a woman in profile crossing between two men (f02, 19 px, nothing covered);
  a driver behind a food truck's windshield (f04, 35 px, nothing covered); a woman standing at the kerb at night
  (f06, 23 px, 90% of the middle covered); a man in profile in shade (f19, 21 px, 97% covered). **With the final
  values only the driver behind the windshield is left**: no setting of the 40 that stays inside the caps finds him.
- **What it costs:** the covered share of the median picture goes from 2.9% to 7.0%, and the detect step from about 2.8 s
  (estimated from the run's time per detector read) to 6.2 s (measured: the 26 photos scaled to 1920 px wide, one
  thread, headless Chromium) on this laptop. Tall photos take longest: the three 1920 x 2880 ones take 11 s, and 4 of
  the 26 are over 8 s. A phone is several times slower than this laptop: on a phone this is likely tens of
  seconds per photo (unverified: nothing has run on a phone).
- Lower floors hide every labelled face but cover far more (floor 0.15 with the mirrored pass: 0 left, 13% covered;
  floor 0.1: 0 left, 19%; floor 0.05: 69% and more), outside the area cap.
- **Labels:** 97 faces by one worker who also chose the values (not independent), from the detector's own
  proposals plus a search by eye. The 2026-12-10 count was "about 83 on 19 photos"; this one has 97 on 18, mostly
  because f06 (a night crowd in masks: 13 faces here, 1 then) and f14 (14 here, 10 then) were counted fully, while
  f22 (3 then, 0 here: its faces are 12 to 16 px) and f05 (7 then, 5 here) went down. The search was not equally
  thorough on every photo (spec, "Changes after results were seen", item 4).

## Faces, first count (26 street photos with people from Wikimedia Commons; kept outside this repository)
- **5 of about 83 faces at least 20 px high stayed at least partly visible, on 19 photos that had such faces.** Two are
  faces in profile, two are faces half hidden behind another person, one is a driver seen dimly through a windshield
  (counted as visible, the least flattering reading).
- Counted by eye by the worker who built the covers, on the covered pictures with zoomed crops; one rater, no second
  look; the total of faces is approximate. The photos were chosen by a search, not drawn at random.
- Cost: false covers on building ornaments, signs and a facade; 0 to 13% of a picture covered (median 2.75%).
- Not measured: phone photos, night (one photo was at night), rain, reflections in glass, faces turned more than a
  profile, crowds, faces under 20 px.

## What this means for a record
The rider's look before sharing is not optional: the screen asks for it, and a drag covers what the detectors missed.
Profiles and half-hidden faces are what the detector missed here.

## Changes after results were seen
None for plates: `TUNE.plate` is as committed at 69c1245. `TUNE.face` changed on 2026-12-15 by the second
measurement's own rule (above), not after a result was seen. The plate figures cannot get worse from it: nothing
plates use changed (their tiles, floor, margins and the merge rule are the same), and the face covers only add to
the union a plate must lie inside.
