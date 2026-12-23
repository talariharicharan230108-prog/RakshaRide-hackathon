"""Spatial grid bucketing and strict k-anonymity enforcement."""

from __future__ import annotations

import math
from typing import Any, Dict, Iterable, List, Optional, Tuple

from .config import PilotBounds

METERS_PER_DEG_LAT = 111_194.9266


def cell_step_degrees(center_lat: float, cell_meters: int) -> Tuple[float, float]:
    """Converts a square cell size in meters into (dlat, dlng) degrees near center_lat."""
    dlat = cell_meters / METERS_PER_DEG_LAT
    cos_lat = max(0.1, math.cos(math.radians(center_lat)))
    dlng = cell_meters / (METERS_PER_DEG_LAT * cos_lat)
    return dlat, dlng


def lat_lng_to_cell(
    lat: float,
    lng: float,
    pilot: PilotBounds,
) -> Tuple[str, float, float, float, float]:
    """Maps a pilot-zone coordinate into a deterministic grid cell ID and bounding box."""
    dlat, dlng = cell_step_degrees(pilot.center_lat, pilot.grid_cell_meters)
    row = math.floor((lat - pilot.min_lat) / dlat)
    col = math.floor((lng - pilot.min_lng) / dlng)
    cell_min_lat = pilot.min_lat + row * dlat
    cell_min_lng = pilot.min_lng + col * dlng
    cell_max_lat = cell_min_lat + dlat
    cell_max_lng = cell_min_lng + dlng
    cell_id = f"g_{row}_{col}"
    return (
        cell_id,
        round(cell_min_lat, 6),
        round(cell_min_lng, 6),
        round(cell_max_lat, 6),
        round(cell_max_lng, 6),
    )


def aggregate_hotspots_k_anonymous(
    rows: Iterable[Dict[str, Any]],
    pilot: PilotBounds,
    min_events: int = 5,
    min_riders: int = 3,
    hour_filter: Optional[int] = None,
    event_type_filter: Optional[str] = None,
    mode_filter: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Aggregates event rows into spatial grid cells and suppresses EVERY cell that fails
    `event_count >= min_events AND unique_rider_count >= min_riders`.

    Always returns `suppressed_count` explicitly so dashboards can show privacy suppression.
    """
    grouped: Dict[str, Dict[str, Any]] = {}

    for row in rows:
        event_hour = int(row["hour_of_day"])
        if hour_filter is not None and event_hour != hour_filter:
            continue
        event_type = str(row["event_type"])
        if event_type_filter and event_type != event_type_filter:
            continue
        event_mode = str(row["mode"])
        if mode_filter and mode_filter != "all":
            if mode_filter == "night" and event_mode not in ("night", "night_rain"):
                continue
            elif mode_filter == "rain" and event_mode not in ("rain", "night_rain"):
                continue
            elif mode_filter not in ("night", "rain") and event_mode != mode_filter:
                continue

        cell_id = str(row["cell_id"])
        if cell_id not in grouped:
            lat = float(row["cell_center_lat"])
            lng = float(row["cell_center_lng"])
            _, min_lat, min_lng, max_lat, max_lng = lat_lng_to_cell(lat, lng, pilot)
            grouped[cell_id] = {
                "cell_id": cell_id,
                "center_lat": round((min_lat + max_lat) / 2.0, 6),
                "center_lng": round((min_lng + max_lng) / 2.0, 6),
                "bounds": {
                    "min_lat": min_lat,
                    "min_lng": min_lng,
                    "max_lat": max_lat,
                    "max_lng": max_lng,
                },
                "event_count": 0,
                "riders": set(),
                "type_counts": {},
                "mode_counts": {},
                "is_simulated": bool(row["is_simulated"]),
            }

        bucket = grouped[cell_id]
        bucket["event_count"] += 1
        bucket["riders"].add(str(row["rider_pseudo_id"]))
        bucket["type_counts"][event_type] = bucket["type_counts"].get(event_type, 0) + 1
        bucket["mode_counts"][event_mode] = bucket["mode_counts"].get(event_mode, 0) + 1
        # Conservative tagging: never mix real and simulated silently.
        bucket["is_simulated"] = bucket["is_simulated"] or bool(row["is_simulated"])

    cells: List[Dict[str, Any]] = []
    suppressed_count = 0

    for bucket in grouped.values():
        unique_riders = len(bucket["riders"])
        event_count = bucket["event_count"]
        if event_count < min_events or unique_riders < min_riders:
            suppressed_count += 1
            continue

        top_event_type = max(bucket["type_counts"].items(), key=lambda kv: kv[1])[0]
        cells.append(
            {
                "cell_id": bucket["cell_id"],
                "center_lat": bucket["center_lat"],
                "center_lng": bucket["center_lng"],
                "bounds": bucket["bounds"],
                "event_count": event_count,
                "unique_riders": unique_riders,
                "top_event_type": top_event_type,
                "type_counts": bucket["type_counts"],
                "mode_counts": bucket["mode_counts"],
                "is_simulated": bucket["is_simulated"],
                "cue_text": "Busy junction ahead, ease off",
            }
        )

    cells.sort(key=lambda c: (-c["event_count"], c["cell_id"]))

    return {
        "cells": cells,
        "exposed_count": len(cells),
        "suppressed_count": suppressed_count,
        "k_min_events": min_events,
        "k_min_riders": min_riders,
    }
