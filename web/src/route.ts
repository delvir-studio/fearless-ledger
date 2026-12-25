import type { Scout } from "./types";
import { parseStep, type ManualGame } from "./views/planner";

const VIEW_IDS = ["scout", "planner", "method"] as const;
export type View = (typeof VIEW_IDS)[number];

export interface AppState {
  view: View;
  them: string;
  us: string;
  win: "recent" | "all";
  series: string | null;
  step: number;
  reveal: boolean;
  /** Picks typed by hand. They belong to one pair of teams and never outlive a change of either. */
  manual: ManualGame[];
}

export interface Matchup {
  us: string;
  them: string;
  /** Series to replay, or null to plan by hand. */
  series: string | null;
}

export function defaultOpponent(data: Scout, us: string): string {
  const listed = (id: string | undefined) => Boolean(id) && data.teams.some((t) => t.id === id);
  const recent = data.replays.find((r) => r.teams.some((t) => t.id === us));
  const other = recent?.teams.find((t) => t.id !== us)?.id;
  if (other && listed(other)) return other;
  return data.teams.find((t) => t.id !== us)?.id ?? us;
}

export function defaultReplay(data: Scout, us: string, them: string): string | null {
  return data.replays.find((r) => r.teams.some((t) => t.id === us) && r.teams.some((t) => t.id === them))?.series ?? null;
}

/**
 * Teams and series from the address bar. The result always fits together: a series is only kept when
 * both teams played in it. A link that names a series but no opponent gets the opponent from the series.
 */
export function readMatchup(data: Scout, q: URLSearchParams): Matchup {
  const listed = (id: string | null) => (id && data.teams.some((t) => t.id === id) ? id : null);
  const us = listed(q.get("us")) ?? data.meta.homeTeam;
  const wanted = q.get("series");
  const replay = data.replays.find((r) => r.series === wanted && r.teams.some((t) => t.id === us));
  const asked = listed(q.get("team"));
  const fromSeries = listed(replay?.teams.find((t) => t.id !== us)?.id ?? null);
  const them = (asked !== us ? asked : null) ?? fromSeries ?? defaultOpponent(data, us);
  if (wanted === "none") return { us, them, series: null };
  const fits = replay?.teams.some((t) => t.id === them);
  return { us, them, series: replay && fits ? replay.series : defaultReplay(data, us, them) };
}

export const emptyManual = (): ManualGame[] => Array.from({ length: 5 }, () => ({ picks: {} }));

/** Screen named in the address: any letter case, with or without a trailing slash. */
export function parseView(path: string): View {
  const name = path.toLowerCase().replace(/\/+$/, "");
  return VIEW_IDS.find((v) => v === name) ?? "scout";
}

/** The whole board state for an address, given the state before it (undefined on first load). */
export function stateFromHash(data: Scout, hash: string, prev: AppState | undefined): AppState {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  const q = new URLSearchParams(query);
  const { us, them, series } = readMatchup(data, q);
  const replay = data.replays.find((r) => r.series === series);
  const maxStep = replay ? Math.min(replay.games.length, 4) : 4;
  return {
    view: parseView(path),
    us,
    them,
    win: q.get("w") === "all" ? "all" : "recent",
    series,
    step: parseStep(q.get("step"), maxStep, replay ? maxStep : 0),
    reveal: q.get("reveal") === "1",
    manual: prev && prev.us === us && prev.them === them ? prev.manual : emptyManual(),
  };
}
