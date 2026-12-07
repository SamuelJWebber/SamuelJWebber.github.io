# Plate benchmark

Scores the phone's own plate reader (`ocr-worker.js`, unchanged) on a folder of photos, and answers one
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
`--modes photo,live`, `--make-labels`.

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

- **Chosen or shared photo** (`fromGallery` then `readShot`): scaled to at most 2400 px, read with
  `{ maxSide: 1600, zoom: true }`. A plate counts at score 3.4 or more. It would go out in one tap only when
  the read did not need the closer second look.
- **Live camera** (`scanLoop`): a 1920 px frame read with `{ maxSide: 1280, maxLines: 16, refine: true }`,
  twice: the photo, then the same photo 4% smaller and moved slightly, standing in for the next frame of a
  hand-held phone. One tap needs the two reads to agree, or a single read at score 4.8 or more that did not
  need the second look. A still photo is not a moving camera: treat this mode as a rough stand-in.

It reports exactly right, wrong and no read; the one-tap count and how many of those are wrong, with a 95%
range (Wilson); the same by state when the labels have one; how often the true plate appears anywhere in the
reader's raw output; and the median read time. "Meets the target" needs the whole 95% range under 2%, which
takes at least 189 one-tap plates with none wrong. Fewer photos than that can show a miss, not a pass.

The location gate is not part of this: a one-tap send also needs a good GPS fix.

## Where the results go

`results.csv` (one row per photo), `summary.txt` and `summary.json`, in the output folder. They name real
plates. Keep them out of git.

## Tests

`tools/tests/bench.test.mjs` (`node --test` in `tools/tests`) covers the scoring rules with invented plates.
The rules mirror `app.js`; if the app's one-tap rules change, change `score.mjs` and that test with them.
