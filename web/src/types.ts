export type PoolRow = [champ: string, games: number, wins: number];
export type Top = { n: number; top: [string, number, number?][] };

export interface RosterPlayer {
  id: string;
  name: string;
  role: string | null;
  teamGames?: number;
  games?: number;
  pool: PoolRow[];
  comfort?: number;
}

export interface TeamWindow {
  label: string;
  from: string;
  to: string;
  games: number;
  wins: number;
  series: number;
  longSeries: number;
  blue: [number, number];
  red: [number, number];
  patches: string[];
  /** Pick 1, over games where this team made the first pick of the draft (either side). */
  firstPick: Top;
  /** Picks 2–3, over games where the other team made the first pick. */
  secondPick: Top;
  phase1Bans: { blue: Top; red: Top };
  bansAgainst: Top;
  byGame: Record<"1" | "2" | "3+", Top>;
  openers: [string, number, number, number][];
  saved: [string, number, number, number][];
  presence: { champ: string; picked: number; banned: number; presence: number; avgRound: number | null }[];
  roster: RosterPlayer[];
}

export interface MetaRates {
  games: number;
  rates: Record<string, number>;
}

export interface Team {
  id: string;
  name: string;
  league: string;
  lastPlayed: string;
  windows: { recent: TeamWindow; all: TeamWindow | null };
  meta: MetaRates;
}

export type DraftAction = [seq: number, type: "pick" | "ban", team: string, champ: string];

export interface ReplayGame {
  number: number;
  patch: string | null;
  sides: Record<string, string>;
  winner: string;
  draft: DraftAction[];
  players: Record<string, [string, string][]>;
}

export interface Replay {
  series: string;
  event: string;
  stage: string;
  date: string;
  teams: { id: string; name: string }[];
  poolsFrom: string;
  asOf: Record<string, RosterPlayer[]>;
  meta: MetaRates;
  games: ReplayGame[];
}

export interface Backtest {
  playerPicks: number;
  teamGames: number;
  top3Aware: number;
  top3Naive: number;
  ban5Model: number;
  ban5Comfort: number;
  ban5Popular: number;
}

/** What the backtest's player check counts, and the words shown for it. Built by the pipeline. */
export interface PickCheck {
  top: number;
  minGames: number;
  label: string;
}

export interface Scout {
  meta: {
    built: string;
    games: number;
    series: number;
    from: string;
    to: string;
    leagues: string[];
    comfortMin: number;
    candidateMin: number;
    lookbackDays: number;
    metaDays: number;
    metaWeight: number;
    homeTeam: string;
    coverage: { fullDraft: number; conflicting: number };
    /** Per year: [games where blue side made pick 1, games]. */
    firstPickBlue: Record<string, [number, number]>;
    pickCheck: PickCheck;
    fearless: { multiGameSeries: number; seriesWithRepeatPick: number };
    backtest: { tuned: Backtest; holdout: Backtest };
  };
  champions: string[];
  teams: Team[];
  replays: Replay[];
}
