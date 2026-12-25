import type { Backtest, Scout } from "../types";
import { fmtDate, h } from "../ui";

const p = (x: number) => `${(x * 100).toFixed(1)}%`;

function backtestTable(t: Backtest, h2: Backtest, pickLabel: string): HTMLElement {
  const row = (label: string, a: string, b: string) => h("tr", {}, h("td", {}, label), h("td", { class: "r" }, a), h("td", { class: "r" }, b));
  return h(
    "table",
    { class: "t data" },
    h("thead", {}, h("tr", {}, h("th", {}, "Check (games 2–5 of every series)"), h("th", { class: "r" }, "2025 (tuning)"), h("th", { class: "r" }, "2026 (held out)"))),
    h(
      "tbody",
      {},
      row(pickLabel, p(t.top3Aware), p(h2.top3Aware)),
      row("Same, ignoring what was burned", p(t.top3Naive), p(h2.top3Naive)),
      row("Opponent picked one of our 5 suggested bans", p(t.ban5Model), p(h2.ban5Model)),
      row("Same, player pools only (no league pick rate)", p(t.ban5Comfort), p(h2.ban5Comfort)),
      row("Same, 5 most-picked champions in the league", p(t.ban5Popular), p(h2.ban5Popular)),
      row("Sample: player picks / team games", `${t.playerPicks.toLocaleString()} / ${t.teamGames.toLocaleString()}`, `${h2.playerPicks.toLocaleString()} / ${h2.teamGames.toLocaleString()}`),
    ),
  );
}

export function renderMethod(root: HTMLElement, data: Scout): void {
  const m = data.meta;
  const bt = m.backtest;
  const left = m.coverage.conflicting;
  const leftOut = left
    ? ` ${left.toLocaleString()} of the ${m.coverage.fullDraft.toLocaleString()} games with a full draft ${left === 1 ? "is" : "are"} left out, because the draft and the player list disagree on who played what.`
    : "";
  const sides = Object.entries(m.firstPickBlue).map(([year, [k, n]]) => `${k.toLocaleString()} of ${n.toLocaleString()} games in ${year}`).join(" and ");
  root.append(
    h(
      "article",
      { class: "prose" },
      h("h2", {}, "How we computed this"),
      h(
        "p",
        {},
        `Every number on this board comes from ${m.games.toLocaleString()} pro games in ${m.series} series (${m.leagues.join(", ")}), ${fmtDate(m.from)} to ${fmtDate(m.to)}.${leftOut} Each insight shows its sample size. Small samples are shown, not hidden, so you can judge them.`,
      ),
      h("h3", {}, "Fearless rules, checked in the data"),
      h(
        "p",
        {},
        `In ${m.fearless.multiGameSeries} series with two or more games, ${m.fearless.seriesWithRepeatPick} had a champion picked twice. So every series here was played under Fearless rules: a champion picked by either team is locked out for the rest of the series. Bans reset each game and do not burn.`,
      ),
      h("h3", {}, "Champion pools and comfort picks"),
      h(
        "p",
        {},
        `A player's pool is every champion they played in the window, with games and wins. A comfort pick is a champion with ${m.comfortMin} or more games. In the series planner, pools use only the ${m.lookbackDays} days before the series started, so a replay never peeks at later games.`,
      ),
      h("h3", {}, "Draft habits"),
      h(
        "p",
        {},
        `First pick and picking second come from the draft record of each game, not from the side: blue side had first pick in ${sides}. First pick is what the team takes with pick 1. Picking second is what it takes with picks 2 and 3 when the other team has first pick. First bans are the team's first three bans. Game number buckets split picks into game 1, game 2 and games 3–5. 'Saves for later' lists champions picked at a higher rate in games 3–5 than in game 1 (at least 2 late picks).`,
      ),
      h("h3", {}, "Suggested bans"),
      h("div", { class: "formula" }, `score(champion) = sum over their players of  share × urgency × form\n                  + ${m.metaWeight} × league pick rate\n\nshare    = player's games on it ÷ player's games in the window\nurgency  = 1 + 2 ÷ (1 + comfort picks the player still has)\nform     = 0.75 + 0.5 × (wins + 1) ÷ (games + 2)\nleague   = share of pro games in this dataset in the last ${m.metaDays} days where it was picked\n\nA champion needs ${m.candidateMin}+ games from a player to count. Burned champions are removed.`),
      h(
        "p",
        {},
        "In plain words: ban what a player leans on most, more so when that player has few comfort picks left, and give weight to champions the whole league is picking right now.",
      ),
      h("h3", {}, "Does it work? A backtest"),
      h(
        "p",
        {},
        `We replayed every series in the data. Before each of games 2–5, we built the plan from what was known before the series started, then checked what the opponent actually picked. The weight on league pick rate (${m.metaWeight}) was chosen on 2025 series only; 2026 series were held out.`,
      ),
      backtestTable(bt.tuned, bt.holdout, m.pickCheck.label),
      h(
        "p",
        {},
        `Removing burned champions lifts the hit rate of a player's top ${m.pickCheck.top} most-played champions from ${p(bt.holdout.top3Naive)} to ${p(bt.holdout.top3Aware)} on held-out games. The ban list catches at least one real pick in ${p(bt.holdout.ban5Model)} of held-out games, a little better than banning the league's most-picked champions (${p(bt.holdout.ban5Popular)}). Treat the list as a starting point for the coach, not an answer.`,
      ),
      h("h3", {}, "Limits"),
      h(
        "ul",
        {},
        h("li", {}, "Roles are inferred, not given: lane quest items in 2026 games, and in 2025 games the jungler (most jungle camps), the support (fewest lane minions) and early level-up positions for top, mid and bot. Each player's role is their most common one, unless two players in one lineup would share it. Then the lineup takes the combination that best fits every player's games."),
        h("li", {}, "Scrims, solo queue and champions a player has never shown on stage are invisible here. A thin pool may be a hidden pool."),
        h("li", {}, "Patches change the meta. The window and patch range are shown on every scout page."),
        h("li", {}, "Some series are missing games or ended with GRID's valid flag off. Games without a full draft are left out."),
        h("li", {}, "Win rates on small samples swing hard. Squares always count games, never win rate."),
      ),
      h("h3", {}, "Data"),
      h(
        "p",
        {},
        "Match data is provided by GRID through the hackathon data repository. It is used under the hackathon data license for judging only and is not stored in this project's code repository. League of Legends is a trademark of Riot Games, Inc. This board is not endorsed by Riot Games, GRID, or Cloud9.",
      ),
    ),
  );
}
