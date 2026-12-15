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
