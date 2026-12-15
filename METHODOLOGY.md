# Methodology

How Fearless Ledger turns raw match feeds into scouting numbers and ban suggestions. The same text, with live numbers, is on the board's **Method** screen.

## Data

- Source: the official GRID League of Legends feeds in the hackathon data repo: 745 series files, LCK, LEC, LTA North, LTA South, LTA Cross-Conference and LCS, January 2025 to October 2026.
- `pipeline/extract.py` streams each zstd-compressed feed line by line. It keeps the last full series state of each feed session (final box score and the 20 draft actions per game) and the players' positions at their early level-ups (used for roles, below).
- A game is kept if it finished with a winner and has at least 18 recorded draft actions. Result: **1,736 games in 743 series.** Three games without a draft were dropped. 42 games come from series that GRID ended with its `valid` flag off; they are kept when the game itself finished with a full draft.
- Team names follow GRID's team IDs, so a renamed team stays one team. The board shows each team's latest name.

## Fearless rules, checked

Fearless Draft: a champion picked by either team cannot be picked again in the same series. Bans reset every game.

We checked the data instead of assuming it. In **569 series with two or more games, 0 had a champion picked twice.** Every series in the data was played under Fearless rules, so the board treats every pick as burned for the rest of its series, and bans as not burned.

## Roles

GRID does not label roles, so the pipeline infers them per game:

1. **2026 games:** players carry a lane quest item (top, jungle, mid, support), which gives the role directly. The one player without one is the bot laner.
2. **2025 games:** the jungler is the player with the most jungle camp kills; the support is the remaining player with the fewest lane minion kills. Top, mid and bot come from where the player stood at their level-ups 2 to 6 (still in lane): top lane sits far up the map's left and top edges, bot lane far along the bottom and right, mid between them.
3. Each player's role is their most common inferred role. For 253 players with 10+ games, the most common role covers 93% of their games on average; the rest is mostly early roams and swaps.

## Windows

- **Scout:** "Last 180 days" (default) runs from 180 days before the team's latest game. "All games" uses everything. The page shows the date range and patch range.
- **Planner replays:** player pools use only the **180 days before the series started**, so a replay never sees games played after it.
- **League pick rate:** share of all pro games in the data, in the 60 days before the series (or before the team's latest game), where the champion was picked by either team.

## Definitions

| Term | Meaning |
|---|---|
| Pool | Every champion a player played in the window, with games and wins. Counted across all of the player's teams. |
| Comfort pick | A champion with **3 or more** games in the window. |
| Comfort picks left | Comfort picks not yet burned in this series. |
| First pick on blue | The team's first pick when they are on blue side (blue holds the first pick of the draft). |
| Opening picks on red | The team's first two picks on red side. |
| First bans | The team's first three bans (the first ban phase). |
| Game 1 / Game 2 / Games 3–5 | Picks grouped by game number in the series. |
| Opens with | Picked in a higher share of game 1s than of games 3–5, with 2+ game 1 picks. |
| Saves for later | Picked in a higher share of games 3–5 than of game 1s, with 2+ late picks. |
| Presence | Games where the team picked or banned the champion, divided by all its games. |
| Bans against | Bans by the other team in this team's games. |

Every chart and read shows its count and its denominator, for example `11 / 23 blue-side games`. Bars always encode games, never win rate.

## Ban suggestions

```
score(champion) = sum over the opponent's players of  share × urgency × form
                + 2 × league pick rate

share    = player's games on the champion ÷ player's games in the window
urgency  = 1 + 2 ÷ (1 + comfort picks the player still has)
form     = 0.75 + 0.5 × (wins + 1) ÷ (games + 2)
league   = share of pro games in the last 60 days where it was picked
```

- A champion needs **2+ games** from a player to enter that player's part of the score.
- Burned champions are removed before scoring. They can never be suggested.
- `urgency` grows as a player runs out of comfort picks: once a player is down to one comfort pick, banning it removes a large part of what they can play.
- `form` is a smoothed win rate, so 1 win in 1 game does not dominate.
- The weight **2** on league pick rate was picked from {0, 0.5, 1, 2} using 2025 series only.

The same function is written twice: `ban_scores` in `pipeline/build.py` (for the backtest) and `banScores` in `web/src/model.ts` (for the board). Both are tested against `pipeline/fixtures/model_cases.json`.

## Backtest

We replayed every series with 2+ games. Before each of games 2–5 we built the plan from pre-series pools and the champions burned so far, then compared it to what the team actually picked.

| Check | 2025 (tuning) | 2026 (held out) |
|---|---:|---:|
| Player's pick was in their top 3 remaining comfort picks | 40.1% | 38.9% |
| Same, ignoring what was burned | 28.4% | 29.1% |
| Team picked at least one of our 5 suggested bans | 69.9% | 66.4% |
| Same, comfort only (weight 0 on league pick rate) | 57.8% | 59.7% |
| Same, the league's 5 most-picked champions not yet burned | 69.5% | 64.6% |
| Sample: player picks / team games | 7,203 / 1,492 | 2,395 / 494 |

What it says:

- Tracking burned champions matters: the top-3 hit rate rises by about 10 points.
- Ban suggestions that mix player comfort with what the league is picking beat comfort alone by about 7 points and are slightly better than banning the league's most-picked champions on held-out games (66.4% vs 64.6%). That edge is small. The value of the planner is speed and evidence between games, not a magic ban list.

## Limits

- Stage games only. Scrims, solo queue and pocket picks never shown on stage are invisible. A thin pool may be a hidden pool.
- Roles are inferred (see above) and can be wrong for players who swap roles.
- Patches shift the meta inside a 180-day window. The patch range is shown on the scout page.
- Small samples: one team may have only 4 game 1s in a window. Counts are shown so the coach can judge.
- Some scheduled series have no feed in the data, and some series are missing a game.
- The planner does not model draft order inside a game (who picks into whom). It works at the level of series pools.
