# HANDOFF: SamuelJWebber.github.io (public GitHub Pages hub)

Rewritten 2026-11-29. Read CLAUDE.md first. Pushing to `main` is publishing.

## State (checked 2026-11-29, main at 39e0d31)
- Live site = main. Published tree 386.7 MB in 2,655 files; all history adds only 6.1 MB. Pages limit is 1 GB.
- Largest folders: market-calibration-atlas/downloads 131 MB, nyc-street-flow/research 109 MB, market-calibration-atlas/data 65 MB, senate-coattails/data 40 MB, tattletale 39 MB. Largest file 15.1 MB.
- `tests/test_size_budget.py` fails above 800 MB total or 50 MB per file.
- Git LFS is no fix: a branch-built Pages site serves LFS pointer files, not data.
- Scan of 2026-11-29: no secrets, local paths or personal contact details.
- Tests: `python -m unittest discover -s tests -v` (10 tests). CI: `.github/workflows/tests.yml`.
- The hub's freshness table comes from `data/portfolio_status.json` (a dated 2026-11-22 snapshot, verified_at kept).
  Refresh the table with `python tools/check_freshness.py --update-index`.
- `check_freshness.py --as-of <today>` exits 1 when a scheduled dashboard is stale. That is expected until the
  manifest is refreshed; the date-math tests use `tests/fixtures/portfolio_status_2026-11-22.json` instead.

## Mirrors versus their sources (11-29)
| Folder | Source repo | State |
|---|---|---|
| nyc-street-flow | nyc-street-flow dist/ | equal |
| senate-coattails | senate-coattails dist/ | equal |
| market-calibration-atlas | market-calibration-atlas dist/ | equal minus 4 held-back files |
| citibike-dashboard | citibike-dashboard dashboard.html | differs only in builtAt (data through 2026-10-31 in both) |
| tattletale, curb-report | none: this folder is the source | `/tattletale/` path must not change |
Other cards (credit-card-data, abs-risk, ski-rentals-2027, sale-shortlist) are linked, not hosted here.
Other sessions also publish into this repo; rebase before pushing and never touch their folders.

## Publish recipe (cloud, proved by a dry run on 2026-11-29)
The script publishes into the folder named after the clone folder, so clone both repos side by side under their own names:

    mkdir /tmp/pub && cd /tmp/pub
    git clone https://github.com/SamuelJWebber/SamuelJWebber.github.io.git
    git clone https://github.com/SamuelJWebber/citibike-dashboard.git   # private: needs the repo attached
    cd citibike-dashboard && python tools/publish_site.py --dry-run
    # expect: citibike-dashboard: 1 file(s) published, 1 new or changed  (+ index.html; only builtAt differs)
    python tools/publish_site.py   # LIVE push to Pages main: only with Sam's yes or an explicit task prompt

Then in the Pages clone: update the citibike entry of `data/portfolio_status.json` (snapshot_date and
latest_commit_date today, latest_commit_sha the publish commit, data_through, sync_due_after and
next_watch_date one month on), run `python tools/check_freshness.py --update-index`, run the tests, commit, push.
Check the live page's builtAt once. Other sources use their own `tools/publish_site.py` the same way.

## Publishes due
- citibike-dashboard: after each monthly refresh. The Action runs on the 14th (next 2026-12-14) and does NOT publish.
  Sam is away from Dec 14. WO-NYC-MOBILITY-2 may automate this; otherwise WO-PAGES-AND-TATTLETALE-5 on or after Dec 15.
- senate-coattails: after its 2026-12-21 certified rerun (laptop task that never publishes).
- market-calibration-atlas: after its draft PR #1 is merged (two dead download links on the live page), via the atlas's own script.

## Open, Sam's call (fix in the source repo, then publish)
- Kalshi terms (atlas R2-7, a human must read them in a browser): `downloads/kalshi.parquet`, `data/intraday/kalshi-raw.json.gz`.
- Third-party report texts in nyc-street-flow/research/global-study/ (Calgary 2016 says "All rights reserved"; recommended: link the city's copy instead).
- TattleTale Stats page: station-house split, yes or no (Drive file in phone-agent-playbooks).

## Next orders (see the work-orders brief)
- WO-PAGES-AND-TATTLETALE-2: move TattleTale to the private repo tattletale-nyc, keeping `/tattletale/` byte-identical.
- WO-3: save TattleTale's tile scripts and tests from the laptop before Dec 14.
- WO-4: Android prototype into tattletale-nyc/android/; then archive tattletale-android-test (Sam's).

## This session (WO-PAGES-AND-TATTLETALE-1)
- Done on branch `claude/work-orders-2026-11-29`: fixture + tests pinned to it, TattleTale manifest row and index,
  size test, CI workflow, CLAUDE.md, AGENTS.md, this file, leak-test OWNED_PATHS.
- Not yet on main: merging is Sam's call (it changes one row of the live home page).
