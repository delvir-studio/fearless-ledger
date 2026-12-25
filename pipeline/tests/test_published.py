"""The numbers and labels in the documents match the pipeline.

The number checks need data/derived/scout.json (npm run data) and are skipped without it;
scripts/build-data.sh runs this file after every data build.
"""
import importlib.util
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("build", ROOT / "pipeline" / "build.py")
assert spec is not None and spec.loader is not None
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

DATA = ROOT / "data" / "derived"
METHODOLOGY = (ROOT / "METHODOLOGY.md").read_text(encoding="utf-8")


def pct(x: float) -> str:
    return f"{x * 100:.1f}%"


def expected(m: dict) -> list[str]:
    """Every sentence in METHODOLOGY.md that states a count from the data."""
    c, bt, tuned, held = m["coverage"], m["pickCheck"], m["backtest"]["tuned"], m["backtest"]["holdout"]
    first = m["firstPickBlue"]
    row = "| {} | {} | {} |".format
    return [
        f"{c['feeds']} series files",
        f"**{c['fullDraft']:,} games in {c['fullDraftSeries']} series.**",
        f"{c['noDraft']} games without a draft were dropped.",
        f"{c['flagOff']} of the kept games come from series that GRID ended with its `valid` flag off",
        f"**{c['conflicting']} of those games is left out of every statistic**",
        f"The board therefore counts **{m['games']:,} games**.",
        f"{c['listedNotPlayed']} times the feed lists a sixth player with no champion.",
        f"**{m['fearless']['multiGameSeries']} series with two or more games, "
        f"{m['fearless']['seriesWithRepeatPick']} had a champion picked twice.**",
        f"For {m['roleCheck']['players']} players with {build.ROLE_CHECK_MIN}+ games, the most common role covers "
        f"{m['roleCheck']['share'] * 100:.0f}% of their games",
        f"in {first['2025'][0]:,} of {first['2025'][1]:,} games in 2025, "
        f"but only in {first['2026'][0]:,} of {first['2026'][1]:,} games in 2026",
        row(bt["label"], pct(tuned["top3Aware"]), pct(held["top3Aware"])),
        row("Same, ignoring what was burned", pct(tuned["top3Naive"]), pct(held["top3Naive"])),
        row("Team picked at least one of our 5 suggested bans", pct(tuned["ban5Model"]), pct(held["ban5Model"])),
        row("Same, player pools only (weight 0 on league pick rate)", pct(tuned["ban5Comfort"]),
            pct(held["ban5Comfort"])),
        row("Same, the league's 5 most-picked champions not yet burned", pct(tuned["ban5Popular"]),
            pct(held["ban5Popular"])),
        row("Sample: player picks / team games", f"{tuned['playerPicks']:,} / {tuned['teamGames']:,}",
            f"{held['playerPicks']:,} / {held['teamGames']:,}"),
        f"rises by about {(held['top3Aware'] - held['top3Naive']) * 100:.0f} points",
        f"beat player pools alone by about {(held['ban5Model'] - held['ban5Comfort']) * 100:.0f} points",
        f"({pct(held['ban5Model'])} vs {pct(held['ban5Popular'])})",
    ]


class LabelTest(unittest.TestCase):
    def test_label_in_the_methodology_is_the_pipeline_label(self):
        self.assertIn(f"| {build.PICK_CHECK['label']} |", METHODOLOGY)

    def test_every_write_up_uses_the_same_words(self):
        phrase = build.PICK_CHECK["label"].split("their ", 1)[1]
        for name in ("devpost/SUBMISSION.md", "video/compositions/method.html"):
            self.assertIn(phrase, (ROOT / name).read_text(encoding="utf-8"), name)

    def test_no_write_up_calls_the_top_picks_comfort_picks(self):
        files = [*ROOT.glob("*.md"), ROOT / "devpost" / "SUBMISSION.md", ROOT / "video" / "captions.srt",
                 ROOT / "video" / "narration.json", *(ROOT / "video").rglob("compositions/*.html"),
                 *(ROOT / "web" / "src").rglob("*.ts")]
        for f in files:
            self.assertIsNone(re.search(r"top[ -](3|three)\s+(remaining\s+)?comfort", f.read_text(encoding="utf-8"), re.I),
                              f.name)


@unittest.skipUnless((DATA / "scout.json").exists(), "needs npm run data")
class NumbersTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scout = json.loads((DATA / "scout.json").read_text(encoding="utf-8"))
        cls.finished = json.loads((DATA / "games.json").read_text(encoding="utf-8"))["games"]

    def test_methodology_states_the_pipeline_counts(self):
        for sentence in expected(self.scout["meta"]):
            self.assertIn(sentence, METHODOLOGY)

    def test_no_other_large_number_or_percentage_is_stated(self):
        rest = METHODOLOGY
        for sentence in sorted(expected(self.scout["meta"]), key=len, reverse=True):
            rest = rest.replace(sentence, "")
        self.assertEqual(re.findall(r"\d[\d,]*\.?\d*%|\d,\d{3}|(?<![\d.])(?!2025|2026|180)\d{3,}", rest), [])

    def test_submission_text_states_the_backtest(self):
        held = self.scout["meta"]["backtest"]["holdout"]
        about = (ROOT / "devpost" / "SUBMISSION.md").read_text(encoding="utf-8").split("### Methodology write-up")[1]
        for value in ("top3Aware", "top3Naive", "ban5Model", "ban5Popular"):
            self.assertIn(pct(held[value]), about)

    def test_film_sources_state_the_backtest(self):
        m = self.scout["meta"]
        held = m["backtest"]["holdout"]
        read = {name: (ROOT / "video" / name).read_text(encoding="utf-8")
                for name in ("compositions/method.html", "narration.json", "captions.srt", "SPEC.md")}
        card = read["compositions/method.html"]
        self.assertIn(f"{m['games']:,} games in {m['series']} series", card)
        self.assertIn(f"{held['playerPicks']:,} player picks, {held['teamGames']:,} team games", card)
        for value in ("top3Naive", "top3Aware", "ban5Model", "ban5Popular"):
            # every bar is drawn at 12 px per point, with its own number beside it
            self.assertIn(f'width:{held[value] * 1200:.0f}px"></div><div class="v" '
                          f'style="left:{held[value] * 1200 + 360:.0f}px">{pct(held[value])}', card)
        gap = (held["ban5Model"] - held["ban5Popular"]) * 100
        self.assertIn(f"+{gap:.1f} points", card)
        for name in ("narration.json", "captions.srt"):
            words = " ".join(read[name].split())
            self.assertIn(f"from {held['top3Naive'] * 100:.1f} to {pct(held['top3Aware'])}", words, name)
            self.assertIn(f"pick in {pct(held['ban5Model'])} of games", words, name)
        self.assertIn(f"bars {held['top3Naive'] * 100:.1f} vs {held['top3Aware'] * 100:.1f} and "
                      f"{held['ban5Model'] * 100:.1f} vs {held['ban5Popular'] * 100:.1f}", read["SPEC.md"])

    def test_submission_film_chapter_states_the_backtest(self):
        held = self.scout["meta"]["backtest"]["holdout"]
        text = (ROOT / "devpost" / "SUBMISSION.md").read_text(encoding="utf-8")
        chapter = next(line for line in text.splitlines() if line.startswith("1:33 Method"))
        for value in ("top3Aware", "top3Naive", "ban5Model", "ban5Popular"):
            self.assertIn(pct(held[value]), chapter)

    def test_first_pick_of_every_game_comes_from_the_draft(self):
        games, _, _ = build.usable(self.finished)
        self.assertEqual(len(games), self.scout["meta"]["games"])
        first: dict[str, int] = {}
        played: dict[str, int] = {}
        for g in games:
            opener = min((a for a in g["draft"] if a["type"] == "pick"), key=lambda a: a["seq"])["team"]
            self.assertIn(opener, [t["id"] for t in g["teams"]])
            self.assertEqual(build.first_pick_team(g), opener)
            first[opener] = first.get(opener, 0) + 1
            for t in g["teams"]:
                played[t["id"]] = played.get(t["id"], 0) + 1
        for team in self.scout["teams"]:
            w = team["windows"]["all"]
            self.assertEqual(w["firstPick"]["n"], first.get(team["id"], 0), team["id"])
            self.assertEqual(w["firstPick"]["n"] + w["secondPick"]["n"], played[team["id"]], team["id"])

    def test_no_blank_champion_and_no_shared_role_reaches_the_board(self):
        for r in self.scout["replays"]:
            for g in r["games"]:
                for players in g["players"].values():
                    self.assertEqual(len(players), 5)
                    self.assertTrue(all(champ for _, champ in players))
        for t in self.scout["teams"]:
            for w in t["windows"].values():
                roles = [p["role"] for p in w["roster"] if p["role"]]
                self.assertEqual(len(roles), len(set(roles)), t["id"])


if __name__ == "__main__":
    unittest.main()
