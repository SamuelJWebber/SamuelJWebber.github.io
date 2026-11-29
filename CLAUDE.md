# CLAUDE.md: SamuelJWebber.github.io

This repo is **PUBLIC** and is the live GitHub Pages site. It holds dashboard files only. Anything on `main` is live within minutes: pushing to `main` is publishing.

## Rules

- Each dashboard folder is a published mirror of its source repo's `dist/`. They are published by that repo's `tools/publish_site.py`. Never hand-edit a mirrored folder. Citi Bike is the one exception to the `dist/` rule: `dashboard.html` becomes `citibike-dashboard/index.html`.
- Clone a source repo under its own name. The script publishes into the folder named after the clone folder, next to the Pages clone.
- Keep `market-calibration-atlas/downloads/forward-kalshi-*.parquet` out (atlas REVIEW R2-7). A test checks this.
- `.gitattributes` is `* -text`: LF only, no CRLF.
- Nothing personal in any commit: no emails, local paths, tokens or raw private data. `tests/test_no_leaks.py` scans the files this repo owns (`OWNED_PATHS`).
- `tattletale/` and `curb-report/` are not mirrors yet; TattleTale's only source is `tattletale/` until it moves to its own repo. Do not change `curb-report/` (installed copies forward from it). The path `/tattletale/` must never change.
- Hub table: edit `data/portfolio_status.json`, then run `python tools/check_freshness.py --update-index`. Never hand-edit the freshness table in `index.html`.
- Date-math tests use `tests/fixtures/portfolio_status_2026-11-22.json`, so refreshing the live manifest cannot break them.

## Before every push

    python -m unittest discover -s tests -v

CI (`.github/workflows/tests.yml`) runs the same command. See `HANDOFF.md` for the state and the publish recipe.
