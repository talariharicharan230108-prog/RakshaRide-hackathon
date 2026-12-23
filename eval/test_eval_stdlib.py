"""Stdlib unit tests for RakshaRide Phase 6 evaluation math and leakage guards."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from eval.analyze_eval import EVENT_TYPES, bootstrap_cis, compute_split_metrics, match_ride_events


class EvalLabTests(unittest.TestCase):
    def test_exact_and_confused_matching(self) -> None:
        labels = [
            {"offsetSec": 10, "type": "harshBrake"},
            {"offsetSec": 40, "type": "sharpTurn"},
        ]
        preds = [
            {"offsetSec": 12, "type": "harshBrake"},  # TP within ±4s
            {"offsetSec": 41, "type": "roughRoad"},   # confusion: sharpTurn -> roughRoad
            {"offsetSec": 90, "type": "harshAccel"},  # pure FP (background -> harshAccel)
        ]
        m = match_ride_events(labels, preds, tolerance_sec=4)
        self.assertEqual(m["tp"]["harshBrake"], 1)
        self.assertEqual(m["fn"]["sharpTurn"], 1)
        self.assertEqual(m["fp"]["roughRoad"], 1)
        self.assertEqual(m["fp"]["harshAccel"], 1)
        self.assertEqual(m["cm"]["harshBrake"]["harshBrake"], 1)
        self.assertEqual(m["cm"]["sharpTurn"]["roughRoad"], 1)
        self.assertEqual(m["cm"]["background"]["harshAccel"], 1)

    def test_bootstrap_ci_bounds_valid(self) -> None:
        rides = [
            {
                "rideId": f"r_{i}",
                "durationSec": 600,
                "labels": [{"offsetSec": 20, "type": "harshBrake"}],
                "predictions": [{"offsetSec": 20, "type": "harshBrake"}] if i % 2 == 0 else [],
            }
            for i in range(6)
        ]
        metrics = compute_split_metrics(rides)
        cis = bootstrap_cis(metrics["per_ride_stats"], n_resamples=200, seed=123)
        for t in EVENT_TYPES:
            lo, hi = cis[t]["f1_ci95"]
            self.assertLessEqual(lo, hi)
        mlo, mhi = cis["__macro__"]["macro_f1_ci95"]
        self.assertLessEqual(mlo, mhi)

    def test_ts_predictions_split_has_zero_ride_leakage(self) -> None:
        pred_file = Path(__file__).resolve().parent / "outputs" / "ts_predictions.json"
        if not pred_file.exists():
            self.skipTest("Run eval CLI first.")
        data = json.loads(pred_file.read_text(encoding="utf-8"))
        first_key = next(iter(data["predictionsByScale"]))
        rides = data["predictionsByScale"][first_key]
        tuning_ids = {r["rideId"] for r in rides if r["split"] == "tuning"}
        test_ids = {r["rideId"] for r in rides if r["split"] == "test"}
        self.assertEqual(len(tuning_ids & test_ids), 0)
        self.assertGreater(len(tuning_ids), 0)
        self.assertGreater(len(test_ids), 0)


if __name__ == "__main__":
    unittest.main()
