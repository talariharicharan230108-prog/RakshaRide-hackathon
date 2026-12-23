"""Strict Pydantic v2 schemas for RakshaRide API endpoints."""

from __future__ import annotations

from enum import Enum
from typing import List

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .config import load_settings


class ContextModeEnum(str, Enum):
    clear = "clear"
    night = "night"
    rain = "rain"
    night_rain = "night_rain"


class EventTypeEnum(str, Enum):
    harshBrake = "harshBrake"
    harshAccel = "harshAccel"
    sharpTurn = "sharpTurn"
    highSpeedBurst = "highSpeedBurst"
    roughRoad = "roughRoad"


class SeverityEnum(str, Enum):
    caution = "caution"
    risky = "risky"


class MountModeEnum(str, Enum):
    mount = "mount"
    pocket = "pocket"
    simulated = "simulated"


class EventUploadSchema(BaseModel):
    """Single detected event — bucketed into a grid cell server-side; raw point discarded."""

    model_config = ConfigDict(extra="forbid", strict=False)

    event_id: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    event_type: EventTypeEnum
    severity: SeverityEnum
    mode: ContextModeEnum
    timestamp_ms: int = Field(ge=1_500_000_000_000, le=4_102_444_800_000)
    hour_of_day: int = Field(ge=0, le=23)
    lat: float
    lng: float

    @model_validator(mode="after")
    def validate_pilot_bounds(self) -> "EventUploadSchema":
        pilot = load_settings().pilot
        if not (pilot.min_lat <= self.lat <= pilot.max_lat and pilot.min_lng <= self.lng <= pilot.max_lng):
            raise ValueError(
                f"Coordinate ({self.lat}, {self.lng}) outside pilot zone "
                f"{pilot.city}, {pilot.area} bounds."
            )
        return self


class RideUploadSchema(BaseModel):
    """Opt-in trimmed ride summary upload. Never accepts names, phones, or raw GPS traces."""

    model_config = ConfigDict(extra="forbid", strict=False)

    ride_id: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    rider_pseudo_id: str = Field(pattern=r"^rr_[a-f0-9]{16,64}$")
    deletion_token: str = Field(min_length=24, max_length=128)
    started_at_ms: int = Field(ge=1_500_000_000_000, le=4_102_444_800_000)
    duration_sec: int = Field(ge=1, le=86_400)
    distance_km: float = Field(ge=0.0, le=500.0)
    trimmed_distance_km: float = Field(ge=0.0, le=500.0)
    trim_start_m: float = Field(ge=300.0, le=50_000.0)
    trim_end_m: float = Field(ge=300.0, le=50_000.0)
    mode: ContextModeEnum
    mount_mode: MountModeEnum
    is_simulated: bool
    events: List[EventUploadSchema] = Field(default_factory=list, max_length=200)


class DeleteDataSchema(BaseModel):
    """Token-verified Delete My Data request."""

    model_config = ConfigDict(extra="forbid", strict=False)

    rider_pseudo_id: str = Field(pattern=r"^rr_[a-f0-9]{16,64}$")
    deletion_token: str = Field(min_length=24, max_length=128)
