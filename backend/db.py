"""Parameterized SQLite storage layer with token-verified cascading deletion."""

from __future__ import annotations

import hashlib
import hmac
import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

from .config import PilotBounds
from .k_anonymity import aggregate_hotspots_k_anonymous, lat_lng_to_cell

PSEUDO_ID_RE = re.compile(r"^rr_[a-f0-9]{16,64}$")
RIDE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{3,64}$")
VALID_MODES = frozenset({"clear", "night", "rain", "night_rain"})
VALID_EVENT_TYPES = frozenset(
    {"harshBrake", "harshAccel", "sharpTurn", "highSpeedBurst", "roughRoad"}
)
VALID_SEVERITIES = frozenset({"caution", "risky"})
VALID_MOUNTS = frozenset({"mount", "pocket", "simulated"})

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS riders (
    rider_pseudo_id TEXT PRIMARY KEY,
    deletion_token_hash TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rides (
    ride_id TEXT PRIMARY KEY,
    rider_pseudo_id TEXT NOT NULL,
    started_at_ms INTEGER NOT NULL,
    duration_sec INTEGER NOT NULL CHECK (duration_sec >= 1),
    distance_km REAL NOT NULL CHECK (distance_km >= 0),
    trimmed_distance_km REAL NOT NULL CHECK (trimmed_distance_km >= 0),
    trim_start_m REAL NOT NULL CHECK (trim_start_m >= 300),
    trim_end_m REAL NOT NULL CHECK (trim_end_m >= 300),
    mode TEXT NOT NULL,
    mount_mode TEXT NOT NULL,
    is_simulated INTEGER NOT NULL CHECK (is_simulated IN (0, 1)),
    FOREIGN KEY (rider_pseudo_id) REFERENCES riders(rider_pseudo_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ride_events (
    event_id TEXT PRIMARY KEY,
    ride_id TEXT NOT NULL,
    rider_pseudo_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    mode TEXT NOT NULL,
    timestamp_ms INTEGER NOT NULL,
    hour_of_day INTEGER NOT NULL CHECK (hour_of_day BETWEEN 0 AND 23),
    cell_id TEXT NOT NULL,
    cell_center_lat REAL NOT NULL,
    cell_center_lng REAL NOT NULL,
    is_simulated INTEGER NOT NULL CHECK (is_simulated IN (0, 1)),
    FOREIGN KEY (ride_id) REFERENCES rides(ride_id) ON DELETE CASCADE,
    FOREIGN KEY (rider_pseudo_id) REFERENCES riders(rider_pseudo_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rides_sim_time ON rides(is_simulated, started_at_ms);
CREATE INDEX IF NOT EXISTS idx_events_sim_cell ON ride_events(is_simulated, cell_id);
CREATE INDEX IF NOT EXISTS idx_events_hour_type ON ride_events(hour_of_day, event_type);
"""


def hash_deletion_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def validate_ride_payload(
    payload: Dict[str, Any],
    pilot: PilotBounds,
    min_trim_meters: int = 300,
) -> None:
    """Framework-agnostic validator mirroring Pydantic v2 strict rules."""
    allowed_ride_keys = {
        "ride_id",
        "rider_pseudo_id",
        "deletion_token",
        "started_at_ms",
        "duration_sec",
        "distance_km",
        "trimmed_distance_km",
        "trim_start_m",
        "trim_end_m",
        "mode",
        "mount_mode",
        "is_simulated",
        "events",
    }
    extra = set(payload.keys()) - allowed_ride_keys
    if extra:
        raise ValueError(f"Unknown ride fields rejected: {sorted(extra)}")

    if not PSEUDO_ID_RE.match(str(payload.get("rider_pseudo_id", ""))):
        raise ValueError("Invalid rider_pseudo_id format.")
    if not RIDE_ID_RE.match(str(payload.get("ride_id", ""))):
        raise ValueError("Invalid ride_id format.")
    if len(str(payload.get("deletion_token", ""))) < 24:
        raise ValueError("deletion_token must be at least 24 characters.")
    if float(payload.get("trim_start_m", 0)) < min_trim_meters:
        raise ValueError(f"trim_start_m must be >= {min_trim_meters} m.")
    if float(payload.get("trim_end_m", 0)) < min_trim_meters:
        raise ValueError(f"trim_end_m must be >= {min_trim_meters} m.")
    if payload.get("mode") not in VALID_MODES:
        raise ValueError("Invalid mode enum.")
    if payload.get("mount_mode") not in VALID_MOUNTS:
        raise ValueError("Invalid mount_mode enum.")
    if not isinstance(payload.get("is_simulated"), bool):
        raise ValueError("is_simulated must be boolean.")

    events = payload.get("events", [])
    if not isinstance(events, list) or len(events) > 200:
        raise ValueError("events must be a list of at most 200 items.")

    allowed_evt_keys = {
        "event_id",
        "event_type",
        "severity",
        "mode",
        "timestamp_ms",
        "hour_of_day",
        "lat",
        "lng",
    }
    for evt in events:
        evt_extra = set(evt.keys()) - allowed_evt_keys
        if evt_extra:
            raise ValueError(f"Unknown event fields rejected: {sorted(evt_extra)}")
        if evt.get("event_type") not in VALID_EVENT_TYPES:
            raise ValueError("Invalid event_type enum.")
        if evt.get("severity") not in VALID_SEVERITIES:
            raise ValueError("Invalid severity enum.")
        if evt.get("mode") not in VALID_MODES:
            raise ValueError("Invalid event mode enum.")
        hour = evt.get("hour_of_day")
        if not isinstance(hour, int) or isinstance(hour, bool) or not (0 <= hour <= 23):
            raise ValueError("hour_of_day must be integer 0..23.")
        lat = float(evt["lat"])
        lng = float(evt["lng"])
        if not (pilot.min_lat <= lat <= pilot.max_lat and pilot.min_lng <= lng <= pilot.max_lng):
            raise ValueError("Event coordinate outside pilot zone bounding box.")


class Database:
    def __init__(self, db_path: Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.init_schema()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def init_schema(self) -> None:
        with self.connect() as conn:
            conn.executescript(SCHEMA_SQL)

    def insert_ride(self, payload: Dict[str, Any], pilot: PilotBounds, min_trim_meters: int = 300) -> Dict[str, Any]:
        validate_ride_payload(payload, pilot, min_trim_meters)
        rider_id = str(payload["rider_pseudo_id"])
        token_hash = hash_deletion_token(str(payload["deletion_token"]))
        is_sim_int = 1 if payload["is_simulated"] else 0

        with self.connect() as conn:
            existing_rider = conn.execute(
                "SELECT deletion_token_hash FROM riders WHERE rider_pseudo_id = ?",
                (rider_id,),
            ).fetchone()

            if existing_rider is None:
                conn.execute(
                    "INSERT INTO riders (rider_pseudo_id, deletion_token_hash, created_at_ms) VALUES (?, ?, ?)",
                    (rider_id, token_hash, int(payload["started_at_ms"])),
                )
            elif not hmac.compare_digest(existing_rider["deletion_token_hash"], token_hash):
                raise PermissionError("Deletion token does not match existing rider record.")

            conn.execute(
                """
                INSERT INTO rides (
                    ride_id, rider_pseudo_id, started_at_ms, duration_sec,
                    distance_km, trimmed_distance_km, trim_start_m, trim_end_m,
                    mode, mount_mode, is_simulated
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(payload["ride_id"]),
                    rider_id,
                    int(payload["started_at_ms"]),
                    int(payload["duration_sec"]),
                    float(payload["distance_km"]),
                    float(payload["trimmed_distance_km"]),
                    float(payload["trim_start_m"]),
                    float(payload["trim_end_m"]),
                    str(payload["mode"]),
                    str(payload["mount_mode"]),
                    is_sim_int,
                ),
            )

            events_inserted = 0
            for evt in payload.get("events", []):
                cell_id, min_lat, min_lng, max_lat, max_lng = lat_lng_to_cell(
                    float(evt["lat"]), float(evt["lng"]), pilot
                )
                center_lat = round((min_lat + max_lat) / 2.0, 6)
                center_lng = round((min_lng + max_lng) / 2.0, 6)
                # Note: raw lat/lng are NEVER stored in SQLite; only grid cell centers are saved.
                conn.execute(
                    """
                    INSERT INTO ride_events (
                        event_id, ride_id, rider_pseudo_id, event_type, severity,
                        mode, timestamp_ms, hour_of_day, cell_id, cell_center_lat,
                        cell_center_lng, is_simulated
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(evt["event_id"]),
                        str(payload["ride_id"]),
                        rider_id,
                        str(evt["event_type"]),
                        str(evt["severity"]),
                        str(evt["mode"]),
                        int(evt["timestamp_ms"]),
                        int(evt["hour_of_day"]),
                        cell_id,
                        center_lat,
                        center_lng,
                        is_sim_int,
                    ),
                )
                events_inserted += 1

        return {
            "ride_id": str(payload["ride_id"]),
            "events_stored": events_inserted,
            "is_simulated": bool(payload["is_simulated"]),
            "raw_gps_stored": False,
        }

    def get_hotspots(
        self,
        pilot: PilotBounds,
        is_simulated: bool,
        min_events: int = 5,
        min_riders: int = 3,
        hour_filter: Optional[int] = None,
        event_type_filter: Optional[str] = None,
        mode_filter: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT event_id, rider_pseudo_id, event_type, severity, mode,
                       hour_of_day, cell_id, cell_center_lat, cell_center_lng, is_simulated
                FROM ride_events
                WHERE is_simulated = ?
                """,
                (1 if is_simulated else 0,),
            ).fetchall()

        result = aggregate_hotspots_k_anonymous(
            [dict(r) for r in rows],
            pilot=pilot,
            min_events=min_events,
            min_riders=min_riders,
            hour_filter=hour_filter,
            event_type_filter=event_type_filter,
            mode_filter=mode_filter,
        )
        result["is_simulated"] = is_simulated
        result["pilot_zone"] = {"city": pilot.city, "area": pilot.area}
        return result

    def get_trends(self, is_simulated: bool) -> Dict[str, Any]:
        with self.connect() as conn:
            summary_row = conn.execute(
                """
                SELECT COUNT(*) AS ride_count,
                       COUNT(DISTINCT rider_pseudo_id) AS rider_count,
                       COALESCE(SUM(distance_km), 0) AS total_km
                FROM rides
                WHERE is_simulated = ?
                """,
                (1 if is_simulated else 0,),
            ).fetchone()
            daily_rows = conn.execute(
                """
                SELECT date(r.started_at_ms / 1000, 'unixepoch') AS day,
                       SUM(r.distance_km) AS km,
                       COUNT(e.event_id) AS events
                FROM rides r
                LEFT JOIN ride_events e ON e.ride_id = r.ride_id
                WHERE r.is_simulated = ?
                GROUP BY day
                ORDER BY day ASC
                """,
                (1 if is_simulated else 0,),
            ).fetchall()

        series: List[Dict[str, Any]] = []
        for r in daily_rows:
            km = float(r["km"] or 0.0)
            evts = int(r["events"] or 0)
            series.append(
                {
                    "day": str(r["day"]),
                    "distance_km": round(km, 2),
                    "event_count": evts,
                    "events_per_100_km": round((evts / km) * 100.0, 1) if km > 0 else 0.0,
                }
            )

        return {
            "is_simulated": is_simulated,
            "ride_count": int(summary_row["ride_count"]),
            "unique_riders": int(summary_row["rider_count"]),
            "total_km": round(float(summary_row["total_km"]), 2),
            "series": series,
        }

    def delete_rider_data(self, rider_pseudo_id: str, deletion_token: str) -> Dict[str, Any]:
        """Verifies cryptographic deletion token and cascades deletion across all tables."""
        with self.connect() as conn:
            rider = conn.execute(
                "SELECT deletion_token_hash FROM riders WHERE rider_pseudo_id = ?",
                (rider_pseudo_id,),
            ).fetchone()
            if rider is None:
                raise KeyError("Rider record not found.")

            presented_hash = hash_deletion_token(deletion_token)
            if not hmac.compare_digest(rider["deletion_token_hash"], presented_hash):
                raise PermissionError("Invalid deletion token.")

            deleted_events = conn.execute(
                "SELECT COUNT(*) AS c FROM ride_events WHERE rider_pseudo_id = ?",
                (rider_pseudo_id,),
            ).fetchone()["c"]
            deleted_rides = conn.execute(
                "SELECT COUNT(*) AS c FROM rides WHERE rider_pseudo_id = ?",
                (rider_pseudo_id,),
            ).fetchone()["c"]

            # Explicit cascade + FK ON DELETE CASCADE safety
            conn.execute("DELETE FROM ride_events WHERE rider_pseudo_id = ?", (rider_pseudo_id,))
            conn.execute("DELETE FROM rides WHERE rider_pseudo_id = ?", (rider_pseudo_id,))
            conn.execute("DELETE FROM riders WHERE rider_pseudo_id = ?", (rider_pseudo_id,))

        return {
            "deleted_rider": True,
            "deleted_rides": int(deleted_rides),
            "deleted_events": int(deleted_events),
        }
