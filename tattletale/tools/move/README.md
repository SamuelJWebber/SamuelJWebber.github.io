# Moving TattleTale into its own repository

**Where this stands (2026-12-09, parked by the owner at 21:30 ET).** Works: the script, tested on scratch copies of
the night's branch and of `main` (tree equal by hash and bytes, history and privacy checks, 80 of 80 unit tests,
four runs with the same head commit, every refusal tried). Not done: the publisher (described below, not written),
any run against GitHub's own `main`, the flow tests in a browser, and the worker tests. Nothing was pushed.

Written 2026-12-09. The plan of record (WO-PAGES-AND-TATTLETALE-2) is to move TattleTale from the folder `tattletale/`
of the public Pages repository into a private repository `tattletale-nyc`, and to keep publishing it at
`/tattletale/` byte for byte. Nothing here creates a repository, adds a remote or pushes. Proof levels: "tested on
a copy" (run tonight on a scratch clone), "read in the code", "from the docs", "unverified".

Two decisions are mixed up easily, so they are kept apart below:

- **A new repository, same address.** The source moves; `/tattletale/` on `samueljwebber.github.io` becomes a
  published mirror. Users see nothing. What breaks is on the developer's side.
- **A new address** (a domain, or another host). This is the only thing that separates TattleTale's storage
  from the other dashboards. It is a separate step, and it is the one that can lose data.

## The script

    bash tools/move/move-to-own-repo.sh <fresh clone of SamuelJWebber.github.io> <new folder> [--branch main]

It refuses: the live working folder (`$HOME/code/SamuelJWebber.github.io`, or `TT_LIVE_DIR`), a folder inside a
clone instead of its top, a shallow clone, any uncommitted or untracked file, a branch that differs from its
`origin` copy, an output folder that is not empty, inside the source, inside the live folder or inside another
repository. It copies the source with `git clone --no-local --single-branch --no-tags`, rewrites the copy with
git-filter-repo, leaves no remote, and checks its own result before printing a summary (also saved as
`.git/tt-move/summary.txt`; the old-to-new commit map is `.git/filter-repo/commit-map`).

**Which history is kept.** TattleTale was Curb Report until b16634b (2026-11-23). Git shows that its files lived in
`curb-report/` before that (172 of the 174 files are renames; `index.html` and `sw.js` stayed behind as the
forwarding page) and nowhere else: no file was ever renamed into either folder from anywhere else. So the two
earlier commits are kept with `curb-report/` as the root, at b16634b the root becomes exactly `tattletale/`, and from
then on `curb-report/` (the forwarder, which stays in the Pages repository) is dropped. Every other folder of the
Pages repository is dropped from every commit, and old objects are pruned from `.git`.

**git-filter-repo** (2.47 was used): `python -m pip install --user git-filter-repo`, or `apt install
git-filter-repo`, or `brew install git-filter-repo`. The script finds it as `git filter-repo`, `git-filter-repo` or
`python -m git_filter_repo`. It also needs bash and git (Git Bash on Windows, or Linux).

**Tested on a copy, 2026-12-09** (a `git clone --no-local` of the night's scratch clone; log in the scratch folder):

- Branch `claude/burn-2026-12-09` (main plus two notes commits): 48 commits (11 merges), first 2026-11-22 "Publish
  curb-report", last 2026-12-09. The head tree is `tattletale/`'s tree at the source head, by hash and by
  `diff -r` of the files (0 differences in 214). Every one of the 48 commits has the folder's exact tree at that
  commit. All 35 non-merge commits that changed `tattletale/` (33 on `main`) and the 2 that changed `curb-report/`
  before the rename are there.
- Two merge commits with no change of their own are gone (the main-line merge 3cc60ab of `claude/tt-plates-1`, and
  816113b); each one's tree is the tree of a kept commit, so only their messages are lost.
- Every path and every blob ever present in the new history was under `tattletale/` (or `curb-report/` before
  the rename) in the source: 214 paths, 364 blobs, 0 others. `.git` is 31 MB with 544 objects, all reachable.
- Every author and committer address is a no-reply address (GitHub's own, and Claude's); there are three
  identities, counted in the scratch notes, not here.
- `node --test` in `tools/tests`: 80 pass in the new repository, 80 in the source copy.
- Three runs (the same clone twice, and a fresh clone of it) gave the same head commit and tree. A run on `main`
  gave 46 commits whose head is the same commit as inside the branch run.
- Each refusal above was tried and stopped before writing anything.

## What would break, worst first

1. **A new address starts empty** (new address only; read in the code). Reports and photos (IndexedDB
   `tt-tattletale`, `lib/store.js`), bad reads (`tt-misses`, `lib/misses.js`), settings, AI keys and the computer's
   token (localStorage `curb.settings.v1`, `app.js`) and shared photos waiting (`tt-share` cache) all belong to the
   origin `https://samueljwebber.github.io`. An app opened or installed at another address has none of them.
   About > "Save a copy of everything" carries reports and photos across and "Bring in a saved copy" adds them
   (`lib/backup.js`; unit-tested with fake IndexedDB, never seen on a phone). Not carried: settings and keys (never
   in a copy, by design: retype them) and bad reads (they can be saved as a .zip for `tools/bench`, but there is
   no way to bring them back in; keep that .zip).
2. **A copied publisher would publish to the wrong folder, from the wrong bytes** (read in the code). The other
   dashboards' `tools/publish_site.py` mirrors `dist/` into a folder named after the clone folder. TattleTale has
   no `dist/`, and a clone named `tattletale-nyc` would publish to `/tattletale-nyc/` while `/tattletale/` (where
   every installed copy lives) stopped getting releases. Its publisher must name `tattletale` itself (below).
3. **Line endings** (tested on a copy). The Pages repository has `.gitattributes` `* -text`; the new repository
   has none. On this laptop Git for Windows sets `core.autocrlf=true`, and a plain clone of the new repository
   had CRLF in 52 of its 214 files, so a publisher copying the working folder would change 52 published files.
   With `* -text` added and the files checked out again: 0 differ. A copy made with `git archive HEAD`: 0 differ.
   So: `.gitattributes` with `* -text` is the first commit after the move, and the publisher copies from git
   objects, never from the working folder.
4. **Open branches do not move, and the old folder can still be edited** (read in the code and the script). The
   script takes one branch. Work on other branches (tonight's `claude/burn-2026-12-09`, anything parked) must be
   merged into `main` first, or carried over afterwards with `git format-patch --relative=tattletale` and `git am`.
   After the move, anyone editing `tattletale/` in the Pages repository has the edit overwritten by the next
   publish: the Pages `CLAUDE.md`/`AGENTS.md` rule must say "mirror, never hand-edit" on the same day.
5. **The installed app is tied to its address** (new address only; read in the code, unverified on a phone).
   The manifest has no `id`, so the app's identity is its `start_url`; `start_url`, `scope` and the share target
   are relative (`./#report`, `./`, `./share-target`), so they work at any path. At a new address it is a second
   app: the old home-screen icon keeps opening the old address, Android's share menu lists both while both are
   installed, and camera, location and the "keep my data" storage grant are asked for again. The reader's 28 MB
   (`tt-models-1`) downloads again.
6. **Service worker and caches** (read in the code). `sw.js` is registered from the page as `sw.js`, so its scope
   is the folder it is served from (`/tattletale/` now, `/` at the root of a new host). Its caches belong to the
   origin. Page loads go to the network first and fall back to the cache, so an online visit to `/tattletale/`
   always gets what is published there. Hence the mover page must be the whole app with a notice, not a bare
   link: a bare page would strand the data, because "Save a copy of everything" runs only inside the app.
7. **The shared AI Worker and the relay refuse any other site** (new address only; read in the code).
   `tools/worker/worker.js` and `wrangler.toml` allow only `https://samueljwebber.github.io` (it answers 403 "not
   allowed from this site" to others); `tools/tattletale_relay.py` has the same default `--origin`. The new
   address must be added (`ALLOWED_ORIGIN` takes a comma list). Nothing is deployed from this copy today:
   `config.js` has no Worker address.
8. **The Deploy to Cloudflare button** (from the docs). `README.md` and `tools/worker/README.md` point it at
   `github.com/SamuelJWebber/SamuelJWebber.github.io/tree/main/tattletale/tools/worker`. Cloudflare's docs say the
   repository must be public for others to use the button
   (developers.cloudflare.com/workers/platform/deploy-buttons/). So it cannot point at the private repository;
   it keeps working as long as the public mirror keeps `tools/worker/`, which a byte-identical mirror does.
9. **The hub's own files** (read in the code; Pages tests run on the copy: 10 pass). `data/portfolio_status.json`
   says `source_repo` `SamuelJWebber/SamuelJWebber.github.io` and `publish_mode` `hub-direct`; after the move
   `SamuelJWebber/tattletale-nyc` and `hub-mirror` (the value the other mirrors use), then
   `python tools/check_freshness.py --update-index`. The root `README.md` row ("None yet... this folder is its
   source"), `CLAUDE.md`, `AGENTS.md` and `HANDOFF.md` say the same and need the same edit. Nothing breaks
   meanwhile: the date tests use the 2026-11-22 fixture, the leak test scans only the files the Pages repository
   owns (not `tattletale/`), the size test sees the same bytes, and `check_freshness.py` reads no git history.
10. **No CI for TattleTale yet** (read in the code). The Pages workflow runs only its 10 Python tests; the 80 node
    tests run nowhere. The new repository needs its own workflow. GitHub's docs: Actions on a private repository
    use the plan's included minutes and are charged beyond them (docs.github.com, "Creating a GitHub Pages site").
11. **Commit hashes in the text** (tested on a copy). Every commit gets a new hash. Commit messages are rewritten
    by git-filter-repo, but `HANDOFF.md`, `README.md` and the hub quote Pages hashes (b16634b, 7bb70f9...), which
    stay valid only in the Pages repository. Keep `.git/filter-repo/commit-map` (commit it in the new repository).
12. **Paths that assume the folder** (read in the code; unit tests tested on a copy). `tools/bench/bench.mjs` finds
    the repository by walking up to the nearest `.git`: in the new repository that is the app's own root, so
    photos inside the app are still refused. The flow, first-run, shell and bench scripts find the app as
    `../..` from their own folder, which still holds. Only comments and docs say "run from `tattletale/`" or
    `cd tattletale/tools/tests`.
13. **Unchanged by either move** (read in the code): Google Fonts (`index.html`), NYC Open Data, OpenRouter, the
    GitHub API in the model lab, and the 311 and DEP links. `curb-report/` stays in the Pages repository and
    forwards to `../tattletale/`; at a new address it should later forward there directly.

## What the move does not fix

- **Other dashboards can still read the plates.** Storage belongs to an origin, and `samueljwebber.github.io` is
  one origin for every page on it: the five other dashboards, anything published there later, and even a GitHub
  Pages project site of `tattletale-nyc` itself, which would be served at `samueljwebber.github.io/tattletale-nyc/`.
  Any script on any of them can open TattleTale's IndexedDB (plates, photos, places, times) and its localStorage
  (keys). Only a different origin separates them: a domain of its own, or another host. A new repository does not.
- **The code stays public.** A byte-identical mirror publishes everything in the folder (README, HANDOFF, tools,
  tests), and all of `tattletale/`'s history stays in the public Pages history. The private repository keeps
  private only what is added later and left out of the mirror (the map-tile scripts, the Android prototype).
- GitHub's docs ("What is GitHub Pages?"): a Pages site is public even when its repository is private, and Pages
  from a private repository needs a plan that allows it. On `github.io` it would still share the origin.

## The publisher TattleTale would need (not written; it would push)

`tools/publish_site.py` in `tattletale-nyc`, modelled on the other dashboards' but different in four ways:

- The target folder is fixed: `tattletale/` in the Pages checkout, whatever the clone is called. It never touches
  `curb-report/` or any other folder.
- It publishes the files of a commit (`git archive HEAD`, or `git ls-files` with each blob's bytes), refuses a
  dirty working folder, and names the commit in the Pages commit message (`Publish tattletale from
  tattletale-nyc@<sha>`).
- What it leaves out is a short list in `tools/publish_exclude.txt`: only files that exist for the private
  repository (`.gitattributes`, `.github/`, the commit map, later folders such as `android/`). Everything that is in
  `/tattletale/` today, `tools/tests/.gitignore` included, stays published, so the bytes do not change.
- It deletes from `tattletale/` what the source no longer has, compares byte for byte, does `git pull --rebase`
  first, and pushes only with Sam's yes (pushing to Pages `main` is publishing). Its first run after the move must
  say "0 new or changed, 0 removed"; anything else means the mirror is not byte-identical and stops the move.

## On the day

Sam (only Sam can):

1. Choose: the same address for now (recommended: it changes nothing for anyone), or a new address (a domain or
   another host means an account or a purchase). The address can come later, as its own step.
2. Create the private repository `SamuelJWebber/tattletale-nyc` on GitHub, empty: no README, licence or .gitignore.
3. Say yes to the Pages change that marks `tattletale/` as a mirror (it changes one row of the live hub page).

An agent, in `code/.codex-temp`, never in the live folder:

1. Merge or park every branch with `tattletale/` work (`git log --oneline main..origin/<branch> -- tattletale/` for
   each); from here on nobody edits `tattletale/` in the Pages repository.
2. `GH_TOKEN=$(gh auth token --user SamuelJWebber) git clone https://github.com/SamuelJWebber/SamuelJWebber.github.io.git pages-move`
3. `bash pages-move/tattletale/tools/move/move-to-own-repo.sh pages-move tattletale-nyc` and read the summary; run
   it again into a second folder and check that the head commit is the same.
4. In `tattletale-nyc`, one commit: `.gitattributes` (`* -text`), a workflow running `node --test` in `tools/tests`,
   `tools/publish_site.py` and `tools/publish_exclude.txt`, the commit map, and the wording in README, HANDOFF and
   the bench docs. `node --test` must still give 80 (or the count of the day).
5. Check `gh repo view SamuelJWebber/tattletale-nyc --json visibility` says PRIVATE, then `git remote add origin
   https://github.com/SamuelJWebber/tattletale-nyc.git` and push `main` with `GH_TOKEN` set for that command.
6. Publisher dry run against a fresh Pages clone: "0 new or changed, 0 removed", or stop.
7. A Pages branch: the mirror rule in `CLAUDE.md` and `AGENTS.md`, the README row, `HANDOFF.md`, the
   `data/portfolio_status.json` row, `check_freshness.py --update-index`, the 10 tests. Merged on Sam's yes.
8. From then on all TattleTale work happens in `tattletale-nyc` and reaches `/tattletale/` only through its publisher.

## Rolling back

- Before the Pages change is merged nothing live has changed: delete the local result; Sam can archive or delete
  the private repository.
- After it: revert the Pages commit and edit `tattletale/` there again. Anything published from `tattletale-nyc`
  is already in the Pages repository, so nothing is lost; files kept out of the mirror are copied back by hand or
  stay in the private repository. Users notice nothing, because `/tattletale/` never moved.
- A new address: keep the full app running at `/tattletale/` until Sam has saved a copy, brought it in at the new
  address and checked it there. The old address must never clear storage or unregister its service worker; if the
  new address is given up, the old one still has everything.
