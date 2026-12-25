import type { Scout } from "./types";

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
