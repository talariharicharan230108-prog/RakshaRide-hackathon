"""Stdlib unittest suite covering SQLite storage, validation, rate limiter,
k-anonymity boundaries, Real vs SIMULATED separation, and Delete My Data cascade.

Runs directly with `python -m unittest backend/tests/test_core_stdlib.py` (no external deps).
"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from backend.config import load_settings
from backend.db import Database
from backend.rate_limiter import SlidingWindowRateLimiter
from backend.seed_simulated import seed_database


def _make_ride(
    ride_id: str,
    rider_id: str,
    token: str,
    lat: float,
    lng: float,
    is_simulated: bool = False,
    hour: int = 18,
    mode: str = "clear",
    trim_m: float = 315.0,
) -> dict:
    ts = 1_766_000_000_000 + abs(hash(ride_id)) % 100_000
    return {
        "ride_id": ride_id,
        "rider_pseudo_id": rider_id,
        "deletion_token": token,
        "started_at_ms": ts,
        "duration_sec": 300,
        "distance_km": 2.5,
        "trimmed_distance_km": 1.85,
        "trim_start_m": trim_m,
        "trim_end_m": trim_m,
        "mode": mode,
        "mount_mode": "simulated" if is_simulated else "mount",
        "is_simulated": is_simulated,
        "events": [
            {
                "event_id": f"evt_{ride_id}",
                "event_type": "harshBrake",
                "severity": "caution",
                "mode": mode,
                "timestamp_ms": ts + 30_000,
                "hour_of_day": hour,
                "lat": lat,
                "lng": lng,
            }
        ],
    }


class BackendCoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "test.db"
        self.settings = load_settings(str(self.db_path))
        self.db = Database(self.db_path)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_kanonymity_boundary_cases(self) -> None:
        # Use Madhapur center cell
        c_lat, c_lng = 17.4483, 78.3915
        r1 = "rr_" + "1" * 24
        r2 = "rr_" + "2" * 24
        r3 = "rr_" + "3" * 24
        tok = "t" * 32

        # 4 events across 3 riders -> MUST be suppressed
        for idx, rider in enumerate([r1, r2, r3, r1]):
            self.db.insert_ride(_make_ride(f"b4_{idx}", rider, tok, c_lat, c_lng), self.settings.pilot)
        res = self.db.get_hotspots(self.settings.pilot, is_simulated=False, min_events=5, min_riders=3)
        self.assertEqual(res["exposed_count"], 0)
        self.assertEqual(res["suppressed_count"], 1)

        # Separate cell: 5 events across ONLY 2 riders -> MUST be suppressed
        lat2, lng2 = 17.4560, 78.4020
        for idx, rider in enumerate([r1, r2, r1, r2, r1]):
            self.db.insert_ride(_make_ride(f"b2_{idx}", rider, tok, lat2, lng2), self.settings.pilot)
        res = self.db.get_hotspots(self.settings.pilot, is_simulated=False, min_events=5, min_riders=3)
        self.assertEqual(res["exposed_count"], 0)
        self.assertEqual(res["suppressed_count"], 2)

        # Add 5th event from r3 to cell 1 -> 5 events / 3 riders -> MUST now be exposed!
        self.db.insert_ride(_make_ride("b5_ok", r3, tok, c_lat, c_lng), self.settings.pilot)
        res = self.db.get_hotspots(self.settings.pilot, is_simulated=False, min_events=5, min_riders=3)
        self.assertEqual(res["exposed_count"], 1)
        self.assertEqual(res["suppressed_count"], 1)
        self.assertEqual(res["cells"][0]["event_count"], 5)
        self.assertEqual(res["cells"][0]["unique_riders"], 3)

    def test_real_vs_simulated_strict_separation(self) -> None:
        lat, lng = 17.4483, 78.3915
        tok = "s" * 32
        for i in range(5):
            rider = f"rr_{i}" + "a" * 23
            self.db.insert_ride(
                _make_ride(f"sim_{i}", rider, tok, lat, lng, is_simulated=True),
                self.settings.pilot,
            )
        real = self.db.get_hotspots(self.settings.pilot, is_simulated=False)
        sim = self.db.get_hotspots(self.settings.pilot, is_simulated=True)
        self.assertEqual(real["exposed_count"], 0)
        self.assertEqual(real["suppressed_count"], 0)
        self.assertEqual(sim["exposed_count"], 1)
        self.assertTrue(sim["cells"][0]["is_simulated"])

    def test_rejects_extra_fields_untrimmed_and_out_of_bounds(self) -> None:
        rider = "rr_" + "b" * 24
        tok = "x" * 32

        bad_extra = _make_ride("e1", rider, tok, 17.4483, 78.3915)
        bad_extra["phone_number"] = "9999999999"
        with self.assertRaises(ValueError):
            self.db.insert_ride(bad_extra, self.settings.pilot)

        bad_trim = _make_ride("e2", rider, tok, 17.4483, 78.3915, trim_m=150.0)
        with self.assertRaises(ValueError):
            self.db.insert_ride(bad_trim, self.settings.pilot)

        bad_coords = _make_ride("e3", rider, tok, 12.9719, 77.6412)  # Bengaluru, outside Madhapur
        with self.assertRaises(ValueError):
            self.db.insert_ride(bad_coords, self.settings.pilot)

    def test_delete_my_data_requires_matching_token_and_cascades(self) -> None:
        rider = "rr_" + "c" * 24
        good_tok = "g" * 32
        wrong_tok = "w" * 32
        self.db.insert_ride(_make_ride("del_1", rider, good_tok, 17.4483, 78.3915), self.settings.pilot)

        with self.assertRaises(PermissionError):
            self.db.delete_rider_data(rider, wrong_tok)

        deleted = self.db.delete_rider_data(rider, good_tok)
        self.assertEqual(deleted, {"deleted_rider": True, "deleted_rides": 1, "deleted_events": 1})

        with self.assertRaises(KeyError):
            self.db.delete_rider_data(rider, good_tok)

    def test_rate_limiter_sliding_window(self) -> None:
        limiter = SlidingWindowRateLimiter()
        ok1, _ = limiter.allow("k", limit=2, window_sec=60, now=10.0)
        ok2, _ = limiter.allow("k", limit=2, window_sec=60, now=20.0)
        ok3, retry = limiter.allow("k", limit=2, window_sec=60, now=30.0)
        ok4, _ = limiter.allow("k", limit=2, window_sec=60, now=75.0)
        self.assertTrue(ok1 and ok2)
        self.assertFalse(ok3)
        self.assertGreater(retry, 0)
        self.assertTrue(ok4)

    def test_seed_script_produces_exposed_and_suppressed_cells(self) -> None:
        summary = seed_database(db_path=self.db_path)
        self.assertGreater(summary["exposed_cells"], 0)
        self.assertGreater(summary["suppressed_cells"], 0)
        self.assertTrue(summary["hotspots"]["is_simulated"])


if __name__ == "__main__":
    unittest.main()
