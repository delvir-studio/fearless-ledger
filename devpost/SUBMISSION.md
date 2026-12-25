# Devpost submission draft

Copy each field into the Devpost form. The owner submits. The access code is NOT in this file: it lives in `devpost/JUDGE_ACCESS.local.md` on the build machine (gitignored) and goes only into a judges-only field.

---

## Project name

Fearless Ledger

## Tagline (short)

Draft the series, not just the game. Opponent scouting and a game-by-game Fearless board for best-of series.

## Category

Category 2 (LoL): Macro Scouting & Draft Management System

## Built with

TypeScript, Vite, Python, zstandard, Vitest, PyCharm, WebStorm, Junie CLI, Claude Code, Vercel, GRID esports data

## Try it out

- Demo: https://fearless-ledger.vercel.app (judge access code in the testing instructions)
- Code: https://github.com/delvir-studio/fearless-ledger

## Video

File: `video/out/fearless-ledger-demo-2026-12-25.mp4` (2:48, 1920x1080, English narration, built from `video/`; the MP4 is not in git). The film published on YouTube (Public, English captions) is the first version, from 2026-12-16: https://youtu.be/IjcXb0IgISY . The 2026-12-25 file corrects its numbers and labels and is not uploaded yet; a new upload gets a new link. Paste into the Devpost "Video demo link" field. Captions: upload `video/captions.srt` (English) in YouTube Studio > Subtitles.

### YouTube title

Fearless Ledger: draft the series, not just the game (Fearless draft prep demo)

### YouTube description

Draft the series, not just the game. Under Fearless Draft, every champion picked in a series is gone for the rest of it. Fearless Ledger is draft prep for the coach or analyst getting ready for a best-of-3 or best-of-5: it answers "what do they have left?"

In this demo:
0:00 The problem: every pick burns
0:14 Who it is for
0:24 Opponent scout: key reads, champion pools, comfort picks, opens with / saves for later. Every number shows its sample.
0:54 Fearless series planner: a real pro series replayed game by game. Burned champions, comfort picks left, five ranked bans, then reveal what was really picked.
1:33 Method: 569 multi-game series, 0 repeat picks. On held-out 2026 series, removing burned champions lifts the hit rate of a player's top 3 most-played champions from 29.2% to 39.0%; suggested bans catch a real pick in 66.6% of games vs 64.6% for the league's most-picked champions (a small edge, stated plainly).
2:10 How it was built: Python pipeline, TypeScript board. JetBrains Junie wrote the pipeline tests; PyCharm and WebStorm inspections were run: type warnings went from 8 to 1 and dead CSS was removed.

Built for the Cloud9 x JetBrains "Sky's The Limit" hackathon, Category 2 (macro scouting and draft management). Match data provided by GRID for hackathon judging only. League of Legends is a trademark of Riot Games, Inc. This project is not endorsed by Riot Games, GRID or Cloud9.

Code: (paste the public GitHub link once the repo is public)
Narration: synthetic voice. No music. Sound effects: Pixabay Content License.

---

## About the project

### Inspiration

Fearless Draft changed series prep. A champion picked by either team is gone for the rest of the series, so the pool you face in game 4 is not the pool you scouted. Coaches track this by hand between games, in a few minutes, with spreadsheets. We wanted one board that does that bookkeeping and shows the evidence behind every call.

### What it does

**Opponent scout.** Pick a team. For each player: champion pool with games and win rate, and a count of comfort picks (3+ games). For the team: what they take with first pick, what they take when picking second, first bans by side, picks by game number (game 1, game 2, games 3–5), what they open with and what they save for late games, priority champions, and what other teams ban against them. A "Key reads" strip says the strongest patterns in words, for example "On blue side they spend an early ban on Seraphine in 48% of games (11 of 23)." Every number shows its sample.

**Fearless series planner.** A board for games 1–5. Picks by either team are marked burned. The board updates each opponent player's comfort picks left and ranks bans for the next game, each with the games behind it. Load a real Cloud9 Kia series and step through it: before each game you see the plan built only from what was known before the series. Then reveal the real game and see which of the opponent's picks the plan caught, and whether Cloud9 banned the same champions. Or plan a series by hand.

**Method.** How each number is computed, a check that every series in the data was played under Fearless rules, the ban formula, a backtest on held-out 2026 series, and the limits.

### How we built it

- A Python pipeline streams 745 GRID series feeds (zstd JSON lines) and keeps the final state of each game: sides, result, the 20 draft actions, players and champions. Roles are inferred from lane quest items (2026) or from jungle camps, lane minions and early level-up positions (2025).
- A second step builds team scouting windows, player pools, Cloud9 Kia series replays, a Fearless check and a backtest.
- The board is plain TypeScript with Vite, no framework. Charts are hand-built bars with tooltips and keyboard focus.
- The ban formula is written in Python and TypeScript, and both are tested against one shared fixture.
- The hosted demo is a prebuilt static site plus one server function that serves the data only with the judge access code. Strict security headers; no cookies; no data in the public files.

### JetBrains tools used, and what each did

- **PyCharm 2026.3.1:** headless inspections on the pipeline found possible `None` values passed into the feed parser and an unchecked import in the tests; we fixed them and re-ran (reports in `docs/jetbrains/`). The PyCharm formatter formatted the pipeline.
- **WebStorm 2026.3.1:** headless inspections on the board's TypeScript, CSS and HTML found dead CSS rules, which we removed.
- **Junie CLI:** installed with project guidelines (`.junie/guidelines.md`) that encode the data rules and checks. We ran it on the pipeline: it wrote 9 unit tests (`pipeline/tests/test_aggregate.py`) for series grouping, team windows, the backtest and the Fearless check, using small synthetic games and no GRID data. We reviewed them and all pass.
- `.idea/` and `.junie/` are committed as evidence.

### Methodology write-up

We scout from stage games only. A comfort pick is a champion a player has played 3+ times in the window. Under Fearless, every pick burns for the series, so the planner removes burned champions from each opponent player's pool and ranks bans by how much of a player's play a champion covers, raised when that player has few comfort picks left, plus a weight for what the whole league is picking in the last 60 days. We tested this on every multi-game series in the data, using only pre-series information. On held-out 2026 series, a player's actual pick was in their top 3 most-played champions still available 39.0% of the time (29.2% if you ignore what was burned), and at least one of our 5 suggested bans matched a real pick in 66.6% of games (64.6% for banning the league's most-picked champions). Full details: `METHODOLOGY.md`.

### Challenges we ran into

- GRID does not label roles. We found lane quest items in 2026 inventories and built a position-based fallback for 2025.
- Our first ban formula lost to a simple popularity list. We added a league pick-rate term, tuned it on 2025 only and kept 2026 as a holdout.
- The data license forbids redistribution, so the public repo holds no data, the build runs from the official data repo with one command, and the hosted demo serves statistics only behind a judge code.

### Accomplishments we're proud of

- Every insight carries its sample size.
- Replays never peek: pools use only the 180 days before the series.
- We checked the Fearless rule in the data (569 multi-game series, 0 repeat picks) instead of assuming it.

### What we learned

In pro play, the meta explains a lot of picks. What each player has played adds signal on top, and Fearless bookkeeping adds a lot more as a series goes long.

### What's next

- Draft order inside a game: who picks into whom, and side-specific ban plans.
- Our own pool (self-scouting) side by side with the opponent's.
- Export a one-page ban sheet for the break between games.

---

## Bonus prize: Best AI-Powered Workflow Story

Link: `AI_SHOWCASE.md` in the public repo (https://github.com/delvir-studio/fearless-ledger/blob/main/AI_SHOWCASE.md)

## Testing instructions (judges-only field)

1. Open https://fearless-ledger.vercel.app
2. Enter the access code: (paste from `devpost/JUDGE_ACCESS.local.md`)
3. Start on "Opponent scout" (LYON is preselected). Then open "Series planner": the latest Cloud9 Kia vs LYON series is loaded at "Before game 5". Use "‹ Prev" to go back to game 2 and "Reveal game 2" to check the plan.
4. To run locally instead: see README "Run it locally" (needs the hackathon data repo).
