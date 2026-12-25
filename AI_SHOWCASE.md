# AI-powered workflow: how Fearless Ledger was built

This is the bonus write-up for the "Best AI-Powered Workflow Story" prize. It says plainly which tools did what, and what people decided. Nothing here is claimed that did not happen.

## The team and the tools

| Who / what | Role |
|---|---|
| The Delvir LLC team (people) | Picked the category and the idea, set the scope, set the data and privacy rules, reviews and submits. |
| Claude Code (Anthropic's Claude, as a coding agent in the terminal) | Wrote the pipeline, the board, the tests, the deploy bundle and these docs; ran the checks; took and reviewed screenshots. |
| PyCharm 2026.3.1 | Headless code inspections and the formatter on the Python pipeline. |
| WebStorm 2026.3.1 | Headless code inspections on the TypeScript, CSS and HTML of the board. |
| Junie CLI 26.12.1 | Ran once on this repo with the hackathon AI Ultimate licence (data sharing off, `--share-anonymous-statistics=false`), guided by `.junie/guidelines.md`. Task: unit tests for the pipeline's aggregation and backtest code using small synthetic games (no GRID data). Junie wrote `pipeline/tests/test_aggregate.py`, 9 tests; we reviewed it and all 9 pass, together with the 4 existing model tests (13 in all), under unittest and pytest. It changed no other file. Later, Claude Code updated two expected keys and the draft fixture in Junie's file when the first-pick fields were renamed, and the suite has since grown to 40 Python and 52 TypeScript tests. |

## What people decided

1. **Category and idea.** Of three options, the team chose Category 2 with a Fearless Draft scouting board, because Fearless rules make game 3–5 prep a real, time-boxed problem for a coach.
2. **Scope: small and finished.** Three screens, all working on real data, rather than more features half-done.
3. **Data rules.** The data license forbids redistribution. The team set the rules before any code: keep the data repo outside the project, never commit data or extracts, run our Python in isolated mode, never run scripts from the data repo, and gate the hosted demo behind a judge access code with the data served only by a server function.
4. **Evidence on every number.** Every chart shows its sample. The ban list had to be tested against what teams actually picked, with a held-out season.

## What the agent did, step by step

1. **Read the rules first.** The agent read the official rules, the submission specifics and the data license in a browser, and wrote the data rules above into its plan.
2. **Learned the feed format cheaply.** It read the data repo's README and AGENTS.md for the schema only, then printed a few fields from one series to find where draft actions, players and items live.
3. **Found a role signal the feed does not label.** GRID does not tag roles. The agent noticed 2026 inventories carry lane quest items and used them. For 2025 it combined jungle camp kills, lane minion kills and player positions at early level-ups. It then measured the result: 94% role consistency for players with 10+ games.
4. **Checked Fearless instead of assuming it.** 569 multi-game series, 0 repeat picks.
5. **Tested the ban idea and changed it when it lost.** The first ban formula used player pools only. The backtest showed it lost to a simple "ban the league's most-picked champions" list (58% vs 70%). The agent added a league pick-rate term, chose its weight on 2025 series only, and reported 2026 as a holdout: 66.6% vs 64.6% for the popularity list. The docs say plainly that the edge is small.
6. **Caught a non-determinism bug.** Two builds gave slightly different backtest numbers. The cause was ties in a ranking that depended on Python's per-run string hashing. The agent fixed the tie-break and proved stable output across different hash seeds.
7. **Kept two languages in step.** The ban formula runs in Python (backtest) and TypeScript (board). One shared fixture file tests both.
8. **Design review by screenshot.** The agent rendered every screen at 1440 px and 390 px, looked at each image, and fixed what it saw: misleading full-width bars on small counts (rescaled to the sample), a broken phone layout in the planner, a double-submit in hand entry, and missing "key reads" that state the strongest patterns in words.

## Where JetBrains tools came in

- **PyCharm headless inspections** (`inspect.sh`) over `pipeline/`: 5 inspection types fired on the first run, including possible `None` values passed where a string was required in the feed parser and an unchecked import spec in the tests. The agent fixed those; the second run is down to naming-style notes (shadowed loop names). Reports: `docs/jetbrains/pycharm-inspect-before/` and `pycharm-inspect-after/`.
- **PyCharm formatter** (`format.sh`) over `pipeline/`: 3 files formatted to the IDE's Python style.
- **WebStorm headless inspections** over `web/`: flagged CSS selectors never used. Most were false positives (classes are set from TypeScript), but two rules were dead and were removed. Report: `docs/jetbrains/webstorm-inspect/`.
- **Project files:** `.idea/` (module, inspection profile, folders excluded from indexing, including the data folder) and `.junie/guidelines.md` are committed.

## Opt-outs and data handling with AI tools

- The data license asks that any AI tool with a training or retention opt-out has it turned on. The team checks this setting on each account used.
- The agent never sent bulk match data to a model. It read schema samples and aggregate numbers it printed itself; the data stayed on the build machine.

## What we would do next with AI tools

- Run Junie in review mode on each change before merge, and let it write the TypeScript tests (so far it has written only the Python aggregation tests).
- Use JetBrains AI in WebStorm for UI copy checks against the plain-language rules in `.junie/guidelines.md`.
