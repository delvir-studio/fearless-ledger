# Fearless Ledger

Draft prep for League of Legends best-of series played under Fearless rules.

An entry by Delvir LLC to the Cloud9 x JetBrains "Sky's The Limit" hackathon, **Category 2: Macro Scouting & Draft Management**.

Demo video: https://youtu.be/CChbWzG8WwA

## The problem

Under Fearless Draft, a champion picked by either team is locked out for the rest of the series. By game 3, 4 or 5, both teams are drafting from shrinking pools. Coaches track this by hand in spreadsheets: who has played what, what is already gone, and what the opponent still has left. It is slow, and it is easy to get wrong between games.

## Who it is for

A coach or analyst preparing a best-of-3 or best-of-5, and using the break between games to set bans.

## What it does

1. **Opponent scout.** Pick a team. See each player's champion pool (games and win rate per champion, with comfort picks counted), what they take with first pick and when picking second, first bans by side, what they open with in game 1, what they save for games 3–5, their priority champions, and what other teams ban against them. A "Key reads" strip states the strongest patterns in plain words. Every number shows its sample size.
2. **Fearless series planner.** A board for games 1–5. As champions are picked by either team, they are marked burned. The board updates each opponent player's remaining comfort picks and ranks bans for the next game, each with the games behind it. Load a real Cloud9 Kia series and step through it game by game, or reveal what the opponent really picked and see whether the plan would have caught it. Or plan by hand: type each game's picks.
3. **Method.** How every number is computed, the Fearless check on the data, the ban formula, a backtest on held-out 2026 series, and the limits.

Champions appear as text names only. The board uses no game logos, icons or art.

## Run it locally

You need Node 20+, Python 3.10+ and git.

```sh
npm install
sh scripts/get-data.sh   # clones only the League of Legends part of the hackathon data repo, next to this folder
npm run data             # builds data/derived/scout.json from it (about 10 seconds)
npm run dev              # open http://localhost:5178
```

If you already have the data repo, point to it instead of running `get-data.sh`:

```sh
STL_DATA_DIR=/path/to/stl-hackathon-2026-grid-starter npm run data
```

Tests: `npm test` (TypeScript) and `.venv/bin/python -I -m unittest discover -s pipeline/tests` (Python). Both check the ban ranking against the same fixture, so the pipeline and the board agree.

## Hosted demo for judges

The hosted board is at **https://fearless-ledger.vercel.app**. It shows statistics built from licensed match data, so it asks for an access code. The code is in the submission's testing instructions for judges. The data never sits in the public site files: the page fetches it from a server function that checks the code first.

## Data and license

- Match data comes from the official GRID data in the hackathon repo [cloud9esports/stl-hackathon-2026-grid-starter](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter). It is licensed for the hackathon only.
- **No data is in this repository.** Not the feeds, not the metadata, not any extract. `.gitignore` blocks `*.zst`, `*.jsonl`, `data/` and the deploy bundle. You rebuild everything from the data repo with the commands above.
- The pipeline streams the compressed feeds and never runs code from the data repo.
- The code in this repository is MIT licensed (see `LICENSE`). That license does not cover the data.
- League of Legends is a trademark of Riot Games, Inc. This project is not endorsed by Riot Games, GRID or Cloud9.

## How it is built

```
pipeline/extract.py   stream each GRID series feed -> games, sides, results, 20 draft actions, players, roles
pipeline/build.py     games -> team scouting windows, player pools, Cloud9 Kia replays, Fearless check, backtest
web/                  the board (TypeScript, no framework), three screens, one data request
scripts/              data fetch, data build, deploy bundle, screenshots
```

Deploys are built on this machine and uploaded as a prebuilt bundle. The hosted site sends a strict Content-Security-Policy (no inline scripts or styles), HSTS, `X-Frame-Options: DENY`, `nosniff`, `no-referrer` and a locked-down Permissions-Policy. It sets no cookies, has no accounts, no forms beyond the access code and no analytics. The access code is kept in the browser tab's session storage only. The host keeps its standard request logs.

See `METHODOLOGY.md` for the statistics, `AI_SHOWCASE.md` for how the board was built with AI and JetBrains tools, and `devpost/SUBMISSION.md` for the submission text.

JetBrains tools: PyCharm and WebStorm inspections, and Junie, which wrote the pipeline aggregation tests (`pipeline/tests/test_aggregate.py`, 9 tests). Details in `AI_SHOWCASE.md`.
