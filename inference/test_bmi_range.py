"""BMI chart curves and age range. Run: python -m unittest test_bmi_range -v"""
import unittest

import pandas as pd

from bmi_chart import get_interactive_bmi_data, BMI_CHART_MAX_AGE
from config import config

# The lines on the BMICurve2.png layout: CDC percentiles up to the 95th, then percentages of the 95th
PERCENTILES = ["P5", "P10", "P25", "P50", "P75", "P85", "P90", "P95"]
PERCENTS_OF_95TH = [110, 120, 130, 140]
CURVES = PERCENTILES + ["pct%dofP95" % p for p in PERCENTS_OF_95TH]


def cdc_table(sex):
    t = pd.read_csv(config["DATA_DIR"] + "bmi-age-2022.csv")
    return t[(t["sex"] == sex) & (t["agemos"] >= 24) & (t["agemos"] <= 120.5)].sort_values("agemos")


class BmiRangeTests(unittest.TestCase):
    def test_percentile_lines_and_120_percent_are_cdcs_published_values(self):
        for sex in (1, 2):
            out = get_interactive_bmi_data([5.0], [16.0], sex=sex)
            self.assertEqual(out["sex"], sex)
            self.assertEqual(sorted(out["percentiles"]), sorted(CURVES))
            table = cdc_table(sex)
            for name in PERCENTILES + ["pct120ofP95"]:
                points = out["percentiles"][name]
                self.assertEqual([p["x"] for p in points], [m / 12.0 for m in table["agemos"]], name)
                self.assertEqual([p["y"] for p in points], [float(v) for v in table[name]], name)

    def test_percent_lines_are_that_percentage_of_the_95th(self):
        for sex in (1, 2):
            curves = get_interactive_bmi_data([], [], sex=sex)["percentiles"]
            for percent in PERCENTS_OF_95TH:
                line = curves["pct%dofP95" % percent]
                self.assertEqual([p["x"] for p in line], [p["x"] for p in curves["P95"]], percent)
                for point, base in zip(line, curves["P95"]):
                    self.assertAlmostEqual(point["y"], base["y"] * percent / 100.0, delta=0.001)

    def test_curves_reach_both_edges_of_the_chart(self):
        self.assertEqual(BMI_CHART_MAX_AGE, 10)
        for name, points in get_interactive_bmi_data([], [], sex=2)["percentiles"].items():
            self.assertEqual(points[0]["x"], 2.0, name)
            self.assertTrue(10.0 <= points[-1]["x"] <= 10.05, name)


if __name__ == "__main__":
    unittest.main()
