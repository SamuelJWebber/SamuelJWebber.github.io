# How well a record hides plates and faces: results (2026-12-10, by the rules in HIDING-SPEC.md)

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

## Faces (26 street photos with people from Wikimedia Commons; kept outside this repository)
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
None: `TUNE` is as committed at 69c1245.
