"""Pytest integration suite for the hardened FastAPI endpoints.

Run in an environment with backend dependencies installed:
    pip install -r backend/requirements.txt
    pytest backend/tests/test_api_and_kanonymity.py -v
"""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.main import create_app


def _ride_payload(
    ride_id: str,
    rider_id: str,
    token: str,
    lat: float = 17.4483,
    lng: float = 78.3915,
    is_simulated: bool = False,
) -> dict:
    ts = 1_766_000_000_000
    return {
        "ride_id": ride_id,
        "rider_pseudo_id": rider_id,
        "deletion_token": token,
        "started_at_ms": ts,
        "duration_sec": 300,
        "distance_km": 2.4,
        "trimmed_distance_km": 1.75,
        "trim_start_m": 310.0,
        "trim_end_m": 312.0,
        "mode": "night",
        "mount_mode": "simulated" if is_simulated else "mount",
        "is_simulated": is_simulated,
        "events": [
            {
                "event_id": f"evt_{ride_id}",
                "event_type": "harshBrake",
                "severity": "caution",
                "mode": "night",
                "timestamp_ms": ts + 45_000,
                "hour_of_day": 20,
                "lat": lat,
                "lng": lng,
            }
        ],
    }


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    app = create_app(db_path_override=str(tmp_path / "api_test.db"))
    return TestClient(app)


def test_security_headers_present(client: TestClient) -> None:
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert res.headers["Referrer-Policy"] == "no-referrer"
    assert "default-src 'self'" in res.headers["Content-Security-Policy"]


def test_rejects_unknown_fields_and_out_of_bounds(client: TestClient) -> None:
    rider = "rr_" + "a" * 24
    tok = "t" * 32

    bad = _ride_payload("r1", rider, tok)
    bad["email"] = "nope@example.com"
    assert client.post("/api/v1/rides", json=bad).status_code == 422

    oob = _ride_payload("r2", rider, tok, lat=12.9719, lng=77.6412)
    assert client.post("/api/v1/rides", json=oob).status_code == 422


def test_kanonymity_boundaries_via_api(client: TestClient) -> None:
    r1, r2, r3 = "rr_" + "1" * 24, "rr_" + "2" * 24, "rr_" + "3" * 24
    tok = "k" * 32

    # 4 events / 3 riders -> suppressed
    for i, r in enumerate([r1, r2, r3, r1]):
        assert client.post("/api/v1/rides", json=_ride_payload(f"a_{i}", r, tok)).status_code == 201
    hs = client.get("/api/v1/hotspots?is_simulated=false").json()
    assert hs["exposed_count"] == 0
    assert hs["suppressed_count"] == 1

    # 5 events / 2 riders in another cell -> suppressed
    for i, r in enumerate([r1, r2, r1, r2, r1]):
        assert (
            client.post(
                "/api/v1/rides",
                json=_ride_payload(f"b_{i}", r, tok, lat=17.4565, lng=78.4010),
            ).status_code
            == 201
        )
    hs = client.get("/api/v1/hotspots?is_simulated=false").json()
    assert hs["exposed_count"] == 0
    assert hs["suppressed_count"] == 2

    # 5th event from r3 -> cell 1 exposed
    assert client.post("/api/v1/rides", json=_ride_payload("a_5", r3, tok)).status_code == 201
    hs = client.get("/api/v1/hotspots?is_simulated=false").json()
    assert hs["exposed_count"] == 1
    assert hs["suppressed_count"] == 1


def test_token_verified_delete_cascade(client: TestClient) -> None:
    rider = "rr_" + "d" * 24
    good_tok = "g" * 32
    bad_tok = "x" * 32
    assert client.post("/api/v1/rides", json=_ride_payload("del_1", rider, good_tok)).status_code == 201

    wrong = client.request("DELETE", "/api/v1/data", json={"rider_pseudo_id": rider, "deletion_token": bad_tok})
    assert wrong.status_code == 403

    ok = client.request("DELETE", "/api/v1/data", json={"rider_pseudo_id": rider, "deletion_token": good_tok})
    assert ok.status_code == 200
    assert ok.json() == {"deleted_rider": True, "deleted_rides": 1, "deleted_events": 1}
