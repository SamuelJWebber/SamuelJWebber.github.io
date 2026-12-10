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
