"""Synthetic tests for reading game records: draft order, lineups, conflicting records, roles, pick check."""
import importlib.util
import random
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("build", ROOT / "build.py")
assert spec is not None and spec.loader is not None
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

ROLES = build.ROLES
PICK_ORDER = "FSSFFSSFFS"  # F: the team with first pick


def full_game(series="s", number=1, first="a", blue="a", picks=None, day=1, won="a", year=2026):
    """A complete synthetic game: 10 bans, 10 picks, five players a side on the champions they drafted."""
    picks = picks or {t: [f"{t}{series}{number}{i}" for i in range(5)] for t in "ab"}
    other = "b" if first == "a" else "a"
    queue = {t: list(picks[t]) for t in "ab"}
    draft = [{"seq": i + 1, "type": "ban", "team": "ab"[i % 2], "champ": f"ban{i}"} for i in range(10)]
    for i, slot in enumerate(PICK_ORDER):
        team = first if slot == "F" else other
        draft.append({"seq": 11 + i, "type": "pick", "team": team, "champ": queue[team].pop(0)})
    return {
        "series": series, "number": number, "patch": "1.1", "valid": True, "event": "League - Stage", "stage": "",
        "started": f"{year}-01-{day:02d}T00:00:00Z", "scheduled": None, "draft": draft,
        "teams": [{"id": t, "name": t.upper(), "side": "blue" if t == blue else "red", "won": t == won,
                   "players": [{"id": f"{t}{i}", "name": f"{t}{i}", "role": ROLES[i], "champ": c}
                               for i, c in enumerate(picks[t])]} for t in "ab"],
    }


def window(games, team="a"):
    return build.team_window(team, games, build.History(games), None, "All")


class DraftOrderTest(unittest.TestCase):
    def test_red_side_first_pick_counts_as_first_pick(self):
        games = [full_game("x", 1, first="a", blue="b"), full_game("y", 1, first="b", blue="a", day=2, won="b")]
        w = window(games)
        self.assertEqual((w["blue"], w["red"]), ([1, 0], [1, 1]))
        self.assertEqual(w["firstPick"], {"n": 1, "top": [["ax10", 1, 1]]})
        self.assertEqual(w["secondPick"], {"n": 1, "top": [["ay10", 1, 0], ["ay11", 1, 0]]})
        other = window(games, "b")
        self.assertEqual(other["firstPick"], {"n": 1, "top": [["by10", 1, 1]]})
        self.assertEqual(other["secondPick"]["top"], [["bx10", 1, 0], ["bx11", 1, 0]])

    def test_swapping_sides_changes_nothing_but_side(self):
        a, b = (window([full_game(first="a", blue=side)]) for side in "ab")
        self.assertEqual((a["firstPick"], a["secondPick"]), (b["firstPick"], b["secondPick"]))
        self.assertNotEqual(a["phase1Bans"], b["phase1Bans"])

    def test_first_pick_follows_sequence_number_not_list_order(self):
        g = full_game(first="b", blue="a")
        random.Random(1).shuffle(g["draft"])
        self.assertEqual(build.first_pick_team(g), "b")
        self.assertEqual(window([g])["secondPick"]["n"], 1)
        self.assertIsNone(build.first_pick_team({"draft": []}))

    def test_yearly_first_pick_count(self):
        games = [full_game("x", year=2025), full_game("y", first="a", blue="b"), full_game("z")]
        self.assertEqual(build.first_pick_check(games), {"2025": [1, 1], "2026": [1, 2]})


class LineupTest(unittest.TestCase):
    def test_listed_player_who_did_not_play_is_removed(self):
        g = full_game()
        g["teams"][0]["players"].insert(2, {"id": "sub", "name": "Sub", "role": None, "champ": ""})
        games, conflicting, coverage = build.usable([g])
        self.assertEqual([p["id"] for p in games[0]["teams"][0]["players"]], ["a0", "a1", "a2", "a3", "a4"])
        self.assertEqual((conflicting, coverage["listedNotPlayed"], coverage["championUnknown"]), ([], 1, 0))
        self.assertEqual(len(g["teams"][0]["players"]), 6)  # the input is not changed

    def test_only_missing_champion_is_filled_from_the_draft(self):
        for missing in ("", None):
            g = full_game()
            g["teams"][1]["players"][3]["champ"] = missing
            games, _, coverage = build.usable([g])
            self.assertEqual(games[0]["teams"][1]["players"][3]["champ"], "bs13")
            self.assertEqual(coverage["championFilled"], 1)

    def test_two_missing_champions_stay_unknown_and_are_not_scored(self):
        first, second = full_game("s", 1, day=2), full_game("s", 2, day=3)
        for p in second["teams"][0]["players"][:2]:
            p["champ"] = ""
        old = full_game("old")
        games, conflicting, coverage = build.usable([old, first, second])
        self.assertEqual((conflicting, coverage["championUnknown"], coverage["championFilled"]), ([], 2, 0))
        result = build.backtest(games, build.History(games), build.Meta(games))
        self.assertEqual(result["holdout"]["playerPicks"], 8)


class ConflictTest(unittest.TestCase):
    def swapped(self, number=2):
        g = full_game("s", number, day=number)
        a, b = g["teams"]
        for p, q in zip(a["players"], b["players"]):
            p["champ"], q["champ"] = q["champ"], p["champ"]
        return g

    def test_swapped_records_are_left_out_of_every_count(self):
        clean = [full_game("s", 1), full_game("s", 3, day=3)]
        games, conflicting, coverage = build.usable([*clean, self.swapped()])
        self.assertEqual(([g["number"] for g in games], [g["number"] for g in conflicting]), ([1, 3], [2]))
        self.assertEqual((coverage["fullDraft"], coverage["conflicting"]), (3, 1))
        with_bad = build.build([*clean, self.swapped()])
        self.assertEqual((with_bad["meta"]["games"], with_bad["meta"]["series"]), (2, 1))

    def test_one_player_on_the_other_teams_champion_is_a_conflict(self):
        g = full_game()
        g["teams"][0]["players"][0]["champ"] = "bs10"
        self.assertFalse(build.records_agree(g))
        self.assertTrue(build.records_agree(full_game()))

    def test_conflicting_game_is_not_scored_but_still_burns(self):
        pool = ["W", "X", "Y", "Z", "V"]
        history = [full_game(f"h{i}", 1, day=i + 1, picks={"a": [c, "h1", "h2", "h3", "h4"], "b": list("klmno")})
                   for i, c in enumerate(["W"] * 4 + ["X"] * 3 + ["Y"] * 2 + ["Z"])]
        bad = full_game("s", 2, day=21, picks={"a": pool[:1] + list("defg"), "b": list("pqrst")})
        bad["teams"][0]["players"][1]["champ"] = "p"
        series = [full_game("s", 1, day=20), bad,
                  full_game("s", 3, day=22, picks={"a": ["Z", "u1", "u2", "u3", "u4"], "b": list("23456")})]
        games, conflicting, _ = build.usable(history + series)
        self.assertEqual(len(conflicting), 1)
        result = build.backtest(games, build.History(games), build.Meta(games), conflicting)["holdout"]
        self.assertEqual(result["teamGames"], 2)  # only game 3
        # a0's Z is 4th in the pool; it reaches the top 3 only because W burned in the unscored game 2
        self.assertEqual((result["top3Aware"], result["top3Naive"]), (0.1, 0.0))

    def test_games_without_a_full_draft_are_dropped(self):
        short, off = full_game("x"), full_game("y")
        short["draft"] = short["draft"][:17]
        off["valid"] = False
        coverage = build.usable([short, off])[2]
        self.assertEqual((coverage["noDraft"], coverage["fullDraft"], coverage["flagOff"]), (1, 1, 1))


class RolesTest(unittest.TestCase):
    def history(self, counts):
        hist = build.History([])
        for pid, roles in counts.items():
            hist.roles[pid].update(roles)
        return hist

    def test_two_junglers_resolve_to_the_one_who_moved(self):
        hist = self.history({"t": {"top": 9}, "moved": {"jungle": 27, "support": 10}, "new": {"jungle": 2},
                             "m": {"mid": 9}, "b": {"bot": 9}})
        want = {"t": "top", "moved": "support", "new": "jungle", "m": "mid", "b": "bot"}
        self.assertEqual(hist.lineup_roles(list(want)), want)
        self.assertEqual(hist.lineup_roles(list(want)[::-1]), want)

    def test_distinct_usual_roles_are_untouched(self):
        hist = self.history({r: {r: 6, "mid": 5} for r in ROLES})
        self.assertEqual(hist.lineup_roles(ROLES), {r: r for r in ROLES})

    def test_no_role_is_invented(self):
        hist = self.history({"p": {"jungle": 3}, "q": {"jungle": 2}})
        self.assertEqual(hist.lineup_roles(["p", "q", "new"]), {"p": "jungle", "q": "jungle", "new": None})


class PickCheckTest(unittest.TestCase):
    """The words shown for the backtest's player check describe what the code selects."""

    def test_label_states_the_selection_rule(self):
        check = build.PICK_CHECK
        self.assertEqual(check["label"],
                         f"Player's pick was in their top {check['top']} most-played champions still available")
        self.assertEqual(check["minGames"], 1, "a games minimum must be stated in the label")
        self.assertNotIn("comfort", check["label"].lower())

    def test_selection_takes_most_played_available_even_below_comfort(self):
        pool = {"A": [9, 5], "B": [2, 1], "C": [1, 1], "D": [1, 0]}
        self.assertEqual(build.top_available(pool, set()), ["A", "B", "C"])
        self.assertEqual(build.top_available(pool, {"A"}), ["B", "C", "D"])
        self.assertLess(pool["C"][0], build.COMFORT_MIN)

    def test_board_file_carries_the_label(self):
        games = [full_game("s", 1), full_game("s", 2, day=2)]
        self.assertEqual(build.build(games)["meta"]["pickCheck"], build.PICK_CHECK)


if __name__ == "__main__":
    unittest.main()
