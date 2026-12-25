import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Replay, RosterPlayer, Scout, Team, TeamWindow } from "../src/types";
import { renderMethod } from "../src/views/method";
import { parseStep, renderPlanner, type PlannerHooks } from "../src/views/planner";
import { renderScout } from "../src/views/scout";

// Just enough of the DOM for ui.ts, so the words on screen can be read back.
class FakeNode {
  children: FakeNode[] = [];
  text = "";
  className = "";
  style = { cssText: "" };
  attrs: Record<string, string> = {};
  append(...nodes: (FakeNode | string)[]): void {
    for (const n of nodes) this.children.push(typeof n === "string" ? textNode(n) : n);
  }
  get firstChild(): FakeNode | undefined {
    return this.children[0];
  }
  removeChild(n: FakeNode): void {
    this.children = this.children.filter((c) => c !== n);
  }
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  addEventListener(): void {}
  get textContent(): string {
    return this.text + this.children.map((c) => c.textContent).join("");
  }
  set textContent(v: string) {
    this.children = [];
    this.text = v;
  }
}
function textNode(t: string): FakeNode {
  const n = new FakeNode();
  n.text = t;
  return n;
}

beforeAll(() => {
  vi.stubGlobal("Node", FakeNode);
  vi.stubGlobal("document", { createElement: () => new FakeNode(), createTextNode: textNode });
});

const player = (name: string): RosterPlayer => ({ id: name, name, role: "top", games: 4, pool: [["Ornn", 4, 2]] });

const win: TeamWindow = {
  label: "Last 180 days", from: "2026-01-01", to: "2026-02-01", games: 36, wins: 20, series: 12, longSeries: 6,
  blue: [23, 12], red: [13, 8], patches: ["1.1"],
  firstPick: { n: 14, top: [["Rumble", 3, 2]] },
  secondPick: { n: 22, top: [["Lucian", 5, 2]] },
  phase1Bans: { blue: { n: 23, top: [["Vi", 11]] }, red: { n: 13, top: [["Azir", 4]] } },
  bansAgainst: { n: 36, top: [["Vi", 9]] },
  byGame: { "1": { n: 12, top: [] }, "2": { n: 12, top: [] }, "3+": { n: 12, top: [] } },
  openers: [], saved: [], presence: [], roster: [player("One")],
};
const team = (id: string): Team => ({ id, name: `Team ${id}`, league: "L", lastPlayed: "2026-02-01", windows: { recent: win, all: win }, meta: { games: 23, rates: { Ornn: 0.5 } } });

const replay: Replay = {
  series: "s", event: "L", stage: "", date: "2026-02-01", teams: [{ id: "a", name: "A" }, { id: "b", name: "B" }], poolsFrom: "2025-08-01",
  asOf: { a: [player("One")], b: [player("Two")] }, meta: { games: 23, rates: { Ornn: 0.5 } },
  games: [1, 2].map((number) => ({ number, patch: null, sides: { blue: "a", red: "b" }, winner: "a", draft: [], players: { a: [["One", "Ahri"]], b: [["Two", ""], ["Three", "Vi"]] } })),
};

const backtest = { playerPicks: 10, teamGames: 2, top3Aware: 0.4, top3Naive: 0.3, ban5Model: 0.6, ban5Comfort: 0.5, ban5Popular: 0.55 };
const data: Scout = {
  meta: {
    built: "", games: 36, series: 12, from: "2025-01-01", to: "2026-02-01", leagues: ["L"], comfortMin: 3, candidateMin: 2, lookbackDays: 180, metaDays: 60, metaWeight: 2,
    homeTeam: "a", firstPickBlue: { "2025": [7, 7], "2026": [4, 9] }, pickCheck: { top: 3, minGames: 1, label: "LABEL FROM THE PIPELINE" },
    fearless: { multiGameSeries: 5, seriesWithRepeatPick: 0 }, backtest: { tuned: backtest, holdout: backtest },
  },
  champions: ["Ornn"], teams: [team("a"), team("b")], replays: [replay],
};

function textOf(render: (root: HTMLElement) => void): string {
  const root = new FakeNode();
  render(root as unknown as HTMLElement);
  return root.textContent;
}

describe("scout", () => {
  const text = () => textOf((r) => renderScout(r, new FakeNode() as unknown as HTMLElement, team("b"), "recent"));

  it("counts first-pick habits over games with first pick, not over blue games", () => {
    expect(text()).toContain("Pick 1 when they have first pick · 14 games");
    expect(text()).toContain("Picks 2–3 when they pick second · 22 games");
  });

  it("never ties draft order to a side", () => {
    expect(text()).not.toMatch(/first pick on blue|picks? on red|first pick · \d+ (blue|red)/i);
    expect(text()).toContain("Their bans 1–3 on blue side · 23 games");
  });
});

describe("method", () => {
  it("shows the pipeline's own label for the player check", () => {
    const text = textOf((r) => renderMethod(r, data));
    expect(text).toContain("LABEL FROM THE PIPELINE");
    expect(text).not.toMatch(/top 3 (remaining )?comfort/i);
  });

  it("says that side does not decide who has first pick", () => {
    const text = textOf((r) => renderMethod(r, data));
    expect(text).toContain("not from the side: blue side had first pick in 7 of 7 games in 2025 and 4 of 9 games in 2026.");
  });
});

describe("planner", () => {
  const text = (reveal: boolean) =>
    textOf((r) => renderPlanner(r, data, { us: team("a"), them: team("b"), replay, step: 1, manual: [], reveal }, {} as PlannerHooks));

  it("names the dataset behind the league pick rate", () => {
    expect(text(false)).toContain("Picked in 50% of the 23 pro games in this dataset over the last 60 days");
  });

  it("shows a player without a recorded champion as unknown", () => {
    expect(text(true)).toContain("Two: Champion unknown");
    expect(text(true)).toContain("Three: Vi");
  });
});

describe("parseStep", () => {
  it.each([
    ["2", 2], ["0", 0], ["9", 4], ["-3", 0], ["99999999999999999999", 4],
    ["1.5", 3], ["1e0", 3], ["abc", 3], ["", 3], [" ", 3], ["NaN", 3], ["Infinity", 3], [null, 3],
  ])("%s gives step %s", (raw, want) => {
    const step = parseStep(raw, 4, 3);
    expect(step).toBe(want);
    expect(Object.is(step, -0)).toBe(false);
  });
});
