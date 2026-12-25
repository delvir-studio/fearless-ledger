"""Synthetic tests for the pipeline's aggregation and replay checks."""
import importlib.util
import unittest
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("build", ROOT / "build.py")
assert spec is not None and spec.loader is not None
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def player(pid, champ, role="top"):
    return {"id": pid, "name": pid, "role": role, "champ": champ}


def game(series, number, started, a_players=(), b_players=(), draft=(), side="blue", won=True, patch="1.2"):
    return {
        "series": series,
        "number": number,
        "started": started,
        "scheduled": None,
        "patch": patch,
        "teams": [
            {"id": "a", "side": side, "won": won, "players": list(a_players)},
            {"id": "b", "side": "red" if side == "blue" else "blue", "won": not won,
             "players": list(b_players)},
        ],
        "draft": [{"seq": i, "type": kind, "team": team, "champ": champ}
                  for i, (kind, team, champ) in enumerate(draft)],
    }


class HelpersTest(unittest.TestCase):
    def test_series_groups_sort_without_reordering_input(self):
        games = [game("s1", 3, "2025-01-03T00:00:00Z"),
                 game("s2", 1, "2025-01-01T00:00:00Z"),
                 game("s1", 1, "2025-01-01T00:00:00Z"),
                 game("s1", 2, "2025-01-02T00:00:00Z")]
        groups = build.series_groups(games)
        self.assertEqual([g["number"] for g in groups["s1"]], [1, 2, 3])
        self.assertEqual(groups["s2"], [games[1]])
        self.assertEqual([g["number"] for g in games], [3, 1, 1, 2])
        self.assertEqual(build.series_groups([]), {})

    def test_picks_and_bans_filter_team_and_preserve_draft_order(self):
        g = game("s", 1, "2025-01-01T00:00:00Z", draft=[
            ("ban", "a", "X"), ("pick", "b", "B"), ("pick", "a", "A"),
            ("ban", "b", "Y"), ("pick", "a", "C"), ("other", "a", "Z"),
        ])
        self.assertEqual([a["champ"] for a in build.picks_of(g)], ["B", "A", "C"])
        self.assertEqual([a["champ"] for a in build.picks_of(g, "a")], ["A", "C"])
        self.assertEqual([a["champ"] for a in build.bans_of(g)], ["X", "Y"])
        self.assertEqual([a["champ"] for a in build.bans_of(g, "b")], ["Y"])
        self.assertEqual(build.picks_of(g, "missing"), [])
        self.assertEqual(build.bans_of(g, "missing"), [])

    def test_timestamp_league_and_top(self):
        g = game("s", 1, "2025-02-01T12:30:00Z")
        g["scheduled"] = "2025-02-02T00:00:00Z"
        self.assertEqual(build.ts(g), datetime(2025, 2, 1, 12, 30, tzinfo=timezone.utc))
        g["started"] = None
        self.assertEqual(build.ts(g), datetime(2025, 2, 2, tzinfo=timezone.utc))
        self.assertEqual(build.league_of("League - Stage - Round"), "League")
        self.assertEqual(build.league_of("League"), "League")
        counts = Counter({"B": 2, "A": 2, "C": 1})
        self.assertEqual(build.top(counts, n=2), [["A", 2], ["B", 2]])
        self.assertEqual(build.top(counts, Counter({"B": 1})), [["A", 2, 0], ["B", 2, 1], ["C", 1, 0]])


class TeamWindowTest(unittest.TestCase):
    def test_window_aggregates_drafts_roster_and_game_buckets(self):
        specs = [
            ("s1", 1, "blue", True, ["Opener", "B"], ["X", "Y", "Z", "Fourth"], "O", "1.10"),
            ("s1", 2, "red", False, ["C", "D"], ["X", "R"], "Q", "1.2"),
            ("s1", 3, "blue", True, ["Saved", "E"], ["Y"], "O", "1.2"),
            ("s2", 1, "blue", False, ["Opener", "B"], ["X"], "O", "1.10"),
            ("s2", 2, "red", True, ["D", "C"], ["R"], "Q", "1.2"),
            ("s2", 3, "red", True, ["Saved", "F"], ["X"], "O", "1.10"),
        ]
        games = [game("old", 1, "2024-12-31T23:59:59Z", [player("p", "Old")])]
        for day, (series, number, side, won, picks, bans, their_ban, patch) in enumerate(specs, 1):
            opening = [] if side == "blue" else [("pick", "b", "Theirs")]  # b makes pick 1 in the red games
            draft = (opening + [("pick", "a", c) for c in picks] + [("ban", "a", c) for c in bans]
                     + [("ban", "b", their_ban)])
            games.append(game(series, number, f"2025-01-0{day}T00:00:00Z", [player("p", picks[0])],
                              [player("q", "Opponent")], draft, side, won, patch))
        start = datetime(2025, 1, 1, tzinfo=timezone.utc)
        result = build.team_window("a", games, build.History(games), start, "Recent")
        self.assertEqual({k: result[k] for k in ("label", "from", "to", "games", "wins", "series", "longSeries")},
                         {"label": "Recent", "from": "2025-01-01", "to": "2025-01-06", "games": 6,
                          "wins": 4, "series": 2, "longSeries": 2})
        self.assertEqual(result["blue"], [3, 2])
        self.assertEqual(result["red"], [3, 2])
        self.assertEqual(result["patches"], ["1.2", "1.10"])
        self.assertEqual(result["firstPick"], {"n": 3, "top": [["Opener", 2, 1], ["Saved", 1, 1]]})
        self.assertEqual(result["secondPick"], {"n": 3, "top": [["C", 2, 1], ["D", 2, 1],
                                                                    ["F", 1, 1], ["Saved", 1, 1]]})
        self.assertEqual(result["phase1Bans"]["blue"], {"n": 3, "top": [["X", 2], ["Y", 2], ["Z", 1]]})
        self.assertEqual(result["phase1Bans"]["red"], {"n": 3, "top": [["R", 2], ["X", 2]]})
        self.assertEqual(result["bansAgainst"], {"n": 6, "top": [["O", 4], ["Q", 2]]})
        self.assertEqual(result["byGame"], {
            "1": {"n": 2, "top": [["B", 2], ["Opener", 2]]},
            "2": {"n": 2, "top": [["C", 2], ["D", 2]]},
            "3+": {"n": 2, "top": [["Saved", 2], ["E", 1], ["F", 1]]},
        })
        self.assertEqual(result["openers"], [["B", 2, 0, 1.0], ["Opener", 2, 0, 1.0]])
        self.assertEqual(result["saved"], [["Saved", 0, 2, 1.0]])
        presence = {row["champ"]: row for row in result["presence"]}
        self.assertEqual(presence["X"], {"champ": "X", "picked": 0, "banned": 4,
                                         "presence": 0.667, "avgRound": None})
        self.assertEqual(presence["C"], {"champ": "C", "picked": 2, "banned": 0,
                                         "presence": 0.333, "avgRound": 1.5})
        self.assertEqual(presence["Fourth"]["banned"], 1)
        self.assertEqual(result["roster"], [{"id": "p", "name": "p", "role": "top", "teamGames": 6,
                                              "games": 6, "pool": [["Saved", 2, 2], ["Opener", 2, 1],
                                                                   ["D", 1, 1], ["C", 1, 0]], "comfort": 0}])

    def test_missing_team_or_games_before_start(self):
        g = game("s", 1, "2025-01-01T00:00:00Z")
        hist = build.History([g])
        self.assertIsNone(build.team_window("missing", [g], hist, None, "All"))
        self.assertIsNone(build.team_window("a", [g], hist, datetime(2025, 1, 2, tzinfo=timezone.utc), "Recent"))


class BacktestTest(unittest.TestCase):
    def test_pre_series_history_burned_picks_and_year_splits(self):
        history, series = [], []
        for year in (2025, 2026):
            pid = f"p{year}"
            for day, champ in enumerate(["A", "A", "A", "B", "B", "C", "C", "D", "D"], 1):
                history.append(game(f"history-{year}-{day}", 1, f"{year}-01-0{day}T00:00:00Z",
                                    [player(pid, champ)], draft=[("pick", "a", champ)]))
            series.extend([
                game(f"series-{year}", 1, f"{year}-02-01T00:00:00Z", [player(pid, "A")],
                     [player(f"new{year}", "C")], [("pick", "a", "A"), ("pick", "b", "B"),
                                                    ("pick", "b", "C")]),
                game(f"series-{year}", 2, f"{year}-02-02T00:00:00Z", [player(pid, "D")],
                     [player(f"new{year}", "X")], [("pick", "a", "D"), ("pick", "b", "X")]),
            ])
        all_games = history + series
        result = build.backtest(all_games, build.History(all_games), build.Meta(all_games))
        expected = {"playerPicks": 1, "teamGames": 2, "top3Aware": 1.0, "top3Naive": 0.0,
                    "ban5Model": 0.5, "ban5Comfort": 0.5, "ban5Popular": 0.5}
        self.assertEqual(result, {"tuned": expected, "holdout": expected})

    def test_burns_accumulate_across_three_games(self):
        history = []
        for day, champ in enumerate(["A"] * 3 + ["B"] * 3 + ["C"] * 3 + ["D"] * 2 + ["E"] * 2, 1):
            history.append(game(f"history-{day}", 1, f"2025-01-{day:02d}T00:00:00Z",
                                [player("p", champ)], draft=[("pick", "a", champ)]))
        series = [
            game("series", 1, "2025-02-01T00:00:00Z", [player("p", "A")],
                 draft=[("pick", "a", "A"), ("pick", "b", "B")]),
            game("series", 2, "2025-02-02T00:00:00Z", [player("p", "C")], draft=[("pick", "a", "C")]),
            game("series", 3, "2025-02-03T00:00:00Z", [player("p", "E")], draft=[("pick", "a", "E")]),
        ]
        games = history + series
        result = build.backtest(games, build.History(games), build.Meta(games))
        self.assertEqual(result["tuned"], {"playerPicks": 2, "teamGames": 4, "top3Aware": 1.0,
                                           "top3Naive": 0.5, "ban5Model": 0.5,
                                           "ban5Comfort": 0.5, "ban5Popular": 0.5})

    def test_empty_backtest_has_zero_rates(self):
        result = build.backtest([], build.History([]), build.Meta([]))
        empty = {"playerPicks": 0, "teamGames": 0, "top3Aware": 0.0, "top3Naive": 0.0,
                 "ban5Model": 0.0, "ban5Comfort": 0.0, "ban5Popular": 0.0}
        self.assertEqual(result, {"tuned": empty, "holdout": empty})


class FearlessCheckTest(unittest.TestCase):
    def test_repeats_are_per_series_and_only_picks_count(self):
        games = [
            game("repeat", 3, "2025-01-03T00:00:00Z", draft=[("pick", "b", "A"), ("pick", "a", "B")]),
            game("repeat", 1, "2025-01-01T00:00:00Z", draft=[("pick", "a", "A"), ("pick", "b", "A")]),
            game("repeat", 2, "2025-01-02T00:00:00Z", draft=[("pick", "a", "B")]),
            game("clean", 1, "2025-01-01T00:00:00Z", draft=[("pick", "a", "A"), ("ban", "b", "B")]),
            game("clean", 2, "2025-01-02T00:00:00Z", draft=[("pick", "b", "B"), ("ban", "a", "A")]),
            game("single", 1, "2025-01-01T00:00:00Z", draft=[("pick", "a", "A")]),
        ]
        self.assertEqual(build.fearless_check(games), {"multiGameSeries": 2, "seriesWithRepeatPick": 1})
        self.assertEqual(build.fearless_check([]), {"multiGameSeries": 0, "seriesWithRepeatPick": 0})


if __name__ == "__main__":
    unittest.main()