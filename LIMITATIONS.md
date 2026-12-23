# RakshaRide — Limitations & Honest Evaluation Boundaries

This document explicitly lists what RakshaRide **cannot** guarantee today so judges, riders, and pilot partners evaluate the system honestly.

## 1. Dataset & Sample Size Limits
- **No real road-trial dataset collected yet:** Phase 6 headline metrics in `eval/REPORT.md` are computed on a **deterministic `SIMULATED` benchmark** (`20` synthetic rides, `~2.67` total hours, `is_simulated: true`), not live road recordings.
- **No real rider nudge feedback collected yet:** The aggregate nudge `"useful"` rate is reported as `"No real rider feedback collected yet"` until field riders tag nudges in production.
- **Small pilot scale:** Even once replaced with 20–50 real sessions, bootstrap 95% confidence intervals remain wide — per-event-type claims should not be extrapolated city-wide without larger multi-rider cohorts.

## 2. Low-Speed & Performed Manoeuvres
- Thresholds in `src/lib/detector.ts` are heuristic physics cutoffs calibrated for urban two-wheeler cruising (`20–55 km/h`), **not** crash detection or high-speed highway riding.
- Deliberately performed safe-test manoeuvres (controlled braking in empty lots, weaving around cones) do not fully capture sudden real-world hazards like auto-rickshaw cut-ins, wrong-side traffic, or pedestrian darts.

## 3. Explicit List of Untested Conditions
The following conditions have **NOT** been field-tested on Indian roads yet:
- Heavy monsoon downpours, waterlogged roads, and flooded underpasses.
- Dense stop-and-go peak traffic (< 10 km/h crawling).
- Highway / Outer Ring Road sustained speeds (> 70 km/h).
- Pillion passengers or heavy delivery top-boxes changing bike dynamics.
- Electric vs geared vs CVT scooter suspension/torque differences.
- Loose handlebar mounts, cheap vibrating phone holders, or rain-pouch capacitive interference.
- Two-wheeler riders wearing Bluetooth helmet intercoms in noisy traffic (Web Speech intelligibility).
- Night glare, unlit rural roads, and steep ghat/hill climbs.

## 4. GPS Multipath & Urban Canyon Errors
- High-rise corridors in areas like **Hyderabad, Madhapur / HITEC City** and elevated metro viaducts cause GPS multipath jumps (`10–50 m`).
- Without sensor-fusion (Kalman filter combining IMU + barometer + GPS speed), multipath jumps can inflate ride distance, distort `< 1 km` gating, or cause false speed-surge events and noisy hotspot cell assignment.
- Likewise, the **300 m geofence trim** relies on GPS cumulative path length; heavy urban drift near trip start/end can slightly alter trim point selection (our implementation conservatively trims **≥ 300 m**).

## 5. PWA Background Throttling
- Progressive Web Apps running in mobile browsers are aggressively throttled or suspended when the screen locks or the user switches to navigation/delivery apps.
- Screen Wake Lock (`navigator.wakeLock`) mitigates this only while RakshaRide remains the foreground tab.

## 6. iOS Safari Constraints
- `DeviceMotionEvent` requires an explicit user-gesture permission prompt (`requestPermission()`) on iOS Safari.
- iOS Safari historically restricts or pauses Screen Wake Lock in standalone Home Screen PWAs across older versions and clears unvisited WebKit storage under storage pressure.
- Web Speech API voices and background audio cues behave inconsistently when the hardware mute switch is engaged or another media app holds audio focus.

## 7. Battery & Thermal Impact
- Continuous high-accuracy GPS (`enableHighAccuracy: true`), foreground screen Wake Lock, and 1 Hz HUD rendering increase battery draw and phone heating in summer sunlight inside handlebar mounts.
- A production field pilot must measure real mAh/hour draw across representative mid-range Android devices (`₹10k–₹18k` segment) and add battery-saver throttling.

## 8. Privacy & Security Caveats
- The Phase 5 backend rate limiter is in-memory per process (suitable for single-worker demos; production needs a shared store like Redis).
- FastAPI/Pydantic/pytest integration tests were authored and syntax-checked, and core DB/k-anonymity/rate-limit/delete logic passed stdlib `unittest` (6/6), but the FastAPI HTTP layer itself still requires one smoke run in a `pip`-enabled Python environment.
- k-anonymity (`>= 5 events` AND `>= 3 unique riders`) reduces re-identification risk on sparse streets, though extreme temporal filtering in a tiny pilot could still narrow context — future releases should apply minimum thresholds after *all* query filters combined (already enforced in `k_anonymity.py`) plus periodic noise/rounding review.
