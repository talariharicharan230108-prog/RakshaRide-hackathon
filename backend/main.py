"""Hardened FastAPI server for RakshaRide Phase 5."""

from __future__ import annotations

import sqlite3
from typing import Optional

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import BackendSettings, load_settings
from .db import Database
from .rate_limiter import SlidingWindowRateLimiter
from .schemas import DeleteDataSchema, EventTypeEnum, RideUploadSchema


def create_app(db_path_override: str | None = None) -> FastAPI:
    settings: BackendSettings = load_settings(db_path_override)
    db = Database(settings.db_path)
    limiter = SlidingWindowRateLimiter()

    app = FastAPI(
        title="RakshaRide Privacy-First Safety API",
        version="0.5.0",
        docs_url="/api/docs",
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.db = db
    app.state.limiter = limiter

    # Strict CORS allowlist (wildcard '*' is stripped by load_settings).
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Deletion-Token"],
        max_age=600,
    )

    @app.middleware("http")
    async def security_headers_and_size_limit(request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > settings.max_payload_bytes:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": f"Payload exceeds {settings.max_payload_bytes} byte limit."},
                    )
            except ValueError:
                return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})

        response: Response = await call_next(request)
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none';"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
        return response

    def _client_key(request: Request, token_prefix: str = "") -> str:
        ip = request.client.host if request.client else "unknown"
        return f"{ip}:{token_prefix[:16]}"

    @app.get("/api/v1/health")
    def health() -> dict:
        return {
            "status": "ok",
            "version": "0.5.0",
            "pilot_zone": {
                "city": settings.pilot.city,
                "area": settings.pilot.area,
                "center": {"lat": settings.pilot.center_lat, "lng": settings.pilot.center_lng},
            },
            "privacy": {
                "geofence_trim_m": settings.geofence_trim_meters,
                "k_min_events": settings.k_min_events,
                "k_min_riders": settings.k_min_riders,
                "raw_gps_accepted": False,
            },
        }

    @app.post("/api/v1/rides", status_code=201)
    def upload_ride(body: RideUploadSchema, request: Request) -> dict:
        key = _client_key(request, f"write:{body.rider_pseudo_id}")
        allowed, retry_after = limiter.allow(key, settings.write_rate_limit_per_min)
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded for ride uploads.",
                headers={"Retry-After": str(retry_after)},
            )

        try:
            payload = body.model_dump(mode="json")
            # Enum values dumped cleanly as strings
            return db.insert_ride(payload, settings.pilot, settings.geofence_trim_meters)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=409, detail="Duplicate ride_id or event_id.") from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.get("/api/v1/hotspots")
    def get_hotspots(
        is_simulated: bool = Query(default=True, description="Strict Real vs SIMULATED separation"),
        hour: Optional[int] = Query(default=None, ge=0, le=23),
        event_type: Optional[EventTypeEnum] = Query(default=None),
        mode: Optional[str] = Query(default="all", pattern=r"^(all|clear|night|rain|night_rain)$"),
    ) -> dict:
        return db.get_hotspots(
            pilot=settings.pilot,
            is_simulated=is_simulated,
            min_events=settings.k_min_events,
            min_riders=settings.k_min_riders,
            hour_filter=hour,
            event_type_filter=event_type.value if event_type else None,
            mode_filter=mode,
        )

    @app.get("/api/v1/trends")
    def get_trends(
        is_simulated: bool = Query(default=True, description="Strict Real vs SIMULATED separation"),
    ) -> dict:
        return db.get_trends(is_simulated=is_simulated)

    @app.delete("/api/v1/data")
    def delete_my_data(body: DeleteDataSchema, request: Request) -> dict:
        key = _client_key(request, f"delete:{body.rider_pseudo_id}")
        allowed, retry_after = limiter.allow(key, settings.delete_rate_limit_per_min)
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded for deletion requests.",
                headers={"Retry-After": str(retry_after)},
            )

        try:
            return db.delete_rider_data(body.rider_pseudo_id, body.deletion_token)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc

    return app


try:
    app = create_app()
except Exception:
    # Allows importing module metadata cleanly if env differs during inspection.
    app = None  # type: ignore[assignment]
