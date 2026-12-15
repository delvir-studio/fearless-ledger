"""The board's ranking logic must match the fixture shared with web/test/model.test.ts."""
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("build", ROOT / "build.py")
assert spec is not None and spec.loader is not None
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
FIXTURE = json.loads((ROOT / "fixtures" / "model_cases.json").read_text(encoding="utf-8"))


def pools():
    return [{"name": p["name"], "pool": {c: [g, w] for c, g, w in p["pool"]}} for p in FIXTURE["players"]]


class ModelTest(unittest.TestCase):
    def test_cases_match_fixture(self):
        for case in FIXTURE["cases"]:
            burned = set(case["burned"])
            got = build.ban_scores(pools(), burned, case["meta"] or None)[:8]
            self.assertEqual([r["champ"] for r in got], [r["champ"] for r in case["bans"]])
            for g, e in zip(got, case["bans"]):
                self.assertAlmostEqual(g["score"], e["score"], places=4)
            for p in pools():
                self.assertEqual(build.depth(p["pool"], burned), case["depth"][p["name"]])

    def test_burned_never_suggested(self):
        for case in FIXTURE["cases"]:
            got = build.ban_scores(pools(), set(case["burned"]), case["meta"])
            self.assertFalse({r["champ"] for r in got} & set(case["burned"]))

    def test_thin_pool_raises_urgency(self):
        p = pools()
        before = {r["champ"]: r["score"] for r in build.ban_scores(p, set())}
        after = {r["champ"]: r["score"] for r in build.ban_scores(p, {"Vi", "Xin Zhao"})}
        self.assertGreater(after["Sejuani"], before["Sejuani"])


class FearlessCheckTest(unittest.TestCase):
    def test_repeat_pick_detected(self):
        def g(series, number, champs):
            return {"series": series, "number": number, "started": f"2026-01-0{number}T00:00:00Z", "scheduled": None,
                    "draft": [{"seq": i, "type": "pick", "team": "a", "champ": c} for i, c in enumerate(champs)]}

        games = [g("s1", 1, ["Vi", "Azir"]), g("s1", 2, ["Rell", "Orianna"]), g("s2", 1, ["Vi"]), g("s2", 2, ["Vi"])]
        self.assertEqual(build.fearless_check(games), {"multiGameSeries": 2, "seriesWithRepeatPick": 1})


if __name__ == "__main__":
    unittest.main()
