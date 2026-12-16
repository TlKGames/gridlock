"""Run with python -m unittest discover -s scripts/visual-replay/concurrent."""
import unittest

from analyze import analyze, covers


class TimingTests(unittest.TestCase):
    def setUp(self):
        self.data = {
            "start": 30000, "period": 10000, "modes": ["normal", "pause-draw"],
            "frames": [[31000, 350, 1, 320, 310, 2, 1, 1, 4000, False],
                       [41000, 4, 0, 0, 0, 0, 0, 0, 4000, False]],
            "samples": [[5, 30010], [6, 35200], [8, 40100], [9, 40180]]
        }
        self.server = {4: 1, 5: 100, 6: 165, 7: 230, 8: 300, 9: 380}
        self.network = {4: 7000, 5: 7500, 6: 12400, 7: 12500, 8: 12600, 9: 12670}

    def test_pairs_by_stamp_and_uses_elapsed_times(self):
        first, second = analyze(self.data, self.server, self.network)
        self.assertEqual(first["over5s"], 1)
        self.assertEqual(first["worst"], dict(game=5190, transport=4900, send=65,
                                              before=5, after=6, longestFrameOverlap=350, longestTaskOverlap=0))
        self.assertEqual(second["draws"], 0)
        self.assertEqual(second["worst"]["game"], 80)
        self.assertEqual(second["leading"], 100)
        self.assertEqual(second["trailing"], 9820)

    def test_canvas_timing_uses_only_intersecting_album_exports(self):
        self.data["canvas"] = [
            ["toDataURL", 30000, 8000, 320, 320, ""],
            ["toBlob", 30000, 8000, 512, 512, ""],
            ["toBlob", 29500, 1500, 320, 320, ""],
        ]
        gaps = [{"game": 5000, "offset": 200}, {"game": 6000, "offset": 1500}]
        self.assertEqual(covers(self.data, gaps)["exportsAtLeast50ms"], 1)
        self.assertEqual([g["coverOverlap"] for g in gaps], [800, 0])
        self.data["canvas"] = []
        self.assertIsNone(covers(self.data, gaps)["maxRecordedMs"])

    def test_unpaired_sample(self):
        del self.server[5]
        with self.assertRaisesRegex(ValueError, "Cannot pair"):
            analyze(self.data, self.server, self.network)

    def test_incomplete_phase(self):
        self.data["frames"].pop()
        with self.assertRaisesRegex(ValueError, "Missing observations"):
            analyze(self.data, self.server, self.network)
