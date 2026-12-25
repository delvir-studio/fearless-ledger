import { comfortCount, COMFORT_MIN, pct } from "../model";
import type { RosterPlayer, Team, TeamWindow, Top } from "../types";
import { chip, clear, fmtDate, h, ROLE_LABEL, rows, tip, units, withMore, type RowItem, type UnitSize } from "../ui";

const ofN = (k: number, n: number, bright = true): HTMLElement => h("span", { class: "vl" }, h("b", { class: bright ? undefined : "zero" }, String(k)), ` / ${n}`);

function sectionHead(title: string, intro: string): HTMLElement {
  return h("div", { class: "section-head" }, h("h2", {}, title), h("p", {}, intro));
}

function block(title: string, sub: string, body: Node): HTMLElement {
  return h("div", { class: "block" }, h("h3", {}, title), h("p", { class: "sub" }, sub), body);
}

function topRows(t: Top, what: string, opts: { withWins?: boolean; limit?: number; size?: UnitSize; empty?: string } = {}): HTMLElement {
  const items: RowItem[] = t.top.map(([c, k, w]) => ({
    name: c,
    count: k,
    aria: `${k} of ${t.n} games`,
    label: ofN(k, t.n),
    tip: [`${k} of ${t.n} ${what} (${pct(k, t.n)})`, ...(opts.withWins && w !== undefined ? [`Won ${w} of ${k} (${pct(w, k)})`] : [])],
  }));
  return rows(items, { limit: opts.limit ?? 5, size: opts.size ?? "m", empty: opts.empty ?? "No games on this side in the window." });
}

// ------------------------------------------------------------------ overview

function tile(label: string, value: string, line: string, note: string, strip: HTMLElement): HTMLElement {
  return h(
    "div",
    { class: "tile" },
    h("div", { class: "label" }, label),
    h("div", { class: "value" }, value),
    h("div", { class: "line" }, line),
    h("div", { class: "note" }, note),
    strip,
  );
}

function legend(): HTMLElement {
  return h("div", { class: "legend" }, h("span", {}, h("i", { class: "on" }), "Win"), h("span", {}, h("i", { class: "off" }), "Loss"));
}

function overview(controls: HTMLElement, team: Team, w: TeamWindow): HTMLElement {
  const nameLen = team.name.length;
  const size = nameLen <= 5 ? "" : nameLen <= 9 ? " long" : nameLen <= 14 ? " longer" : " longest";
  const [bg, bw] = w.blue;
  const [rg, rw] = w.red;
  return h(
    "section",
    { class: "overview", "aria-label": "Team overview" },
    controls,
    h(
      "div",
      { class: "hero" },
      h(
        "div",
        { class: "hero-id" },
        h(
          "div",
          { class: "hero-text" },
          h("div", { class: "hero-name" }, h("h1", { class: size.trim() || undefined }, team.name), h("div", { class: "hero-chip" }, chip(team.league))),
          h(
            "p",
            { class: "muted" },
            `${w.label}: ${fmtDate(w.from)} – ${fmtDate(w.to)}`,
            h("br"),
            `patches ${w.patches[0] ?? "?"}–${w.patches[w.patches.length - 1] ?? "?"}`,
          ),
        ),
        legend(),
      ),
      h(
        "div",
        { class: "tiles" },
        tile("Record", `${w.wins}–${w.games - w.wins}`, `${w.games} games`, `${w.series} series`, units(w.wins, w.games - w.wins, "m", `${w.wins} wins, ${w.games - w.wins} losses`)),
        tile("Blue side", `${bw}–${bg - bw}`, `${pct(bw, bg)} win rate`, `${bg} games`, units(bw, bg - bw, "m", `${bw} wins, ${bg - bw} losses`)),
        tile("Red side", `${rw}–${rg - rw}`, `${pct(rw, rg)} win rate`, `${rg} games`, units(rw, rg - rw, "m", `${rw} wins, ${rg - rw} losses`)),
        tile(
          "Long series",
          String(w.longSeries),
          "series that reached game 3+",
          "Fearless pressure",
          units(w.longSeries, w.series - w.longSeries, "wide", `${w.longSeries} of ${w.series} series reached game 3 or later`),
        ),
      ),
    ),
  );
}

// ------------------------------------------------------------------ key reads

interface Strip {
  k: number;
  n: number;
  /** Visible label under the squares; omitted when the note already says it. */
  label?: string;
  aria: string;
}

interface Read {
  intro: string;
  champ: string;
  pct?: string;
  strips: Strip[];
  note: string;
  /** Lead phrasing: "<champ> in <pct> of games." */
  sentence?: boolean;
}

function readsFor(w: TeamWindow): Read[] {
  const out: Read[] = [];
  const nBlue = w.phase1Bans.blue.n;
  const nRed = w.phase1Bans.red.n;
  const n1 = w.byGame["1"].n;
  const n3 = w.byGame["3+"].n;
  const fb = w.phase1Bans.blue.top[0];
  if (fb && fb[1] >= 3) {
    out.push({
      intro: "On blue side they spend an early ban on",
      champ: fb[0],
      pct: pct(fb[1], nBlue),
      sentence: true,
      strips: [{ k: fb[1], n: nBlue, aria: `${fb[0]} banned early in ${fb[1]} of ${nBlue} blue-side games` }],
      note: `${fb[1]} of ${nBlue} blue-side games, bans 1–3`,
    });
  }
  const fr = w.phase1Bans.red.top[0];
  if (fr && fr[1] >= 3 && fr[0] !== fb?.[0]) {
    out.push({
      intro: "On red side the early ban is",
      champ: fr[0],
      pct: pct(fr[1], nRed),
      strips: [{ k: fr[1], n: nRed, aria: `${fr[0]} banned early in ${fr[1]} of ${nRed} red-side games` }],
      note: `${fr[1]} of ${nRed} red-side games, bans 1–3`,
    });
  }
  const ba = w.bansAgainst.top[0];
  if (ba) {
    out.push({
      intro: "Against them, opponents ban",
      champ: ba[0],
      pct: pct(ba[1], w.bansAgainst.n),
      strips: [{ k: ba[1], n: w.bansAgainst.n, aria: `${ba[0]} banned in ${ba[1]} of ${w.bansAgainst.n} games` }],
      note: `${ba[1]} of ${w.bansAgainst.n} games`,
    });
  }
  const op = w.openers[0];
  if (op) {
    out.push({
      intro: "A game 1 pick",
      champ: op[0],
      strips: [
        { k: op[1], n: n1, label: `${op[1]} of ${n1} game 1s`, aria: `${op[1]} of ${n1} game 1s` },
        { k: op[2], n: n3, label: `${op[2]} of ${n3} deciding games`, aria: `${op[2]} of ${n3} deciding games` },
      ],
      note: "Picks by game number in the series",
    });
  }
  const sv = w.saved[0];
  if (sv) {
    out.push({
      intro: "Comes out late",
      champ: sv[0],
      strips: [
        { k: sv[2], n: n3, label: `${sv[2]} of ${n3} games 3–5`, aria: `${sv[2]} of ${n3} games 3–5` },
        { k: sv[1], n: n1, label: `${sv[1]} of ${n1} game 1s`, aria: `${sv[1]} of ${n1} game 1s` },
      ],
      note: "Picks by game number in the series",
    });
  }
  const thin = [...w.roster].filter((p) => (p.games ?? 0) >= 5).sort((a, b) => comfortCount(a.pool) - comfortCount(b.pool))[0];
  if (thin && comfortCount(thin.pool) <= 4) {
    const c = comfortCount(thin.pool);
    const best = thin.pool.filter(([, g]) => g >= COMFORT_MIN).map(([name]) => name);
    const label = `${c} comfort pick${c === 1 ? "" : "s"}${best.length ? `: ${best.join(", ")}` : ""}`;
    out.push({
      intro: "Has the thinnest pool",
      champ: thin.name,
      strips: [{ k: c, n: thin.pool.length, label, aria: `${c} of ${thin.pool.length} champions played ${COMFORT_MIN}+ times` }],
      note: `${thin.games} games, ${thin.pool.length} champions in the window`,
    });
  }
  return out;
}

function stripEl(s: Strip, size: UnitSize, withLabel: boolean): HTMLElement {
  const u = units(s.k, s.n - s.k, size, s.aria);
  return withLabel && s.label ? h("div", { class: "strip" }, u, h("div", { class: "strip-label" }, s.label)) : u;
}

function leadRead(r: Read): HTMLElement {
  const big = h("span", { class: "lead-line" }, h("span", { class: "lead-champ" }, r.champ));
  if (r.pct && r.sentence) big.append(h("span", {}, "in"), h("span", { class: "lead-pct" }, r.pct), h("span", {}, "of games."));
  else if (r.pct) big.append(h("span", { class: "lead-pct" }, r.pct));
  return h(
    "div",
    { class: "lead" },
    h("p", { class: "lead-text" }, h("span", { class: "lead-intro" }, r.intro), big),
    h("div", { class: "lead-sample" }, ...r.strips.map((s) => stripEl(s, "l", r.strips.length > 1)), h("div", { class: "lead-note" }, r.note)),
  );
}

function readCard(r: Read): HTMLElement {
  const multi = r.strips.length > 1 || Boolean(r.strips[0]?.label);
  return h(
    "div",
    { class: "read" },
    h("div", { class: "read-intro" }, r.intro),
    h("div", { class: "read-big" }, h("span", { class: "read-champ" }, r.champ), r.pct ? h("span", { class: "read-pct" }, r.pct) : null),
    h("div", { class: "read-strips" }, ...r.strips.map((s) => stripEl(s, "m", multi))),
    h("div", { class: "note" }, r.note),
  );
}

function keyReads(w: TeamWindow): HTMLElement {
  const reads = readsFor(w);
  const sec = h("section", { class: "block-section" }, sectionHead("Key reads", "The patterns that repeat most, with the sample behind each."));
  if (!reads.length) {
    sec.append(h("p", { class: "empty" }, "Not enough games in this window for a clear read."));
    return sec;
  }
  const [lead, ...rest] = reads;
  sec.append(leadRead(lead));
  if (rest.length) sec.append(h("div", { class: "grid g-270" }, ...rest.map(readCard)));
  return sec;
}

// ------------------------------------------------------------------ pools

function poolTable(p: RosterPlayer): HTMLElement {
  const comfortRows = comfortCount(p.pool);
  const body = h("tbody");
  const table = h(
    "table",
    { class: "t pool" },
    h(
      "thead",
      {},
      h("tr", {}, h("th", { scope: "col" }, "Champion"), h("th", { scope: "col" }, "Games"), h("th", { scope: "col", class: "r" }, "W–L"), h("th", { scope: "col", class: "r" }, "Win %")),
    ),
    body,
  );
  const more = withMore(p.pool.length, 7, (n) => {
    clear(body);
    p.pool.slice(0, n).forEach(([c, g, w], i) => {
      const comfort = g >= COMFORT_MIN;
      const edge = comfort && i === comfortRows - 1 && i < n - 1;
      const tr = h(
        "tr",
        { class: `${comfort ? "" : "dim"}${edge ? " edge" : ""}`.trim() || undefined, tabindex: 0 },
        h("th", { scope: "row" }, c),
        h("td", {}, units(w, g - w, "xs", `${w} won, ${g - w} lost`)),
        h("td", { class: "r wl" }, `${w}–${g - w}`),
        h("td", { class: "r pct" }, pct(w, g)),
      );
      const lines = [`${g} games on ${c}`, `Won ${w} (${pct(w, g)})`, `${pct(g, p.games ?? 0)} of ${p.name}'s ${p.games} games`];
      tr.setAttribute("aria-label", `${c}: ${lines.join(", ")}`);
      tip(tr, () => lines);
      body.append(tr);
    });
  });
  const wrap = h("div", { class: "rows-wrap" });
  if (!p.pool.length) wrap.append(h("p", { class: "empty" }, "No games for this player in the window."));
  else wrap.append(table);
  if (more) wrap.append(more);
  return wrap;
}

function playerBlock(p: RosterPlayer): HTMLElement {
  const comfort = comfortCount(p.pool);
  return h(
    "div",
    { class: "player" },
    h("div", { class: "player-head" }, chip(ROLE_LABEL[p.role ?? ""] ?? "Role unknown"), h("span", { class: "muted" }, `${p.pool.length} champions · ${p.games ?? 0} games`)),
    h("h3", {}, p.name),
    h("div", { class: "comfort" }, `${comfort} comfort pick${comfort === 1 ? "" : "s"}`),
    poolTable(p),
  );
}

// ------------------------------------------------------------------ series tables

function compareTable(w: TeamWindow, list: [string, number, number, number][], empty: string): HTMLElement {
  const n1 = w.byGame["1"].n;
  const nl = w.byGame["3+"].n;
  if (!list.length) return h("p", { class: "empty" }, empty);
  const cell = (k: number, n: number) => h("td", {}, h("div", { class: "cmp" }, ofN(k, n, k > 0), k > 0 ? units(k, 0, "s", `${k} of ${n} games`) : null));
  return h(
    "table",
    { class: "t compare" },
    h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Champion"), h("th", { scope: "col" }, "Game 1"), h("th", { scope: "col" }, "Games 3–5"))),
    h("tbody", {}, ...list.slice(0, 6).map((r) => h("tr", {}, h("th", { scope: "row" }, r[0]), cell(r[1], n1), cell(r[2], nl)))),
  );
}

function presenceRows(w: TeamWindow): HTMLElement {
  const items: RowItem[] = w.presence.map((r) => {
    const k = r.picked + r.banned;
    return {
      name: r.champ,
      count: k,
      aria: `${k} of ${w.games} games`,
      label: h("span", { class: "vl" }, h("b", {}, `${Math.round(r.presence * 100)}%`)),
      tip: [
        `${Math.round(r.presence * 100)}% presence`,
        `Picked ${r.picked}, banned ${r.banned} of ${w.games} games`,
        r.avgRound ? `Average pick slot ${r.avgRound.toFixed(1)} of 5` : "Never picked, only banned",
      ],
    };
  });
  return rows(items, { limit: 8, size: "m" });
}

// ------------------------------------------------------------------ view

export function renderScout(root: HTMLElement, controls: HTMLElement, team: Team, windowKey: "recent" | "all"): void {
  const w = team.windows[windowKey] ?? team.windows.recent;
  const nl = w.byGame["3+"].n;
  root.append(
    overview(controls, team, w),
    keyReads(w),
    h(
      "section",
      { class: "block-section" },
      sectionHead(
        "Champion pools",
        `Current roster from their latest game. A comfort pick is a champion played ${COMFORT_MIN}+ times. Each square is a game: filled for a win, hollow for a loss.`,
      ),
      h("div", { class: "grid g-240" }, ...w.roster.map(playerBlock)),
    ),
    h(
      "section",
      { class: "block-section" },
      sectionHead("Draft habits", "What they lock first, by who has first pick, and what they ban first, by side. Each row is games / games of that kind."),
      h(
        "div",
        { class: "grid g-270" },
        block("First pick", `Pick 1 when they have first pick · ${w.firstPick.n} games`, topRows(w.firstPick, "games with first pick", { withWins: true, size: "s", empty: "No games with first pick in the window." })),
        block("Picking second", `Picks 2–3 when they pick second · ${w.secondPick.n} games`, topRows(w.secondPick, "games picking second", { withWins: true, size: "s", empty: "No games picking second in the window." })),
        block("First bans on blue", `Their bans 1–3 on blue side · ${w.phase1Bans.blue.n} games`, topRows(w.phase1Bans.blue, "blue games", { size: "s" })),
        block("First bans on red", `Their bans 1–3 on red side · ${w.phase1Bans.red.n} games`, topRows(w.phase1Bans.red, "red games", { size: "s" })),
      ),
    ),
    h(
      "section",
      { class: "block-section" },
      sectionHead("Across a series", "How their picks move from game 1 to the deciding games, when the pool has shrunk."),
      h(
        "div",
        { class: "grid g-300" },
        block("Game 1 picks", `${w.byGame["1"].n} games`, topRows(w.byGame["1"], "game 1s")),
        block("Game 2 picks", `${w.byGame["2"].n} games`, topRows(w.byGame["2"], "game 2s")),
        block("Games 3–5 picks", `${nl} games`, topRows(w.byGame["3+"], "games 3–5")),
      ),
      h(
        "div",
        { class: "grid g-320 series-compare" },
        block("Opens with", "Picked more often in game 1 than in games 3–5. Counts are games picked / games played.", compareTable(w, w.openers, "No clear game 1 openers yet.")),
        block(
          "Saves for later",
          "Picked more often in games 3–5 than in game 1. Under Fearless these are the picks they hold back.",
          compareTable(w, w.saved, nl ? "No champion is held back for late games." : "No series reached game 3 in this window."),
        ),
      ),
    ),
    h(
      "section",
      { class: "block-section" },
      sectionHead("Priority", "Presence is games where they picked or banned the champion, out of all their games."),
      h(
        "div",
        { class: "grid g-320" },
        block("Their priority champions", `${w.games} games`, presenceRows(w)),
        block("What teams ban against them", `Opponent bans across ${w.bansAgainst.n} games`, topRows(w.bansAgainst, "games", { limit: 8 })),
      ),
    ),
  );
}
