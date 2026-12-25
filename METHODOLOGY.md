# Methodology

How Fearless Ledger turns raw match feeds into scouting numbers and ban suggestions. The same text, with live numbers, is on the board's **Method** screen.

## Data

- Source: the official GRID League of Legends feeds in the hackathon data repo: 745 series files, LCK, LEC, LTA North, LTA South, LTA Cross-Conference and LCS, January 2025 to October 2026.
- `pipeline/extract.py` streams each zstd-compressed feed line by line. It keeps the last full series state of each feed session (final box score and the 20 draft actions per game) and the players' positions at their early level-ups (used for roles, below).
- A game is kept if it finished with a winner and has at least 18 recorded draft actions. Result: **1,736 games in 743 series.** 3 games without a draft were dropped. 39 of the kept games come from series that GRID ended with its `valid` flag off; they are kept when the game itself finished with a full draft.
- **1 of those games is left out of every statistic**, because its two records conflict: the draft gives five champions to one team and the player list gives them to the other. The pipeline checks every game for this. The board therefore counts **1,735 games**. The left-out game's picks still count as burned for the rest of its series.
- 16 times the feed lists a sixth player with no champion. In each case the team's five drafted champions all belong to the other five players, so the sixth did not play and is removed from that game.
- Team names follow GRID's team IDs, so a renamed team stays one team. The board shows each team's latest name.

## Fearless rules, checked

Fearless Draft: a champion picked by either team cannot be picked again in the same series. Bans reset every game.

We checked the data instead of assuming it. In **569 series with two or more games, 0 had a champion picked twice.** Every series in the data was played under Fearless rules, so the board treats every pick as burned for the rest of its series, and bans as not burned.

## Roles

GRID does not label roles, so the pipeline infers them per game:

1. **2026 games:** players carry a lane quest item (top, jungle, mid, support), which gives the role directly. The one player without one is the bot laner.
2. **2025 games:** the jungler is the player with the most jungle camp kills; the support is the remaining player with the fewest lane minion kills. Top, mid and bot come from where the player stood at their level-ups 2 to 6 (still in lane): top lane sits far up the map's left and top edges, bot lane far along the bottom and right, mid between them.
3. Each player's role is their most common inferred role. For 251 players with 10+ games, the most common role covers 94% of their games on average; the rest is mostly early roams and swaps.
4. Two players in one lineup never share a role. If both have the same most common role, the lineup takes the combination that best fits every player's games (for example, a jungler who moved to support when a new jungler joined).

## Windows

- **Scout:** "Last 180 days" (default) runs from 180 days before the team's latest game. "All games" uses everything. The page shows the date range and patch range.
- **Planner replays:** player pools use only the **180 days before the series started**, so a replay never sees games played after it.
- **League pick rate:** share of the pro games in this dataset, in the 60 days before the series (or before the team's latest game), where the champion was picked by either team.

## Definitions

| Term | Meaning |
|---|---|
| Pool | Every champion a player played in the window, with games and wins. Counted across all of the player's teams. |
| Comfort pick | A champion with **3 or more** games in the window. |
| Comfort picks left | Comfort picks not yet burned in this series. |
| First pick | The champion the team takes with pick 1, over the games where it made the first pick of the draft. |
| Picking second | The team's first two picks (picks 2 and 3 of the draft), over the games where the other team made the first pick. |
| First bans | The team's first three bans (the first ban phase), split by side. |
| Game 1 / Game 2 / Games 3–5 | Picks grouped by game number in the series. |
| Opens with | Picked in a higher share of game 1s than of games 3–5, with 2+ game 1 picks. |
| Saves for later | Picked in a higher share of games 3–5 than of game 1s, with 2+ late picks. |
| Presence | Games where the team picked or banned the champion, divided by all its games. |
| Bans against | Bans by the other team in this team's games. |

Who has first pick is read from each game's draft record, never from the side. Blue side made the first pick in 1,283 of 1,283 games in 2025, but only in 209 of 452 games in 2026.

Every chart and read shows its count and its denominator, for example `11 / 23 blue-side games`. Bars always encode games, never win rate.

## Ban suggestions

```
score(champion) = sum over the opponent's players of  share × urgency × form
                + 2 × league pick rate

share    = player's games on the champion ÷ player's games in the window
urgency  = 1 + 2 ÷ (1 + comfort picks the player still has)
form     = 0.75 + 0.5 × (wins + 1) ÷ (games + 2)
league   = share of pro games in this dataset in the last 60 days where it was picked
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
| Player's pick was in their top 3 most-played champions still available | 40.2% | 39.0% |
| Same, ignoring what was burned | 28.5% | 29.2% |
| Team picked at least one of our 5 suggested bans | 69.9% | 66.6% |
| Same, player pools only (weight 0 on league pick rate) | 57.9% | 59.7% |
| Same, the league's 5 most-picked champions not yet burned | 69.5% | 64.6% |
| Sample: player picks / team games | 7,180 / 1,490 | 2,391 / 494 |

The first check counts every champion the player has played in the window, even once. It is not limited to comfort picks (3+ games).

What it says:

- Tracking burned champions matters: on held-out games, the hit rate of a player's top 3 most-played champions rises by about 10 points.
- On held-out games, ban suggestions that mix player pools with what the league is picking beat player pools alone by about 7 points and are slightly better than banning the league's most-picked champions (66.6% vs 64.6%). That edge is small. The value of the planner is speed and evidence between games, not a magic ban list.

## Limits

- Stage games only. Scrims, solo queue and pocket picks never shown on stage are invisible. A thin pool may be a hidden pool.
- Roles are inferred (see above) and can be wrong for players who swap roles.
- Patches shift the meta inside a 180-day window. The patch range is shown on the scout page.
- Small samples: one team may have only 4 game 1s in a window. Counts are shown so the coach can judge.
- Some scheduled series have no feed in the data, and some series are missing a game.
- The planner does not model draft order inside a game (who picks into whom). It works at the level of series pools.
