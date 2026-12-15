import { comfortCount, COMFORT_MIN, pct } from "../model";
import type { Scout, Team, TeamWindow, Top } from "../types";
import { bars, fmtDate, h, ROLE_LABEL, valueLabel, type BarItem } from "../ui";

function topBars(t: Top, what: string, opts: { withWins?: boolean; limit?: number } = {}): HTMLElement {
  const items: BarItem[] = t.top.map(([c, k, w]) => ({
    name: c,
    value: k,
    label: valueLabel(String(k), `/ ${t.n}`),
    tip: [
      `${k} of ${t.n} ${what} (${pct(k, t.n)})`,
      ...(opts.withWins && w !== undefined ? [`Won ${w} of ${k} (${pct(w, k)})`] : []),
    ],
  }));
  // Bars run against all games in the sample, so a full bar would mean "every game".
  return bars(items, { max: Math.max(t.n, 1), limit: opts.limit ?? 5, empty: "No games on this side in the window." });
}

function card(title: string, sub: string, body: Node, cls = ""): HTMLElement {
  return h("section", { class: `card ${cls}` }, h("h3", {}, title), h("p", { class: "sub" }, sub), body);
}

function playerCard(p: TeamWindow["roster"][number]): HTMLElement {
  const comfort = comfortCount(p.pool);
  const items: BarItem[] = p.pool.map(([c, g, w]) => ({
    name: c,
    value: g,
    label: valueLabel(String(g), pct(w, g)),
    tip: [`${g} games on ${c}`, `Won ${w} (${pct(w, g)})`, `${pct(g, p.games ?? 0)} of ${p.name}'s ${p.games} games`],
  }));
  return h(
    "section",
    { class: "card" },
    h("div", { class: "player-head" }, h("h3", {}, p.name), h("span", { class: "role" }, ROLE_LABEL[p.role ?? ""] ?? "Role unknown")),
    h("div", { class: `depth${comfort <= 2 ? " low" : ""}` }, h("b", { class: "num" }, String(comfort)), "comfort picks"),
    h("p", { class: "sub" }, `${p.pool.length} champions · ${p.games ?? 0} games`),
    bars(items, { limit: 7, empty: "No games for this player in the window." }),
  );
}

function seriesTable(w: TeamWindow): HTMLElement {
  const n1 = w.byGame["1"].n;
  const nl = w.byGame["3+"].n;
  const row = (r: [string, number, number, number]) =>
    h("tr", {}, h("td", {}, r[0]), h("td", { class: "r" }, `${r[1]} / ${n1}`), h("td", { class: "r" }, `${r[2]} / ${nl}`));
  const table = (rows: [string, number, number, number][], empty: string) =>
    rows.length
      ? h(
          "table",
          {},
          h("thead", {}, h("tr", {}, h("th", {}, "Champion"), h("th", { class: "r" }, "Game 1"), h("th", { class: "r" }, "Games 3–5"))),
          h("tbody", {}, ...rows.slice(0, 6).map(row)),
        )
      : h("p", { class: "empty" }, empty);
  return h(
    "div",
    { class: "grid g2" },
    card("Opens with", `Picked more often in game 1 than in games 3–5. Counts are games picked / games played.`, table(w.openers, "No clear game 1 openers yet.")),
    card("Saves for later", `Picked more often in games 3–5 than in game 1. Under Fearless these are the picks they hold back.`, table(w.saved, nl ? "No champion is held back for late games." : "No series reached game 3 in this window.")),
  );
}

export function renderScout(root: HTMLElement, data: Scout, team: Team, windowKey: "recent" | "all"): void {
  const w = team.windows[windowKey] ?? team.windows.recent;
  const longSeries = w.longSeries;
  root.append(
    h(
      "div",
      { class: "hero" },
      h("div", {}, h("div", { class: "league" }, team.league), h("h1", {}, team.name)),
      h("p", { class: "n" }, `${w.label}: ${fmtDate(w.from)} – ${fmtDate(w.to)} · patches ${w.patches[0] ?? "?"}–${w.patches[w.patches.length - 1] ?? "?"}`),
    ),
    h(
      "div",
      { class: "tiles" },
      tile("Record", `${w.wins}–${w.games - w.wins}`, `${w.games} games · ${w.series} series`),
      tile("Blue side", `${w.blue[1]}–${w.blue[0] - w.blue[1]}`, `${pct(w.blue[1], w.blue[0])} win rate · ${w.blue[0]} games`),
      tile("Red side", `${w.red[1]}–${w.red[0] - w.red[1]}`, `${pct(w.red[1], w.red[0])} win rate · ${w.red[0]} games`),
      tile("Long series", String(longSeries), `series that reached game 3+ (Fearless pressure)`),
    ),
    keyReads(w),
    h("div", { class: "section-head" }, h("h2", {}, "Champion pools"), h("p", {}, `Current roster from their latest game. A comfort pick is a champion played ${COMFORT_MIN}+ times. Bars are games; the percentage is win rate.`)),
    h("div", { class: "grid g5" }, ...w.roster.map(playerCard)),
    h("div", { class: "section-head" }, h("h2", {}, "Draft habits by side"), h("p", {}, "What they lock first and what they ban first. Each row is games / games on that side.")),
    h(
      "div",
      { class: "grid g4" },
      card("First pick on blue", `Their pick 1 when they have first pick · ${w.firstPickBlue.n} blue games`, topBars(w.firstPickBlue, "blue games", { withWins: true })),
      card("Opening picks on red", `Their picks 1–2 on red side · ${w.redOpeners.n} red games`, topBars(w.redOpeners, "red games", { withWins: true })),
      card("First bans on blue", `Their bans 1–3 on blue side · ${w.phase1Bans.blue.n} games`, topBars(w.phase1Bans.blue, "blue games")),
      card("First bans on red", `Their bans 1–3 on red side · ${w.phase1Bans.red.n} games`, topBars(w.phase1Bans.red, "red games")),
    ),
    h("div", { class: "section-head" }, h("h2", {}, "Across a series"), h("p", {}, "How their picks move from game 1 to the deciding games, when the pool has shrunk.")),
    h(
      "div",
      { class: "grid g3" },
      card("Game 1 picks", `${w.byGame["1"].n} games`, topBars(w.byGame["1"], "game 1s")),
      card("Game 2 picks", `${w.byGame["2"].n} games`, topBars(w.byGame["2"], "game 2s")),
      card("Games 3–5 picks", `${w.byGame["3+"].n} games`, topBars(w.byGame["3+"], "games 3–5", { limit: 5 })),
    ),
    seriesTable(w),
    h("div", { class: "section-head" }, h("h2", {}, "Priority"), h("p", {}, "Presence is games where they picked or banned the champion, out of all their games.")),
    h(
      "div",
      { class: "grid g2" },
      card("Their priority champions", `${w.games} games`, presenceBars(w)),
      card("What teams ban against them", `Opponent bans across ${w.bansAgainst.n} games`, topBars(w.bansAgainst, "games", { limit: 8 })),
    ),
  );
  void data;
}

function read(parts: (string | [string])[], n: string): HTMLElement {
  const li = h("li");
  for (const part of parts) li.append(typeof part === "string" ? document.createTextNode(part) : h("b", {}, part[0]));
  li.append(h("span", { class: "n" }, n));
  return li;
}

/** Plain-language reads, each with the sample behind it. */
function keyReads(w: TeamWindow): HTMLElement {
  const out: HTMLElement[] = [];
  const fb = w.phase1Bans.blue.top[0];
  if (fb && fb[1] >= 3) out.push(read(["On blue side they spend an early ban on ", [fb[0]], ` in ${pct(fb[1], w.phase1Bans.blue.n)} of games.`], `${fb[1]} of ${w.phase1Bans.blue.n} blue-side games, bans 1–3`));
  const fr = w.phase1Bans.red.top[0];
  if (fr && fr[1] >= 3 && fr[0] !== fb?.[0]) out.push(read(["On red side the early ban is ", [fr[0]], ` (${pct(fr[1], w.phase1Bans.red.n)}).`], `${fr[1]} of ${w.phase1Bans.red.n} red-side games, bans 1–3`));
  const op = w.openers[0];
  if (op) out.push(read([[op[0]], " is a game 1 pick: ", `${op[1]} of ${w.byGame["1"].n} game 1s, ${op[2]} of ${w.byGame["3+"].n} deciding games.`], "Picks by game number in the series"));
  const sv = w.saved[0];
  if (sv) out.push(read([[sv[0]], " comes out late: ", `${sv[2]} of ${w.byGame["3+"].n} games 3–5, ${sv[1]} of ${w.byGame["1"].n} game 1s.`], "Picks by game number in the series"));
  const thin = [...w.roster].filter((p) => (p.games ?? 0) >= 5).sort((a, b) => comfortCount(a.pool) - comfortCount(b.pool))[0];
  if (thin && comfortCount(thin.pool) <= 4) {
    const c = comfortCount(thin.pool);
    const best = thin.pool.filter(([, g]) => g >= COMFORT_MIN).map(([name]) => name);
    out.push(
      read(
        [[thin.name], ` has the thinnest pool: ${c} comfort pick${c === 1 ? "" : "s"}`, best.length ? ` (${best.join(", ")}).` : "."],
        `${thin.games} games, ${thin.pool.length} champions in the window`,
      ),
    );
  }
  const ba = w.bansAgainst.top[0];
  if (ba) out.push(read(["Opponents ban ", [ba[0]], ` against them in ${pct(ba[1], w.bansAgainst.n)} of games.`], `${ba[1]} of ${w.bansAgainst.n} games`));
  const wrap = h("div");
  wrap.append(h("div", { class: "section-head" }, h("h2", {}, "Key reads"), h("p", {}, "The patterns that repeat most, with the sample behind each.")));
  wrap.append(out.length ? h("ul", { class: "reads" }, ...out) : h("p", { class: "empty" }, "Not enough games in this window for a clear read."));
  return wrap;
}

function presenceBars(w: TeamWindow): HTMLElement {
  const items: BarItem[] = w.presence.map((r) => ({
    name: r.champ,
    value: r.presence,
    label: valueLabel(`${Math.round(r.presence * 100)}%`, ""),
    tip: [
      `${Math.round(r.presence * 100)}% presence`,
      `Picked ${r.picked}, banned ${r.banned} of ${w.games} games`,
      r.avgRound ? `Average pick slot ${r.avgRound.toFixed(1)} of 5` : "Never picked, only banned",
    ],
  }));
  return bars(items, { max: 1, limit: 8 });
}

function tile(label: string, value: string, note: string): HTMLElement {
  return h("div", { class: "tile" }, h("div", { class: "label" }, label), h("div", { class: "value num" }, value), h("div", { class: "note" }, note));
}
