import { banScores, COMFORT_MIN, comfortCount, depth, pct, remainingPool, type BanRow } from "../model";
import type { Replay, RosterPlayer, Scout, Team } from "../types";
import { chip, fmtDate, h, ROLE_LABEL, rows, valueLabel, type RowItem } from "../ui";

export interface ManualGame {
  picks: Record<string, string[]>;
}

export interface PlanState {
  us: Team;
  them: Team;
  replay: Replay | null;
  step: number; // games already played (and burned) before the game being planned
  manual: ManualGame[];
  reveal: boolean;
}

export interface PlannerHooks {
  setStep(step: number): void;
  setReplay(series: string | null): void;
  setUs(teamId: string): void;
  addPick(game: number, teamId: string, champ: string): void;
  removePick(game: number, teamId: string, champ: string): void;
  resetManual(): void;
  toggleReveal(): void;
}

interface BoardGame {
  number: number;
  picks: Record<string, string[]>;
  bans: Record<string, string[]>;
  blue?: string;
  winner?: string;
  played: boolean;
}

function boardGames(s: PlanState): BoardGame[] {
  const out: BoardGame[] = [];
  for (let i = 0; i < 5; i++) {
    if (s.replay) {
      const g = s.replay.games[i];
      if (g) {
        const picks: Record<string, string[]> = {};
        const bans: Record<string, string[]> = {};
        for (const [, type, team, champ] of g.draft) {
          const into = type === "pick" ? picks : bans;
          (into[team] ??= []).push(champ);
        }
        out.push({ number: i + 1, picks, bans, blue: g.sides.blue, winner: g.winner, played: true });
      } else {
        out.push({ number: i + 1, picks: {}, bans: {}, played: false });
      }
    } else {
      const m = s.manual[i];
      out.push({ number: i + 1, picks: m?.picks ?? {}, bans: {}, played: Object.values(m?.picks ?? {}).some((p) => p.length > 0) });
    }
  }
  return out;
}

/** A hand-entered game counts as played once all ten picks are in. */
export function manualStep(manual: ManualGame[]): number {
  let n = 0;
  for (const g of manual) {
    if (Object.values(g.picks).reduce((k, p) => k + p.length, 0) >= 10) n++;
    else break;
  }
  return Math.min(n, 4);
}

/** Step from the address bar: whole numbers are held to the series length, anything else is ignored. */
export function parseStep(raw: string | null, maxStep: number, fallback: number): number {
  if (raw === null || !/^-?\d+$/.test(raw)) return fallback;
  return Math.max(0, Math.min(maxStep, Number(raw)));
}

function burnedBefore(games: BoardGame[], step: number): Map<string, { game: number; team: string }> {
  const out = new Map<string, { game: number; team: string }>();
  games.slice(0, step).forEach((g) => {
    for (const [team, champs] of Object.entries(g.picks)) for (const c of champs) out.set(c, { game: g.number, team });
  });
  return out;
}

function pools(s: PlanState, team: Team): { players: RosterPlayer[]; meta: Record<string, number>; metaGames: number; source: string } {
  if (s.replay && s.replay.asOf[team.id]) {
    return {
      players: s.replay.asOf[team.id],
      meta: s.replay.meta.rates,
      metaGames: s.replay.meta.games,
      source: `pools from ${fmtDate(s.replay.poolsFrom)} to the day before the series`,
    };
  }
  const w = team.windows.recent;
  return { players: w.roster, meta: team.meta.rates, metaGames: team.meta.games, source: `pools from ${fmtDate(w.from)} – ${fmtDate(w.to)}` };
}

function teamName(s: PlanState, id: string): string {
  if (id === s.us.id) return s.us.name;
  if (id === s.them.id) return s.them.name;
  return s.replay?.teams.find((t) => t.id === id)?.name ?? id;
}

// ------------------------------------------------------------------ board

function gameColumn(s: PlanState, g: BoardGame, idx: number, hooks: PlannerHooks, champions: string[]): HTMLElement {
  const isNext = idx === s.step;
  const isPast = idx < s.step;
  const cls = `game${isNext ? " next" : ""}${!isPast && !isNext ? " future" : ""}`;
  const col = h("section", { class: cls, "aria-label": `Game ${g.number}` });
  const status = isNext ? h("span", { class: "pill now" }, "Planning") : isPast ? h("span", { class: "pill" }, "Burned") : null;
  col.append(h("div", { class: "game-head" }, h("h3", {}, `Game ${g.number}`), status));

  const showDraft = s.replay ? isPast || (isNext && s.reveal) : true;
  const teams = [s.us.id, s.them.id];
  if (s.replay && !g.played) {
    col.append(h("p", { class: "empty" }, isNext ? "Not played. Plan it as if the series had gone on." : "Not played."));
    return col;
  }
  if (s.replay && !showDraft) {
    col.append(h("p", { class: "empty" }, isNext ? "Draft hidden. Use the plan on the right, then reveal it." : "Played. Hidden until you step forward."));
    if (!isNext) col.append(h("button", { class: "btn ghost", type: "button", onclick: () => hooks.setStep(idx) }, "Plan this game"));
    return col;
  }
  for (const t of teams) {
    const us = t === s.us.id;
    const side = g.blue ? (g.blue === t ? "Blue" : "Red") : "";
    col.append(h("div", { class: "side" }, h("span", { class: `dot ${us ? "us" : "them"}` }), `${teamName(s, t)}${side ? ` · ${side}` : ""}`));
    const chips = h("div", { class: "chips" });
    for (const c of g.picks[t] ?? []) {
      const pick = h("span", { class: `chip${us ? " us" : ""}` }, c);
      if (!s.replay && (isPast || isNext || idx === s.step)) {
        pick.append(h("button", { type: "button", "aria-label": `Remove ${c}`, onclick: () => hooks.removePick(idx, t, c) }, "×"));
      }
      chips.append(pick);
    }
    if (!(g.picks[t] ?? []).length && s.replay) chips.append(h("span", { class: "empty" }, "No picks recorded"));
    col.append(chips);
    if (!s.replay && idx <= s.step && (g.picks[t] ?? []).length < 5) col.append(addBox(idx, t, hooks, champions, us));
    if ((g.bans[t] ?? []).length) {
      col.append(h("div", { class: "chips" }, ...(g.bans[t] ?? []).map((c) => h("span", { class: "chip ban", title: "Ban (does not burn)" }, c))));
    }
  }
  if (g.winner) col.append(h("p", { class: "result" }, "Won by ", h("b", {}, teamName(s, g.winner))));
  return col;
}

function addBox(idx: number, team: string, hooks: PlannerHooks, champions: string[], us: boolean): HTMLElement {
  const id = `champs-${idx}-${team}`;
  const input = h("input", { class: "input", list: "champion-list", placeholder: us ? "Add our pick" : "Add their pick", "aria-label": us ? `Add our pick, game ${idx + 1}` : `Add their pick, game ${idx + 1}`, id }) as HTMLInputElement;
  const submit = () => {
    const v = input.value.trim();
    const match = champions.find((c) => c.toLowerCase() === v.toLowerCase());
    if (match) {
      input.value = "";
      hooks.addPick(idx, team, match);
    } else if (v) {
      input.setCustomValidity("Pick a champion from the list");
      input.reportValidity();
    }
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit();
  });
  input.addEventListener("change", submit);
  input.addEventListener("input", () => input.setCustomValidity(""));
  return h("div", { class: "add" }, input);
}

// ------------------------------------------------------------------ analysis

function remainingCard(p: RosterPlayer, burned: Map<string, { game: number; team: string }>, us: boolean, limit = 8): HTMLElement {
  const burnedSet = new Set(burned.keys());
  const left = depth(p.pool, burnedSet);
  const before = comfortCount(p.pool);
  const total = p.pool.reduce((s, [, g]) => s + g, 0);
  const items: RowItem[] = p.pool.map(([c, g, w]) => {
    const b = burned.get(c);
    return {
      name: c,
      count: g,
      aria: b ? `${g} games, burned in game ${b.game}` : `${g} games`,
      burned: Boolean(b),
      us,
      label: b ? `G${b.game}` : valueLabel(String(g), pct(w, g)),
      tip: b
        ? [`Burned in game ${b.game}`, `${g} games on ${c} before the series`, "Cannot be picked again this series"]
        : [`${g} games on ${c}`, `Won ${w} (${pct(w, g)})`, `${pct(g, total)} of ${p.name}'s ${total} games`],
    };
  });
  return h(
    "section",
    { class: "block" },
    h("div", { class: "player-head" }, chip(ROLE_LABEL[p.role ?? ""] ?? "Role unknown")),
    h("h3", {}, p.name),
    h(
      "div",
      { class: `depth${left <= 1 ? " low" : ""}` },
      h("b", {}, String(left)),
      ` of ${before} comfort picks left · ${total} games`,
    ),
    rows(items, { limit, size: "xs", empty: "No games for this player before the series." }),
  );
}

function banList(rows: BanRow[], actual: Set<string> | null, ourBans: Set<string> | null, metaGames: number, metaDays: number): HTMLElement {
  const wrap = h("div");
  if (!rows.length) {
    wrap.append(h("p", { class: "empty" }, "Not enough games to suggest bans."));
    return wrap;
  }
  rows.slice(0, 5).forEach((r, i) => {
    const why: string[] = [];
    for (const b of r.by.slice(0, 2)) why.push(`${b.player}: ${b.games} of ${b.of} games, won ${pct(b.wins, b.games)}`);
    if (r.meta) why.push(`Picked in ${Math.round(r.meta * 100)}% of the ${metaGames} pro games in this dataset over the last ${metaDays} days`);
    const marks: string[] = [];
    if (actual?.has(r.champ)) marks.push("they picked it");
    if (ourBans?.has(r.champ)) marks.push("we banned it");
    wrap.append(
      h(
        "div",
        { class: "ban-row" },
        h("span", { class: "rank" }, String(i + 1)),
        h("div", {}, h("div", { class: "champ" }, r.champ, marks.length ? h("span", { class: "hit" }, `  ✓ ${marks.join(", ")}`) : null), ...why.map((w) => h("div", { class: "why" }, w))),
        h("span", { class: "score", title: "Ban score" }, r.score.toFixed(2)),
      ),
    );
  });
  return wrap;
}

export function renderPlanner(root: HTMLElement, data: Scout, s: PlanState, hooks: PlannerHooks): void {
  const games = boardGames(s);
  // By hand, picks already typed into the game being drafted are off the table too.
  const burned = burnedBefore(games, s.replay ? s.step : s.step + 1);
  const burnedSet = new Set(burned.keys());
  const them = pools(s, s.them);
  const us = pools(s, s.us);
  const target = s.step + 1;
  const rows = banScores(them.players.map((p) => ({ name: p.name, pool: p.pool })), burnedSet, them.meta);
  const replayGame = s.replay?.games[s.step];
  const actualThem = s.reveal && replayGame ? new Set((replayGame.players[s.them.id] ?? []).map(([, c]) => c).filter(Boolean)) : null;
  const ourBans = s.reveal && replayGame ? new Set(replayGame.draft.filter(([, type, team]) => type === "ban" && team === s.us.id).map(([, , , c]) => c)) : null;
  const relevantReplays = data.replays.filter((r) => r.teams.some((t) => t.id === s.them.id) && r.teams.some((t) => t.id === s.us.id));

  // controls
  const replaySel = h("select", { "aria-label": "Series to replay" }) as HTMLSelectElement;
  replaySel.append(h("option", { value: "" }, "Plan by hand"));
  for (const r of relevantReplays) {
    const wins: Record<string, number> = {};
    for (const g of r.games) wins[g.winner] = (wins[g.winner] ?? 0) + 1;
    const score = `${wins[s.us.id] ?? 0}–${wins[s.them.id] ?? 0}`;
    replaySel.append(h("option", { value: r.series, selected: s.replay?.series === r.series }, `${fmtDate(r.date)} · ${r.event.replace(/^[A-Z ]+ - /, "")} · ${r.games.length} games · ${s.us.name} ${score}`));
  }
  replaySel.addEventListener("change", () => hooks.setReplay(replaySel.value || null));

  const usSel = h("select", { "aria-label": "Our team" }) as HTMLSelectElement;
  for (const t of data.teams) usSel.append(h("option", { value: t.id, selected: t.id === s.us.id }, t.name));
  usSel.addEventListener("change", () => hooks.setUs(usSel.value));

  const maxStep = s.replay ? Math.min(s.replay.games.length, 4) : 4;
  const stepper = s.replay
    ? h(
        "div",
        { class: "stepper" },
        h("button", { class: "btn", type: "button", disabled: s.step <= 0, onclick: () => hooks.setStep(s.step - 1), "aria-label": "Previous game" }, "‹ Prev"),
        h("button", { class: "btn primary", type: "button", disabled: s.step >= maxStep, onclick: () => hooks.setStep(s.step + 1), "aria-label": "Next game" }, "Next game ›"),
      )
    : h("button", { class: "btn ghost", type: "button", onclick: () => hooks.resetManual() }, "Clear board");

  root.append(
    h(
      "div",
      { class: "planner-bar" },
      h("label", { class: "field" }, h("span", {}, "Our team"), h("span", { class: "select-wrap" }, usSel)),
      h("label", { class: "field field-wide" }, h("span", {}, "Series"), h("span", { class: "select-wrap" }, replaySel)),
      stepper,
    ),
  );
  if (!relevantReplays.length) {
    root.append(h("p", { class: "n", style: "margin-top:10px" }, `No ${s.us.name} vs ${s.them.name} series with 2+ games in the data. Plan by hand: add each game's picks and the board updates.`));
  }

  const board = h("div", { class: "board" });
  games.forEach((g, i) => board.append(gameColumn(s, g, i, hooks, data.champions)));
  root.append(board);

  // headline for the game being planned
  const theirLeft = them.players.reduce((n, p) => n + depth(p.pool, burnedSet), 0);
  const theirBefore = them.players.reduce((n, p) => n + comfortCount(p.pool), 0);
  root.append(
    h(
      "div",
      { class: "section-head" },
      h("h2", {}, `Before game ${target}`),
      h(
        "p",
        {},
        `${burnedSet.size} champions burned. ${s.them.name} have ${theirLeft} of ${theirBefore} comfort picks left (champions with ${COMFORT_MIN}+ games). Bans do not burn.`,
      ),
    ),
  );

  const banCard = h(
    "section",
    { class: "block" },
    h("h3", {}, `Suggested bans for game ${target}`),
    h("p", { class: "sub" }, `Ranked against ${s.them.name}'s remaining pools. Burned champions are never listed.`),
    banList(rows, actualThem, ourBans, them.metaGames, data.meta.metaDays),
  );
  if (replayGame) {
    const toggle = h("button", { class: "btn", type: "button", onclick: () => hooks.toggleReveal(), style: "margin-top:12px" }, s.reveal ? "Hide what happened" : `Reveal game ${target}`);
    banCard.append(toggle);
    if (s.reveal) banCard.append(revealBlock(s, replayGame.players[s.them.id] ?? [], them.players, burnedSet, rows));
  }

  root.append(
    h(
      "div",
      { class: "grid plan-grid" },
      h(
        "div",
        {},
        h("p", { class: "n", style: "margin:0 0 10px" }, h("span", { class: "dot them" }), ` ${s.them.name}: remaining comfort per player, ${them.source}. Struck-through rows are burned.`),
        h("div", { class: "grid g3 plan-players" }, ...them.players.map((p) => remainingCard(p, burned, false))),
      ),
      h("div", { class: "grid plan-side" }, banCard, ourSide(s, us.players, burned), burnedCard(s, games)),
    ),
  );
}

function revealBlock(s: PlanState, picks: [string, string][], players: RosterPlayer[], burned: Set<string>, rows: BanRow[]): HTMLElement {
  const top5 = new Set(rows.slice(0, 5).map((r) => r.champ));
  const wrap = h("div", { class: "callout", style: "margin-top:12px" });
  wrap.append(h("div", {}, h("b", {}, `What ${s.them.name} picked in game ${s.step + 1}`)));
  for (const [name, champ] of picks) {
    const p = players.find((x) => x.name === name);
    const left = p ? remainingPool(p.pool, burned).slice(0, 3).map(([c]) => c) : [];
    const notes: string[] = [];
    if (top5.has(champ)) notes.push("in our top 5 bans");
    if (left.includes(champ)) notes.push("in their top 3 remaining");
    wrap.append(h("div", { style: "margin-top:4px" }, `${name}: `, champ ? h("b", {}, champ) : h("span", { class: "empty" }, "Champion unknown"), notes.length ? h("span", { class: "hit" }, `  ✓ ${notes.join(", ")}`) : ""));
  }
  return wrap;
}

function ourSide(s: PlanState, players: RosterPlayer[], burned: Map<string, { game: number; team: string }>): HTMLElement {
  const burnedSet = new Set(burned.keys());
  const items: RowItem[] = players.map((p) => {
    const left = depth(p.pool, burnedSet);
    const before = comfortCount(p.pool);
    const best = remainingPool(p.pool, burnedSet).slice(0, 3).map(([c, g]) => `${c} ${g}`).join(", ");
    return {
      name: p.name,
      count: left,
      hollow: before - left,
      aria: `${left} of ${before} comfort picks left`,
      us: true,
      label: valueLabel(String(left), `of ${before}`),
      tip: [`${left} of ${before} comfort picks left`, best ? `Best left: ${best}` : "No champions left with games on record", ROLE_LABEL[p.role ?? ""] ?? ""],
    };
  });
  const list = rows(items, { size: "s" });
  return h("section", { class: "block" }, h("h3", {}, `${s.us.name}: comfort left`), h("p", { class: "sub" }, "Comfort picks each of our players still has. Hover for the best ones left."), list);
}

function burnedCard(s: PlanState, games: BoardGame[]): HTMLElement {
  const body = h("div");
  const past = games.slice(0, s.step);
  if (!past.length) body.append(h("p", { class: "empty" }, "Nothing burned yet. This is game 1."));
  for (const g of past) {
    const row = h("div", { class: "burnlist", style: "margin-bottom:8px" }, h("span", { class: "n", style: "width:100%" }, `Game ${g.number}`));
    for (const t of [s.us.id, s.them.id]) for (const c of g.picks[t] ?? []) row.append(h("span", { class: `chip${t === s.us.id ? " us" : ""}` }, c));
    body.append(row);
  }
  return h("section", { class: "block" }, h("h3", {}, "Burned so far"), h("p", { class: "sub" }, "Every pick by either team, locked out for the rest of the series."), body);
}
