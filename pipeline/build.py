"""Stage 2: turn extracted games into the aggregate file the board reads.

The output holds counts and rates per team and player, plus the draft order of
Cloud9 Kia's multi-game series for the replay feature. It is gitignored.

    python -I pipeline/build.py --games data/derived/games.json --out data/derived/scout.json
"""
from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME_TEAM = "47351"  # Cloud9 Kia
ROLES = ["top", "jungle", "mid", "bot", "support"]
COMFORT_MIN = 3  # games on a champion before it counts as a comfort pick
CANDIDATE_MIN = 2  # games on a champion before it can be a suggested ban
LOOKBACK_DAYS = 180  # player pools: the 180 days before the series
META_DAYS = 60  # league pick rates: the 60 days before the series
META_WEIGHT = 2.0  # picked on 2025 series from {0, 0.5, 1, 2}; 2026 held out
META_TOP = 40
TOP_N = 12
MIN_TEAM_GAMES = 4


# ---------------------------------------------------------------- shared model
# The board (web/src/model.ts) implements the same three functions. Tests on both
# sides use the same fixture, so the two stay in step.

def remaining_pool(pool: dict[str, list[int]], burned: set[str]) -> list[tuple[str, int, int]]:
    """Champions a player can still pick, most played first. pool: champ -> [games, wins]."""
    rows = [(c, g, w) for c, (g, w) in pool.items() if c not in burned]
    rows.sort(key=lambda r: (-r[1], -r[2], r[0]))
    return rows


def depth(pool: dict[str, list[int]], burned: set[str]) -> int:
    return sum(1 for _, g, _ in remaining_pool(pool, burned) if g >= COMFORT_MIN)


def ban_scores(players: list[dict], burned: set[str], meta: dict[str, float] | None = None) -> list[dict]:
    """Rank champions to ban next game. players: [{name, pool}]; meta: champ -> league pick rate.

    score(c) = sum over players of share(p, c) * urgency(p) * form(p, c) + META_WEIGHT * meta(c)
      share   = games on c / all games of p in the window
      urgency = 1 + 2 / (1 + comfort picks p still has)
      form    = 0.75 + 0.5 * (wins + 1) / (games + 2)
      meta    = share of recent pro games where c was picked (any team)
    Burned champions are never suggested: under Fearless they cannot be picked.
    """
    acc: dict[str, dict] = {}
    for p in players:
        pool = p["pool"]
        total = sum(g for g, _ in pool.values())
        if not total:
            continue
        urgency = 1 + 2 / (1 + depth(pool, burned))
        for c, g, w in remaining_pool(pool, burned):
            if g < CANDIDATE_MIN:
                continue
            s = (g / total) * urgency * (0.75 + 0.5 * (w + 1) / (g + 2))
            row = acc.setdefault(c, {"champ": c, "score": 0.0, "by": [], "meta": 0.0})
            row["score"] += s
            row["by"].append({"player": p["name"], "games": g, "wins": w, "of": total})
    for c, rate in (meta or {}).items():
        if c in burned:
            continue
        row = acc.setdefault(c, {"champ": c, "score": 0.0, "by": [], "meta": 0.0})
        row["score"] += META_WEIGHT * rate
        row["meta"] = rate
    out = sorted(acc.values(), key=lambda r: (-r["score"], r["champ"]))
    for r in out:
        r["score"] = round(r["score"], 4)
        r["by"].sort(key=lambda b: -b["games"])
    return out


# ---------------------------------------------------------------- helpers

def ts(g: dict) -> datetime:
    return datetime.fromisoformat((g["started"] or g["scheduled"]).replace("Z", "+00:00"))


def league_of(event: str) -> str:
    return event.split(" - ")[0]


def top(counter: Counter, wins: Counter | None = None, n: int = TOP_N) -> list:
    rows = sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))[:n]
    return [[c, k, wins[c]] if wins is not None else [c, k] for c, k in rows]


class History:
    """Per-player game log for pools over any date range."""

    def __init__(self, games: list[dict]):
        self.log: dict[str, list[tuple[datetime, str, bool, str]]] = defaultdict(list)
        self.names: dict[str, str] = {}
        self.roles: dict[str, Counter] = defaultdict(Counter)
        for g in games:
            when = ts(g)
            for t in g["teams"]:
                for p in t["players"]:
                    if not p["champ"]:
                        continue
                    self.log[p["id"]].append((when, p["champ"], t["won"], t["id"]))
                    self.names[p["id"]] = p["name"]
                    if p["role"]:
                        self.roles[p["id"]][p["role"]] += 1

    def pool(self, pid: str, start: datetime | None, end: datetime | None) -> dict[str, list[int]]:
        out: dict[str, list[int]] = {}
        for when, champ, won, _ in self.log.get(pid, []):
            if (start and when < start) or (end and when >= end):
                continue
            row = out.setdefault(champ, [0, 0])
            row[0] += 1
            row[1] += int(won)
        return out

    def role(self, pid: str) -> str | None:
        c = self.roles.get(pid)
        return c.most_common(1)[0][0] if c else None


def series_groups(games: list[dict]) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = defaultdict(list)
    for g in games:
        out[g["series"]].append(g)
    for gs in out.values():
        gs.sort(key=lambda g: g["number"])
    return out


def picks_of(g: dict, team: str | None = None) -> list[dict]:
    return [a for a in g["draft"] if a["type"] == "pick" and (team is None or a["team"] == team)]


def bans_of(g: dict, team: str | None = None) -> list[dict]:
    return [a for a in g["draft"] if a["type"] == "ban" and (team is None or a["team"] == team)]


# ---------------------------------------------------------------- team report

def team_window(team_id: str, games: list[dict], hist: History, start: datetime | None, label: str) -> dict | None:
    mine = [g for g in games if any(t["id"] == team_id for t in g["teams"]) and (not start or ts(g) >= start)]
    if not mine:
        return None
    series = series_groups(mine)
    res = Counter()
    first_pick_blue, first_pick_blue_w = Counter(), Counter()
    red_open, red_open_w = Counter(), Counter()
    p1_bans = {"blue": Counter(), "red": Counter()}
    bans_all, bans_against = Counter(), Counter()
    picked, banned = Counter(), Counter()
    pick_round = defaultdict(list)
    by_game = {"1": Counter(), "2": Counter(), "3+": Counter()}
    by_game_n = Counter()
    for g in mine:
        me = next(t for t in g["teams"] if t["id"] == team_id)
        side = me["side"]
        res["games"] += 1
        res["wins"] += int(me["won"])
        res[f"{side}_games"] += 1
        res[f"{side}_wins"] += int(me["won"])
        my_picks = picks_of(g, team_id)
        my_bans = bans_of(g, team_id)
        their_bans = [a for a in bans_of(g) if a["team"] != team_id]
        if my_picks:
            if side == "blue":
                first_pick_blue[my_picks[0]["champ"]] += 1
                first_pick_blue_w[my_picks[0]["champ"]] += int(me["won"])
            else:
                for a in my_picks[:2]:
                    red_open[a["champ"]] += 1
                    red_open_w[a["champ"]] += int(me["won"])
        for a in my_bans[:3]:
            p1_bans[side][a["champ"]] += 1
        for a in my_bans:
            bans_all[a["champ"]] += 1
            banned[a["champ"]] += 1
        for a in their_bans:
            bans_against[a["champ"]] += 1
        for i, a in enumerate(my_picks, start=1):
            picked[a["champ"]] += 1
            pick_round[a["champ"]].append(i)
        bucket = "1" if g["number"] == 1 else "2" if g["number"] == 2 else "3+"
        by_game_n[bucket] += 1
        for a in my_picks:
            by_game[bucket][a["champ"]] += 1

    # Fearless depth: distinct champions each player used across series of 3+ games
    long_series = [gs for gs in series.values() if len(gs) >= 3]

    # current roster = the five players of the team's latest game
    last = mine[-1]
    roster_ids = [p["id"] for p in next(t for t in last["teams"] if t["id"] == team_id)["players"]]
    end = None
    roster = []
    for pid in roster_ids:
        pool = hist.pool(pid, start, end)
        team_games = sum(
            1 for g in mine for t in g["teams"] if t["id"] == team_id for p in t["players"] if p["id"] == pid)
        rows = remaining_pool(pool, set())
        roster.append(
            {
                "id": pid,
                "name": hist.names.get(pid, pid),
                "role": hist.role(pid),
                "teamGames": team_games,
                "games": sum(g for _, g, _ in rows),
                "pool": [[c, g, w] for c, g, w in rows],
                "comfort": sum(1 for _, g, _ in rows if g >= COMFORT_MIN),
            }
        )
    roster.sort(key=lambda r: ROLES.index(r["role"]) if r["role"] in ROLES else 9)

    presence = []
    for c in set(picked) | set(banned):
        presence.append(
            {
                "champ": c,
                "picked": picked[c],
                "banned": banned[c],
                "presence": round((picked[c] + banned[c]) / res["games"], 3),
                "avgRound": round(sum(pick_round[c]) / len(pick_round[c]), 2) if pick_round[c] else None,
            }
        )
    presence.sort(key=lambda r: (-r["presence"], r["champ"]))

    # saved for later: picked in game 3+ far more than in game 1 (rates per game in bucket)
    saved, openers = [], []
    n1, nl = by_game_n["1"], by_game_n["3+"]
    if n1 and nl:
        for c in set(by_game["1"]) | set(by_game["3+"]):
            r1, rl = by_game["1"][c] / n1, by_game["3+"][c] / nl
            if by_game["3+"][c] >= 2 and rl > r1:
                saved.append([c, by_game["1"][c], by_game["3+"][c], round(rl - r1, 3)])
            if by_game["1"][c] >= 2 and r1 > rl:
                openers.append([c, by_game["1"][c], by_game["3+"][c], round(r1 - rl, 3)])
    saved.sort(key=lambda r: (-r[3], r[0]))
    openers.sort(key=lambda r: (-r[3], r[0]))

    dates = [ts(g) for g in mine]
    return {
        "label": label,
        "from": min(dates).date().isoformat(),
        "to": max(dates).date().isoformat(),
        "games": res["games"],
        "wins": res["wins"],
        "series": len(series),
        "longSeries": len(long_series),
        "blue": [res["blue_games"], res["blue_wins"]],
        "red": [res["red_games"], res["red_wins"]],
        "patches": sorted({g["patch"] for g in mine if g["patch"]}, key=lambda p: [int(x) for x in p.split(".")]),
        "firstPickBlue": {"n": res["blue_games"], "top": top(first_pick_blue, first_pick_blue_w, 8)},
        "redOpeners": {"n": res["red_games"], "top": top(red_open, red_open_w, 8)},
        "phase1Bans": {
            "blue": {"n": res["blue_games"], "top": top(p1_bans["blue"], None, 8)},
            "red": {"n": res["red_games"], "top": top(p1_bans["red"], None, 8)},
        },
        "bansAgainst": {"n": res["games"], "top": top(bans_against, None, 8)},
        "byGame": {k: {"n": by_game_n[k], "top": top(v, None, 8)} for k, v in by_game.items()},
        "openers": openers[:8],
        "saved": saved[:8],
        "presence": presence[:15],
        "roster": roster,
    }


# ---------------------------------------------------------------- backtest

class Meta:
    """League-wide pick rate per champion over a trailing window."""

    def __init__(self, games: list[dict]):
        self.rows = [(ts(g), {a["champ"] for a in picks_of(g)}) for g in games]

    def before(self, t0: datetime, days: int = META_DAYS) -> tuple[dict[str, float], int]:
        start = t0 - timedelta(days=days)
        c, n = Counter(), 0
        for when, champs in self.rows:
            if start <= when < t0:
                n += 1
                c.update(champs)
        if not n:
            return {}, 0
        ranked = sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))[:META_TOP]  # name breaks ties: stable across runs
        return {k: round(v / n, 4) for k, v in ranked}, n


def backtest(games: list[dict], hist: History, meta: Meta) -> dict:
    """Replay every multi-game series using only what was known before it started.

    Weights were chosen on 2025 series; 2026 series are reported separately as a holdout.
    """
    hits: dict[str, Counter] = {"2025": Counter(), "2026": Counter()}
    for sid, gs in series_groups(games).items():
        if len(gs) < 2:
            continue
        t0 = ts(gs[0])
        h = hits.setdefault(str(t0.year), Counter())
        start = t0 - timedelta(days=LOOKBACK_DAYS)
        rates, _ = meta.before(t0)
        burned: set[str] = set()
        for g in gs:
            if g["number"] >= 2:
                for t in g["teams"]:
                    players = [{"name": p["name"], "pool": hist.pool(p["id"], start, t0), "champ": p["champ"]} for p in
                               t["players"]]
                    actual: set[str] = {p["champ"] for p in t["players"]}
                    for p in players:
                        if not p["pool"]:
                            continue
                        h["player_n"] += 1
                        aware = [c for c, _, _ in remaining_pool(p["pool"], burned)][:3]
                        naive = [c for c, _, _ in remaining_pool(p["pool"], set())][:3]
                        h["player_aware"] += int(p["champ"] in aware)
                        h["player_naive"] += int(p["champ"] in naive)
                    model = {r["champ"] for r in ban_scores(players, burned, rates)[:5]}
                    comfort = {r["champ"] for r in ban_scores(players, burned)[:5]}
                    popular = set([c for c in rates if c not in burned][:5])
                    h["team_n"] += 1
                    h["ban_model"] += int(bool(actual & model))
                    h["ban_comfort"] += int(bool(actual & comfort))
                    h["ban_popular"] += int(bool(actual & popular))
            burned |= {a["champ"] for a in picks_of(g)}

    def summary(h: Counter) -> dict:
        pn, tn = h["player_n"] or 1, h["team_n"] or 1
        return {
            "playerPicks": h["player_n"],
            "teamGames": h["team_n"],
            "top3Aware": round(h["player_aware"] / pn, 3),
            "top3Naive": round(h["player_naive"] / pn, 3),
            "ban5Model": round(h["ban_model"] / tn, 3),
            "ban5Comfort": round(h["ban_comfort"] / tn, 3),
            "ban5Popular": round(h["ban_popular"] / tn, 3),
        }

    return {"tuned": summary(hits["2025"]), "holdout": summary(hits["2026"])}


# ---------------------------------------------------------------- replays

def replays(games: list[dict], hist: History, meta: Meta) -> list[dict]:
    out = []
    for sid, gs in series_groups(games).items():
        if len(gs) < 2 or not any(t["id"] == HOME_TEAM for t in gs[0]["teams"]):
            continue
        t0 = ts(gs[0])
        start = t0 - timedelta(days=LOOKBACK_DAYS)
        rates, meta_n = meta.before(t0)
        as_of = {}
        for t in gs[0]["teams"]:
            as_of[t["id"]] = [
                {
                    "id": p["id"],
                    "name": p["name"],
                    "role": hist.role(p["id"]),
                    "pool": [[c, g, w] for c, g, w in remaining_pool(hist.pool(p["id"], start, t0), set())],
                }
                for p in t["players"]
            ]
            as_of[t["id"]].sort(key=lambda r: ROLES.index(r["role"]) if r["role"] in ROLES else 9)
        out.append(
            {
                "series": sid,
                "event": gs[0]["event"],
                "stage": gs[0]["stage"],
                "date": t0.date().isoformat(),
                "teams": [{"id": t["id"], "name": t["name"]} for t in gs[0]["teams"]],
                "poolsFrom": start.date().isoformat(),
                "asOf": as_of,
                "meta": {"games": meta_n, "rates": rates},
                "games": [
                    {
                        "number": g["number"],
                        "patch": g["patch"],
                        "sides": {t["side"]: t["id"] for t in g["teams"]},
                        "winner": next(t["id"] for t in g["teams"] if t["won"]),
                        "draft": [[a["seq"], a["type"], a["team"], a["champ"]] for a in g["draft"]],
                        "players": {t["id"]: [[p["name"], p["champ"]] for p in t["players"]] for t in g["teams"]},
                    }
                    for g in gs
                ],
            }
        )
    out.sort(key=lambda r: r["date"], reverse=True)
    return out


# ---------------------------------------------------------------- main

def fearless_check(games: list[dict]) -> dict:
    multi = repeated = 0
    for gs in series_groups(games).values():
        if len(gs) < 2:
            continue
        multi += 1
        seen: set[str] = set()
        for g in gs:
            p = {a["champ"] for a in picks_of(g)}
            if p & seen:
                repeated += 1
                break
            seen |= p
    return {"multiGameSeries": multi, "seriesWithRepeatPick": repeated}


def build(games: list[dict]) -> dict:
    games = [g for g in games if len(g["draft"]) >= 18]
    hist = History(games)
    meta = Meta(games)
    teams = {}
    for g in games:
        for t in g["teams"]:
            prev = teams.get(t["id"], {})
            league = league_of(g["event"])
            if "Cross-Conference" in league and prev.get("league"):
                league = prev["league"]
            teams[t["id"]] = {"id": t["id"], "name": t["name"], "league": league, "last": ts(g)}
    names = {tid: info["name"] for tid, info in teams.items()}
    team_out = []
    for tid, info in teams.items():
        recent_start = info["last"] - timedelta(days=LOOKBACK_DAYS)
        season = team_window(tid, games, hist, recent_start, f"Last {LOOKBACK_DAYS} days")
        everything = team_window(tid, games, hist, None, "All games")
        if not season or season["games"] < MIN_TEAM_GAMES:
            continue
        rates, meta_n = meta.before(info["last"] + timedelta(seconds=1))
        team_out.append(
            {
                "id": tid,
                "name": info["name"],
                "league": info["league"],
                "lastPlayed": info["last"].date().isoformat(),
                "windows": {"recent": season, "all": everything},
                "meta": {"games": meta_n, "rates": rates},
            }
        )
    team_out.sort(key=lambda t: (t["league"], t["name"].lower()))
    dates = [ts(g) for g in games]
    return {
        "meta": {
            "built": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
            "games": len(games),
            "series": len(series_groups(games)),
            "from": min(dates).date().isoformat(),
            "to": max(dates).date().isoformat(),
            "leagues": sorted({league_of(g["event"]) for g in games}),
            "comfortMin": COMFORT_MIN,
            "candidateMin": CANDIDATE_MIN,
            "lookbackDays": LOOKBACK_DAYS,
            "metaDays": META_DAYS,
            "metaWeight": META_WEIGHT,
            "homeTeam": HOME_TEAM,
            "fearless": fearless_check(games),
            "backtest": backtest(games, hist, meta),
        },
        "champions": sorted({p["champ"] for g in games for t in g["teams"] for p in t["players"] if p["champ"]}
                            | {a["champ"] for g in games for a in g["draft"] if a["champ"]}),
        "teams": team_out,
        "replays": [dict(r, teams=[dict(t, name=names.get(t["id"], t["name"])) for t in r["teams"]]) for r in
                    replays(games, hist, meta)],
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", default="data/derived/games.json")
    ap.add_argument("--out", default="data/derived/scout.json")
    a = ap.parse_args()
    games = json.loads(Path(a.games).read_text(encoding="utf-8"))["games"]
    out = build(games)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    m = out["meta"]
    print(f"teams {len(out['teams'])}, replays {len(out['replays'])}, games {m['games']}, series {m['series']}")
    print("fearless", m["fearless"])
    print("backtest", m["backtest"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
