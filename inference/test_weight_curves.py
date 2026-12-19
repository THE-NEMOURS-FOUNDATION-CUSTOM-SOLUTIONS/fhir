"""CDC weight-for-age curves for the Weight tab. Run: python -m unittest test_weight_curves -v"""
import unittest

import pandas as pd

from bmi_chart import get_weight_percentile_curves
from config import config

NAMES = ["P3", "P5", "P10", "P25", "P50", "P75", "P90", "P95", "P97"]


class WeightCurveTests(unittest.TestCase):
    def test_has_all_percentiles_for_ages_2_to_10(self):
        out = get_weight_percentile_curves(sex=1)
        self.assertEqual(sorted(out["percentiles"]), sorted(NAMES))
        for name in NAMES:
            xs = [p["x"] for p in out["percentiles"][name]]
            self.assertAlmostEqual(xs[0], 2.0, places=2)
            self.assertAlmostEqual(xs[-1], 10.0, delta=0.1)
            self.assertEqual(xs, sorted(xs))

    def test_matches_cdc_published_median_at_age_2(self):
        boys = get_weight_percentile_curves(sex=1)["percentiles"]["P50"][0]["y"]
        girls = get_weight_percentile_curves(sex=2)["percentiles"]["P50"][0]["y"]
        self.assertAlmostEqual(boys, 12.67, places=2)     # CDC boys, 24 months
        self.assertAlmostEqual(girls, 12.06, places=2)    # CDC girls, 24 months

    def test_curves_rise_with_age_and_percentiles_are_ordered(self):
        p = get_weight_percentile_curves(sex=2)["percentiles"]
        for name in NAMES:
            ys = [pt["y"] for pt in p[name]]
            self.assertEqual(ys, sorted(ys), name + " should only go up with age")
        for a, b in zip(NAMES, NAMES[1:]):
            self.assertTrue(all(lo["y"] < hi["y"] for lo, hi in zip(p[a], p[b])))

    def test_every_point_is_cdcs_published_value(self):
        table = pd.read_csv(config["DATA_DIR"] + "wtage.csv")
        for sex in (1, 2):
            out = get_weight_percentile_curves(sex=sex)
            self.assertEqual(out["sex"], sex)
            rows = table[(table["Sex"] == sex) & (table["Agemos"] >= 24) & (table["Agemos"] <= 120.5)]
            for name in NAMES:
                self.assertEqual([p["x"] for p in out["percentiles"][name]], [m / 12.0 for m in rows["Agemos"]], name)
                self.assertEqual([p["y"] for p in out["percentiles"][name]], [float(v) for v in rows[name]], name)

    def test_unknown_sex_is_rejected(self):
        with self.assertRaises(ValueError):
            get_weight_percentile_curves(sex=3)


if __name__ == "__main__":
    unittest.main()
