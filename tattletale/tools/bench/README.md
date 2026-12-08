# Plate benchmark

Scores the phone's own plate reader (`ocr-worker.js`, as the app runs it) on a folder of photos, and answers one
question: **of the plates that would go out in one tap, how many are wrong?** The target is under 2%.

The photos are of real cars, so they stay outside this repository. The harness takes the folder by path,
refuses a photos or output folder inside the repository, and aborts every request that is not to this
machine. No photo, plate or result is uploaded anywhere.

## Run it

    cd tattletale/tools/tests && npm install && npm install --no-save playwright && npx playwright install chromium
    cd ../.. 
    node tools/bench/bench.mjs --selftest                 # drawn TST plates: checks the harness only
    node tools/bench/bench.mjs D:/plates/ny-nj            # a folder of photos, anywhere outside the repo

Options: `--labels file.csv`, `--out folder` (default `<photos>/_tt-bench`), `--limit N` (an even sample),
`--modes photo,live`, `--make-labels`, and:

- `--variants far60,far45,angle,blur,shake,dusk,night` reads phone-like versions of each photo as well as (or
  instead of) the photo itself (`none`): the same picture at 60% or 45% size inside the frame (a car further away),
  squeezed and sheared (seen from about 45 degrees), smeared 10 px (a moving phone), smeared by a different
  amount in every frame (`shake`: a shaking hand, 10 px on average), and darkened with noise (dusk, night). They
  are made in the browser from the same pixels. They are stand-ins, not phone photos.
- `--burst N` gives the reader up to N frames for each look or tap, as the phone's camera does, and applies the
  app's own rules (`lib/capture.js`) to them. In dim light the frames carry different noise and are a few pixels
  apart, and the reader lines them up and averages them. With `shake` the sharpest frame of the burst is read.
  `--burst 1` (the default) is one frame, which is how the app read until 2026-12-08: run both for a before and
  after. A burst changes nothing for a bright, sharp photo.
- `--synth ny` or `--synth nj` paints a drawn plate in the current New York or New Jersey design over the plate
  in each photo (the photo's sidecar must give the plate's box), with an invented number starting `TST`, in the
  light the real plate was in. Combine it with `--variants` and `--burst`. **The result is synthetic**: it says
  how the readers cope with that layout and those letter shapes in these scenes, not how they do on real New
  York or New Jersey plates on real streets. The numbers vary only in their digits (and, for NJ, the last
  letter), so they say little about letters. An example of the drawn plate is saved beside the results.
- `--reader text` reads with the general text reader alone, which is how the app read before the plate models
  were added. Run once with it and once without to get a before and after on the same photos.

**Replaying real misses from a phone.** "Bad read" on the app's check screen keeps the picture and the reader's
answer on the phone; About > "Save bad reads as a .zip" writes a file with the pictures, a `labels.csv` and
`misses.json`. Unzip it outside the repository, fill in any blank plates in `labels.csv` by looking at the
pictures, and run the benchmark on that folder.

## The plate a person typed is the truth

The harness needs, for each photo, the plate as a person read it off the photo. It looks in this order:

1. `labels.csv` in the photos folder (or `--labels`): `file,plate,state`, one row per photo.
2. A `.txt` beside the photo: either the plate alone, `PLATE ST`, or OpenALPR's end-to-end format
   (tab-separated, plate in the sixth field).

A photo with neither is read and listed, but not scored.

**Your own saved photos.** "Save photo" in the app writes `tattletale-<PLATE>-<time>.jpg`. That plate is
whatever the report held, which is the reader's own answer unless you corrected it, so it cannot be the
truth: scoring the reader against itself gives 100%. Instead:

    node tools/bench/bench.mjs D:/plates/mine --make-labels

writes `labels.csv` with the app's plate in a last column as a hint. Open each photo, type the plate you
see into `plate` and the state into `state`, then run the benchmark. A saved photo has a caption strip with
the plate printed under the picture; the harness cuts that strip off before reading.

## What it measures

Each photo is put through the same steps the app uses:

- **Chosen or shared photo** (`fromGallery` then `readShot`): the photo at its own size, read with
  `{ zoom: true }`. It would go out in one tap only when the read is sure: the plate reader and the general
  reader read the same characters off the plate, the weakest character is at least 80% likely, the plate
  has a known format, and it is at least 90 px wide in the picture. With `--burst` this is also the read a tap
  gets when it stops on the check screen.
- **Live camera** (`scanLoop`): the frame read with `{ refine: true, live: true }`, twice: the photo, then the same photo 4%
  smaller and moved slightly, standing in for the next frame of a hand-held phone. One tap needs a sure read
  and a second frame that read the same plate. A still photo is not a moving camera: treat this mode as a
  rough stand-in.

With `--reader text` the older rules apply (photo: no closer second look needed; live: two frames agree, or one
clear first-pass read). The rules themselves live in `lib/report.js` and are shared with the app.

It reports exactly right, wrong and no read; the one-tap count and how many of those are wrong, with a 95%
range (Wilson); the same by state when the labels have one; how often the true plate appears anywhere in the
reader's raw output; and the median read time. "Meets the target" needs the whole 95% range under 2%, which
takes at least 189 one-tap plates with none wrong. Fewer photos than that can show a miss, not a pass.

The location gate is not part of this: a one-tap send also needs a good GPS fix.

## Where the results go

`results.csv` (one row per photo), `summary.txt` and `summary.json`, in the output folder. They name real
plates. Keep them out of git.

## Tests

`tools/tests/bench.test.mjs` (`node --test` in `tools/tests`) covers the scoring with invented plates. The
one-tap rules are not copied here: `score.mjs` takes them from `lib/report.js`, the same code the app runs.
