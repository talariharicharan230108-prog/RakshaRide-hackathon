"""Shared backend configuration loaded from raksharide.config.json and env vars."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Tuple

REPO_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = REPO_ROOT / "raksharide.config.json"


@dataclass(frozen=True)
class PilotBounds:
    min_lat: float
    max_lat: float
    min_lng: float
    max_lng: float
    center_lat: float
    center_lng: float
    city: str
    area: str
    grid_cell_meters: int


@dataclass(frozen=True)
class BackendSettings:
    db_path: Path
    cors_origins: Tuple[str, ...]
    k_min_events: int
    k_min_riders: int
    geofence_trim_meters: int
    max_payload_bytes: int
    write_rate_limit_per_min: int
    delete_rate_limit_per_min: int
    pilot: PilotBounds


def _parse_cors_origins(raw: str) -> Tuple[str, ...]:
    items = [origin.strip() for origin in raw.split(",") if origin.strip()]
    # Security rule: never allow wildcard CORS origins in config.
    safe = tuple(origin for origin in items if origin != "*")
    return safe or ("http://127.0.0.1:5173", "http://127.0.0.1:4173")


def load_settings(db_path_override: str | None = None) -> BackendSettings:
    raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    pz = raw["pilotZone"]
    bounds = pz["bounds"]
    center = pz["center"]
    priv = raw["privacy"]

    default_db = REPO_ROOT / "backend" / "raksharide.db"
    db_path = Path(db_path_override or os.getenv("RAKSHARIDE_DB_PATH") or default_db)

    cors_raw = os.getenv(
        "RAKSHARIDE_CORS_ORIGINS",
        "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173",
    )

    return BackendSettings(
        db_path=db_path,
        cors_origins=_parse_cors_origins(cors_raw),
        k_min_events=int(priv.get("kAnonymityMinEvents", 5)),
        k_min_riders=int(priv.get("kAnonymityMinRiders", 3)),
        geofence_trim_meters=int(priv.get("geofenceTrimMeters", 300)),
        max_payload_bytes=int(os.getenv("RAKSHARIDE_MAX_PAYLOAD_BYTES", "65536")),
        write_rate_limit_per_min=int(os.getenv("RAKSHARIDE_WRITE_RATE_LIMIT", "30")),
        delete_rate_limit_per_min=int(os.getenv("RAKSHARIDE_DELETE_RATE_LIMIT", "10")),
        pilot=PilotBounds(
            min_lat=float(bounds["minLat"]),
            max_lat=float(bounds["maxLat"]),
            min_lng=float(bounds["minLng"]),
            max_lng=float(bounds["maxLng"]),
            center_lat=float(center["lat"]),
            center_lng=float(center["lng"]),
            city=str(pz["city"]),
            area=str(pz["area"]),
            grid_cell_meters=int(pz.get("gridCellMeters", 250)),
        ),
    )
