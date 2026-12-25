"""Stage 1: stream every League of Legends series feed and keep only what the board needs.

For each game: teams, sides, result, patch, the 20 draft actions in order, and each
player's champion plus an inferred role. Output is a gitignored JSON file.

Run with the interpreter in isolated mode, from the repo root:
    python -I pipeline/extract.py --data-dir ../cloud9-data/repo --out data/derived/games.json
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import zstandard

FULL_MARK = '"includesFullState":true'
LEVEL_MARK = "player-completed-increaseLevel"
FEED_MARK = "grid-started-feed"
STATE_MARK = '"seriesState":{'
QUEST_ROLE = {
    "Top Lane Quest": "top",
    "Jungle Quest": "jungle",
    "Mid Lane Quest": "mid",
    "Bot Lane Quest": "bot",
    "Support Quest": "support",
}
BASE_RADIUS = 3000.0  # ignore positions near either fountain
EARLY_LEVELS = 6  # positions at level-ups 2..6 are almost always in lane


def stream_lines(path: Path):
    with zstandard.open(path, "rt", encoding="utf-8") as f:
        yield from f


def _find_player(state: dict, player_id: str):
    for game in state.get("games") or []:
        for team in game.get("teams") or []:
            for p in team.get("players") or []:
                if p.get("id") == player_id:
                    return game.get("id"), p
    return None, None


def _near_base(x: float, y: float) -> bool:
    return (x * x + y * y) ** 0.5 < BASE_RADIUS or ((14800 - x) ** 2 + (14800 - y) ** 2) ** 0.5 < BASE_RADIUS


def scan_series(path: Path) -> dict:
    """Return {sessions: [final_state, ...], early: {game_id: {player_id: [(x, y), ...]}}}."""
    sessions: list[str | None] = []
    early: dict[str, dict[str, list[tuple[float, float]]]] = {}
    level_seen: dict[tuple[str, str], int] = {}
    for line in stream_lines(path):
        if FEED_MARK in line and '"type":"grid-started-feed"' in line:
            sessions.append(None)
        if FULL_MARK in line and STATE_MARK in line:
            if not sessions:
                sessions.append(None)
            sessions[-1] = line
        if LEVEL_MARK in line:
            env = json.loads(line)
            for e in env["events"]:
                if e["type"] != LEVEL_MARK:
                    continue
                pid: str | None = (e.get("actor") or {}).get("id")
                if not pid:
                    continue
                gid, player = _find_player(e.get("seriesState") or {}, pid)
                if not gid or not player or not player.get("position"):
                    continue
                k = (gid, pid)
                level_seen[k] = level_seen.get(k, 0) + 1
                if level_seen[k] > EARLY_LEVELS - 1:
                    continue
                x, y = player["position"]["x"], player["position"]["y"]
                if not _near_base(x, y):
                    early.setdefault(gid, {}).setdefault(pid, []).append((x, y))
    finals = [json.loads(raw) for raw in sessions if raw]
    states = []
    for env in finals:
        st = None
        for e in env["events"]:
            if e.get("includesFullState") and e.get("seriesState"):
                st = e["seriesState"]
        if st:
            states.append(st)
    return {"states": states, "early": early}


def _count(player: dict, unit: str) -> int:
    for u in player.get("unitKills") or []:
        if u.get("unitName") == unit:
            return int(u.get("count") or 0)
    return 0


def infer_roles(players: list[dict], early: dict[str, list[tuple[float, float]]]) -> dict[str, str]:
    """Assign top/jungle/mid/bot/support to the five players of one team in one game."""
    roles: dict[str, str] = {}
    for p in players:
        for item in (p.get("inventory") or {}).get("items") or []:
            r = QUEST_ROLE.get(item.get("name"))
            if r:
                roles[p["id"]] = r
    if len(roles) >= 4 and len(set(roles.values())) == len(roles):
        missing = [r for r in QUEST_ROLE.values() if r not in roles.values()]
        rest = [p["id"] for p in players if p["id"] not in roles]
        if len(missing) == 1 and len(rest) == 1:
            roles[rest[0]] = missing[0]
            return roles
        if len(roles) == 5:
            return roles
    roles = {}
    pool = list(players)
    jungler = max(pool, key=lambda p: _count(p, "neutralMinion"))
    roles[jungler["id"]] = "jungle"
    pool.remove(jungler)
    support = min(pool, key=lambda p: _count(p, "minion"))
    roles[support["id"]] = "support"
    pool.remove(support)

    def lane_axis(p: dict) -> float:
        pts = early.get(p["id"]) or []
        if not pts:
            return 0.0
        return sum(y - x for x, y in pts) / len(pts)

    pool.sort(key=lane_axis)
    roles[pool[0]["id"]] = "bot"
    roles[pool[-1]["id"]] = "top"
    roles[pool[1]["id"]] = "mid"
    return roles


def extract_series(args: tuple[str, str, dict]) -> list[dict]:
    path, series_id, info = args
    scan = scan_series(Path(path))
    games_out = []
    for session_idx, state in enumerate(scan["states"], start=1):
        for g in state.get("games") or []:
            teams = g.get("teams") or []
            draft = g.get("draftActions") or []
            if len(teams) != 2 or not g.get("finished") or not any(t.get("won") for t in teams):
                continue
            team_out = []
            for t in teams:
                players = t.get("players") or []
                # a sixth listed player without a champion did not play; roles come from the five who did
                lineup = players if len(players) == 5 else [p for p in players if (p.get("character") or {}).get("name")]
                roles = infer_roles(lineup, scan["early"].get(g["id"], {})) if len(lineup) == 5 else {}
                team_out.append(
                    {
                        "id": t["id"],
                        "name": t.get("name"),
                        "side": t.get("side"),
                        "won": bool(t.get("won")),
                        "players": [
                            {
                                "id": p["id"],
                                "name": p.get("name"),
                                "champ": (p.get("character") or {}).get("name"),
                                "role": roles.get(p["id"]),
                            }
                            for p in players
                        ],
                    }
                )
            actions: list[dict] = sorted(
                [
                    {
                        "seq": int(a.get("sequenceNumber") or 0),
                        "type": a.get("type"),
                        "team": (a.get("drafter") or {}).get("id"),
                        "champ": (a.get("draftable") or {}).get("name"),
                    }
                    for a in draft
                ],
                key=lambda act: act["seq"],
            )
            games_out.append(
                {
                    "series": series_id,
                    "session": session_idx,
                    "valid": bool(state.get("valid", True)),
                    "game": g["id"],
                    "number": int(g.get("sequenceNumber") or 0),
                    "patch": (g.get("titleVersion") or {}).get("name"),
                    "started": g.get("startedAt"),
                    "event": info["event"],
                    "stage": info["stage"],
                    "scheduled": info["scheduled_start"],
                    "teams": team_out,
                    "draft": actions,
                }
            )
    return games_out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=os.environ.get("STL_DATA_DIR", "../cloud9-data/repo"))
    ap.add_argument("--out", default="data/derived/games.json")
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    a = ap.parse_args()
    data = Path(a.data_dir).expanduser().resolve()
    index = data / "lol" / "series.csv"
    if not index.exists():
        print(f"Data index not found: {index}. Set --data-dir to your clone of the starter repo.", file=sys.stderr)
        return 2
    with index.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    jobs = [(str(data / r["file"]), r["series_id"], r) for r in rows if (data / r["file"]).exists()]
    print(f"series in index: {len(rows)}; feeds present: {len(jobs)}")
    games: list[dict] = []
    with ProcessPoolExecutor(max_workers=a.workers) as ex:
        for i, out in enumerate(ex.map(extract_series, jobs, chunksize=4), start=1):
            games.extend(out)
            if i % 100 == 0:
                print(f"  {i}/{len(jobs)} series")
    games.sort(key=lambda g: (g["started"] or g["scheduled"], g["number"]))
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"feeds": len(jobs), "games": games}), encoding="utf-8")
    print(f"games written: {len(games)} -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
