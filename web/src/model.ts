// Mirrors pipeline/build.py (remaining_pool, depth, ban_scores). The shared fixture in
// pipeline/fixtures/model_cases.json is checked by tests on both sides.
import type { PoolRow } from "./types";

export const COMFORT_MIN = 3;
export const CANDIDATE_MIN = 2;
export const META_WEIGHT = 2;

export interface PlayerPool {
  name: string;
  pool: PoolRow[];
}

export interface BanBy {
  player: string;
  games: number;
  wins: number;
  of: number;
}

export interface BanRow {
  champ: string;
  score: number;
  by: BanBy[];
  meta: number;
}

const cmpName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function remainingPool(pool: PoolRow[], burned: Set<string>): PoolRow[] {
  return pool
    .filter(([c]) => !burned.has(c))
    .sort((a, b) => b[1] - a[1] || b[2] - a[2] || cmpName(a[0], b[0]));
}

export function depth(pool: PoolRow[], burned: Set<string>): number {
  return remainingPool(pool, burned).filter(([, g]) => g >= COMFORT_MIN).length;
}

export function comfortCount(pool: PoolRow[]): number {
  return pool.filter(([, g]) => g >= COMFORT_MIN).length;
}

export function banScores(
  players: PlayerPool[],
  burned: Set<string>,
  meta: Record<string, number> = {},
): BanRow[] {
  const acc = new Map<string, BanRow>();
  const row = (c: string) => {
    let r = acc.get(c);
    if (!r) {
      r = { champ: c, score: 0, by: [], meta: 0 };
      acc.set(c, r);
    }
    return r;
  };
  for (const p of players) {
    const total = p.pool.reduce((s, [, g]) => s + g, 0);
    if (!total) continue;
    const urgency = 1 + 2 / (1 + depth(p.pool, burned));
    for (const [c, g, w] of remainingPool(p.pool, burned)) {
      if (g < CANDIDATE_MIN) continue;
      const r = row(c);
      r.score += (g / total) * urgency * (0.75 + (0.5 * (w + 1)) / (g + 2));
      r.by.push({ player: p.name, games: g, wins: w, of: total });
    }
  }
  for (const [c, rate] of Object.entries(meta)) {
    if (burned.has(c)) continue;
    const r = row(c);
    r.score += META_WEIGHT * rate;
    r.meta = rate;
  }
  const out = [...acc.values()].sort((a, b) => b.score - a.score || cmpName(a.champ, b.champ));
  for (const r of out) {
    r.score = Math.round(r.score * 1e4) / 1e4;
    r.by.sort((a, b) => b.games - a.games);
  }
  return out;
}

export function pct(n: number, d: number): string {
  if (!d) return "–";
  return `${Math.round((100 * n) / d)}%`;
}
