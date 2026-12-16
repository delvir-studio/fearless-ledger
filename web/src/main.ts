import "./styles.css";
import { loadData, type LoadResult } from "./data";
import type { Scout, Team } from "./types";
import { clear, fmtDate, h, hideTip } from "./ui";
import { renderMethod } from "./views/method";
import { manualStep, renderPlanner, type ManualGame, type PlanState } from "./views/planner";
import { renderScout } from "./views/scout";

type View = "scout" | "planner" | "method";
const VIEWS: { id: View; label: string }[] = [
  { id: "scout", label: "Opponent scout" },
  { id: "planner", label: "Series planner" },
  { id: "method", label: "Method" },
];

interface AppState {
  view: View;
  them: string;
  us: string;
  win: "recent" | "all";
  series: string | null;
  step: number;
  reveal: boolean;
  manual: ManualGame[];
}

const app = document.getElementById("app") as HTMLElement;
let data: Scout;
let state: AppState;

const emptyManual = (): ManualGame[] => Array.from({ length: 5 }, () => ({ picks: {} }));

function teamById(id: string): Team | undefined {
  return data.teams.find((t) => t.id === id);
}

function defaultOpponent(us: string): string {
  const recent = data.replays.find((r) => r.teams.some((t) => t.id === us));
  const other = recent?.teams.find((t) => t.id !== us)?.id;
  if (other && teamById(other)) return other;
  return data.teams.find((t) => t.id !== us)?.id ?? us;
}

function defaultReplay(us: string, them: string): string | null {
  return data.replays.find((r) => r.teams.some((t) => t.id === us) && r.teams.some((t) => t.id === them))?.series ?? null;
}

function readHash(): AppState {
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const q = new URLSearchParams(query);
  const view = (VIEWS.some((v) => v.id === path) ? path : "scout") as View;
  const us = teamById(q.get("us") ?? "") ? (q.get("us") as string) : data.meta.homeTeam;
  const them = teamById(q.get("team") ?? "") ? (q.get("team") as string) : defaultOpponent(us);
  const seriesParam = q.get("series");
  const series = seriesParam === "none" ? null : seriesParam && data.replays.some((r) => r.series === seriesParam) ? seriesParam : defaultReplay(us, them);
  const replay = data.replays.find((r) => r.series === series);
  const maxStep = replay ? Math.min(replay.games.length, 4) : 4;
  const step = Math.max(0, Math.min(maxStep, Number(q.get("step") ?? (replay ? Math.min(replay.games.length, 4) : 0)) || 0));
  return {
    view,
    us,
    them,
    win: q.get("w") === "all" ? "all" : "recent",
    series,
    step,
    reveal: q.get("reveal") === "1",
    manual: state?.manual ?? emptyManual(),
  };
}

function writeHash(s: AppState): void {
  const q = new URLSearchParams();
  q.set("team", s.them);
  if (s.us !== data.meta.homeTeam) q.set("us", s.us);
  if (s.view === "scout" && s.win === "all") q.set("w", "all");
  if (s.view === "planner") {
    q.set("series", s.series ?? "none");
    q.set("step", String(s.step));
    if (s.reveal) q.set("reveal", "1");
  }
  const next = `#/${s.view}?${q.toString()}`;
  if (location.hash !== next) history.replaceState(null, "", next);
}

function set(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  writeHash(state);
  render();
}

// ------------------------------------------------------------------ shell

function brand(): HTMLElement {
  return h("a", { class: "mark", href: "#/scout" }, "Fearless ", h("span", {}, "Ledger"));
}

function header(): HTMLElement {
  const tabs = h("nav", { class: "tabs", "aria-label": "Main" });
  for (const v of VIEWS) {
    tabs.append(
      h(
        "button",
        { class: "tab", type: "button", "aria-current": state.view === v.id ? "page" : undefined, onclick: () => set({ view: v.id }) },
        v.label,
      ),
    );
  }
  return h(
    "header",
    { class: "top" },
    h("div", { class: "top-inner" }, h("div", { class: "brand" }, brand(), h("div", { class: "tagline" }, "Draft prep for best-of series")), tabs),
  );
}

function controls(): HTMLElement {
  const teamSel = h("select", { id: "team" }) as HTMLSelectElement;
  const byLeague = new Map<string, Team[]>();
  for (const t of data.teams) {
    if (t.id === state.us) continue;
    byLeague.set(t.league, [...(byLeague.get(t.league) ?? []), t]);
  }
  const order = [...byLeague.keys()].sort((a, b) => (a === "LCS" ? -1 : b === "LCS" ? 1 : a.localeCompare(b)));
  for (const league of order) {
    const g = h("optgroup", { label: league });
    for (const t of byLeague.get(league) ?? []) g.append(h("option", { value: t.id, selected: t.id === state.them }, t.name));
    teamSel.append(g);
  }
  teamSel.addEventListener("change", () => {
    const them = teamSel.value;
    const series = defaultReplay(state.us, them);
    const replay = data.replays.find((r) => r.series === series);
    set({ them, series, step: replay ? Math.min(replay.games.length, 4) : 0, reveal: false, manual: emptyManual() });
  });
  const row = h("div", { class: "controls" }, h("div", { class: "field" }, h("label", { for: "team" }, "Opponent"), h("div", { class: "select-wrap" }, teamSel)));
  if (state.view === "scout") {
    const seg = h("div", { class: "seg" });
    for (const [k, label] of [
      ["recent", `Last ${data.meta.lookbackDays} days`],
      ["all", "All games"],
    ] as const) {
      seg.append(h("button", { type: "button", "aria-pressed": String(state.win === k), onclick: () => set({ win: k }) }, label));
    }
    row.append(h("div", { class: "field", role: "group", "aria-labelledby": "window-label" }, h("div", { id: "window-label", class: "field-label" }, "Window"), seg));
  }
  row.append(h("p", { class: "coverage" }, `${data.meta.games.toLocaleString()} games · ${data.meta.series} series · ${fmtDate(data.meta.from)} – ${fmtDate(data.meta.to)}`));
  return row;
}

function footer(): HTMLElement {
  return h(
    "footer",
    { class: "foot" },
    h(
      "div",
      { class: "foot-inner" },
      h("div", {}, "Fearless Ledger · Delvir LLC"),
      h("div", {}, "Match data provided by GRID, for hackathon judging only. Not endorsed by Riot Games, GRID or Cloud9."),
    ),
  );
}

function render(): void {
  hideTip();
  const focused = document.activeElement?.id;
  clear(app);
  const them = teamById(state.them) as Team;
  const us = teamById(state.us) as Team;
  const main = h("main", { id: "main", class: `view-${state.view}` });
  app.append(header(), main, footer());
  if (state.view === "scout") renderScout(main, controls(), them, state.win);
  else if (state.view === "method") renderMethod(main, data);
  else {
    main.append(controls());
    const replay = data.replays.find((r) => r.series === state.series) ?? null;
    const plan: PlanState = {
      us,
      them,
      replay,
      step: replay ? state.step : manualStep(state.manual),
      manual: state.manual,
      reveal: state.reveal,
    };
    renderPlanner(main, data, plan, {
      setStep: (step) => set({ step, reveal: false }),
      setReplay: (series) => {
        const r = data.replays.find((x) => x.series === series);
        set({ series, step: r ? Math.min(r.games.length, 4) : 0, reveal: false });
      },
      setUs: (id) => {
        const them = id === state.them ? defaultOpponent(id) : state.them;
        const series = defaultReplay(id, them);
        const r = data.replays.find((x) => x.series === series);
        set({ us: id, them, series, step: r ? Math.min(r.games.length, 4) : 0, reveal: false, manual: emptyManual() });
      },
      addPick: (game, team, champ) => {
        const manual = state.manual.map((g) => ({ picks: { ...g.picks } }));
        const used = new Set(manual.slice(0, game + 1).flatMap((g) => Object.values(g.picks).flat()));
        if (used.has(champ)) {
          alertInline(`${champ} is already burned in this series.`);
          return;
        }
        manual[game].picks[team] = [...(manual[game].picks[team] ?? []), champ];
        set({ manual });
      },
      removePick: (game, team, champ) => {
        const manual = state.manual.map((g) => ({ picks: { ...g.picks } }));
        manual[game].picks[team] = (manual[game].picks[team] ?? []).filter((c) => c !== champ);
        set({ manual });
      },
      resetManual: () => set({ manual: emptyManual() }),
      toggleReveal: () => set({ reveal: !state.reveal }),
    });
  }
  const list = h("datalist", { id: "champion-list" });
  for (const c of data.champions) list.append(h("option", { value: c }));
  app.append(list);
  if (focused) document.getElementById(focused)?.focus();
}

function alertInline(msg: string): void {
  const el = h("div", { class: "tip toast", role: "status" }, msg);
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

// ------------------------------------------------------------------ states

function stateCard(title: string, body: string, extra?: HTMLElement): void {
  clear(app);
  app.append(
    h(
      "div",
      { class: "state" },
      h("div", { class: "state-card" }, h("div", { class: "mark" }, "Fearless ", h("span", {}, "Ledger")), h("h1", {}, title), h("p", {}, body), extra ?? null),
    ),
  );
}

function gate(wrongCode: boolean): void {
  const input = h("input", { class: "input", type: "password", autocomplete: "off", placeholder: "Access code", "aria-label": "Access code", required: true }) as HTMLInputElement;
  const err = h("p", { class: "err", role: "alert" }, wrongCode ? "That code did not work. Check it and try again." : "");
  const form = h("form", {}, input, h("button", { class: "btn primary", type: "submit" }, "Open board"));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    await boot(input.value.trim());
  });
  const wrap = h("div", {}, form, err);
  stateCard("Judge access", "This demo shows licensed match data, so it is open to hackathon judges only. Enter the access code from the submission's testing notes.", wrap);
  input.focus();
}

async function boot(code?: string): Promise<void> {
  const res: LoadResult = await loadData(code);
  if (res.kind === "locked") return gate(res.wrongCode);
  if (res.kind === "missing") {
    return stateCard("The data is not built yet", "Build it from the hackathon data repository, then reload this page.", h("p", { class: "n" }, "Run: npm run data"));
  }
  if (res.kind === "error") {
    const retry = h("button", { class: "btn", type: "button", onclick: () => boot() }, "Try again");
    return stateCard("Something went wrong", res.message, retry);
  }
  data = res.data;
  state = readHash();
  writeHash(state);
  render();
}

window.addEventListener("hashchange", () => {
  if (!data) return;
  state = readHash();
  render();
});

stateCard("Loading the board", "Reading draft history…");
void boot();
