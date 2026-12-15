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

### Held out (30 photos, labelled by a worker who built none of this): NOT YET MEASURED
- Faces left visible with the final values: **_____ of _____** (95% interval _____ to _____), by mark: _____.
- Faces still showing eyes, nose or mouth on the covered pictures, by eye: _____. Headline (the larger): _____.
- Labelled by: _____, on _____. Scored once, with `hiding-score.mjs` at commit _____.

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
