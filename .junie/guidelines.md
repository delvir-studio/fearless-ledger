# Junie guidelines for Fearless Ledger

## Data rules (hard)
- Never read, copy, print or commit anything from the hackathon data repo or from `data/`.
  The data is licensed for the hackathon only and must not be redistributed.
- Never stage `*.zst`, `*.jsonl`, `data/**`, `.deploy/**` or `*.local.md`. Check `git diff --cached --name-only` before every commit.
- Run Python with `-I` (isolated mode).

## Project map
- `pipeline/extract.py` streams GRID feeds into `data/derived/games.json`.
- `pipeline/build.py` builds `data/derived/scout.json` (aggregates, replays, backtest).
- `web/src/model.ts` mirrors `remaining_pool`, `depth` and `ban_scores` in `build.py`.
  Change both together; `pipeline/fixtures/model_cases.json` is the shared test fixture.
- `web/src/views/` holds the three screens. Build DOM with `h()` from `ui.ts`; never use `innerHTML`.

## Checks before you finish
- `npx tsc --noEmit && npx vitest run`
- `.venv/bin/python -I -m unittest discover -s pipeline/tests`
- No inline scripts or style attributes in HTML: the hosted CSP forbids them (use `el.style` from code).

## Copy
- User-facing text: plain English, short sentences, every number with its sample size.
- Champion names as text only. No game logos, icons or art.
