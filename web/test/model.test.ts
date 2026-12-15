import { describe, expect, it } from "vitest";
import fixture from "../../pipeline/fixtures/model_cases.json";
import { banScores, depth, remainingPool } from "../src/model";
import type { PoolRow } from "../src/types";

const players = fixture.players.map((p) => ({ name: p.name, pool: p.pool as PoolRow[] }));

describe("model matches the pipeline fixture", () => {
  for (const [i, c] of fixture.cases.entries()) {
    it(`case ${i}: burned ${c.burned.length}, meta ${Object.keys(c.meta).length}`, () => {
      const burned = new Set(c.burned);
      const got = banScores(players, burned, c.meta as Record<string, number>).slice(0, 8);
      expect(got.map((r) => r.champ)).toEqual(c.bans.map((r) => r.champ));
      got.forEach((r, j) => expect(r.score).toBeCloseTo(c.bans[j].score, 4));
      for (const p of players) {
        expect(depth(p.pool, burned)).toBe((c.depth as Record<string, number>)[p.name]);
        expect(remainingPool(p.pool, burned)).toEqual((c.remaining as unknown as Record<string, PoolRow[]>)[p.name]);
      }
    });
  }

  it("never suggests a burned champion", () => {
    const burned = new Set(["Azir", "Rumble", "Vi"]);
    const got = banScores(players, burned, { Azir: 0.5, Corki: 0.2 });
    expect(got.some((r) => burned.has(r.champ))).toBe(false);
  });
});
