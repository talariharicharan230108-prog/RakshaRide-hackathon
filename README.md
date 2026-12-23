# RakshaRide — Privacy-First, Offline-Capable Safe-Riding Cockpit

**Pilot zone:** Hyderabad, Madhapur (`17.4483, 78.3915`) · **Version:** `0.7.0`

RakshaRide is a two-wheeler safety assistant and civic/fleet corridor intelligence platform built for Indian roads. Riders get a calm, zero-clutter **EV-cockpit HUD**, transparent **0–100 Safety Score**, offline **Web Speech API hotspot cues**, and a rule-based **Weekly Coach** — while **never** collecting names, phone numbers, emails, or raw home/work GPS traces.

> **Honest Data Notice (`SIMULATED`):** All demo rides, seeded hotspot cells (`53` rides / `75` events → `7` exposed, `3` suppressed), and Phase 6 Evaluation Lab metrics (`eval/REPORT.md`) are clearly tagged **`is_simulated: true` / `SIMULATED`**. No real road-trial data or real rider nudge feedback has been collected yet. See [LIMITATIONS.md](LIMITATIONS.md).

---

## Verified 5-Command Quick Start

Run from the repository root in PowerShell / Bash:

```powershell
# 1. Install frontend dependencies & run all unit tests (24/24 Vitest)
npm install; npm test

# 2. Seed deterministic SIMULATED Hyderabad, Madhapur DB + offline PWA snapshot & verify backend tests (6/6 stdlib)
python -m backend.seed_simulated; python -m unittest backend/tests/test_core_stdlib.py -v

# 3. Run the exact TypeScript detector CLI + Python Evaluation Lab (prints honest held-out metrics & SVG plots)
npx --no-install esbuild eval/run_detector_cli.ts --bundle --platform=node --format=esm --outfile=eval/outputs/run_detector_cli.mjs; node eval/outputs/run_detector_cli.mjs; python -m eval.analyze_eval

# 4. Build production bundle (zero external CDNs, bundled Leaflet + icons + SW)
npm run build

# 5. Serve locally (Mobile Cockpit at /, Desktop Fleet Dashboard at /?view=dashboard)
npm run preview -- --host 127.0.0.1 --port 4173
```

*(Optional FastAPI server — run in a standard `pip`-enabled Python 3.11–3.13 environment: `pip install -r backend/requirements.txt && pytest backend/tests/test_api_and_kanonymity.py -v && uvicorn backend.main:app --host 127.0.0.1 --port 8000`.)*

---

## Architecture & Privacy Data Flow

```mermaid
flowchart LR
    subgraph Client["Rider Device (Offline-First PWA)"]
        S["Sensors / Simulated Trace"] --> D["TS Detector (src/lib/detector.ts)"]
        S --> T["300 m Geofence Trim (src/lib/privacy.ts)"]
        T --> L["Local Indexed Storage (Score, Coach, Replay)"]
        C["Cached k-Anonymous Cells (SW + localStorage)"] --> V["Offline Web Speech Cue ('Busy junction ahead, ease off')"]
        D --> V
    end

    subgraph Gate["Opt-In Consent Gate (Default: OFF)"]
        ID["Rotating Pseudonymous ID (rr_<hex>) + Deletion Token"]
    end

    subgraph Server["Hardened FastAPI + SQLite (backend/)"]
        API["POST /api/v1/rides (Pydantic v2 extra=forbid, bounds, rate limit)"]
        DB["SQLite (Grid Cell Centers Only — Zero Raw GPS / PII)"]
        DEL["DELETE /api/v1/data (Token-Verified Cascade)"]
        K["k-Anonymity Gate (>= 5 events AND >= 3 unique riders)"]
        API --> DB
        DEL --> DB
        DB --> K
    end

    subgraph Fleet["Fleet Safety Dashboard (/?view=dashboard)"]
        MAP["Leaflet + OSM Map + Suppressed Count Pill"]
        GOV["Governance: Engineering Fixes Only, Not Surveillance"]
        K -->|"Exposed cells + suppressed_count"| MAP
        K -.->|"Cached snapshot"| C
        MAP --- GOV
    end

    L -->|"Only if opt-in sync ON"| ID --> API
```

---

## Core Screens & Features

| Surface | Path / Tab | Highlights |
|---|---|---|
| **Pre-Ride Briefing & Ride HUD** | `Ride` | 5-item checklist, auto Night/Rain mode, **Skip & Start Ride**, zero-scroll `StatusRing`, Wake Lock fallback, single Stop button (tap w/ 4 s undo or hold). |
| **Ride Summary & Nudge Loop** | `Summary` | Transparent 0–100 formula breakdown, `< 1 km` guard, **What this score is NOT**, one-tap Useful/Not useful feedback + Useful Rate %, tappable raw-signal Event Timeline. |
| **Weekly Coach** | `Coach` | Inline SVG hour-of-day & event-type charts, 2–3 calm rule-based tips (never push speed), sample-gated week-over-week badge. |
| **Trace Replay & Offline Voice Cue** | `Replay` | SVG speed curve scrubber, **Jump to Hotspot & Test Cue**, calm Web Speech API cue (`"Busy junction ahead, ease off"`) with 60 s cooldown + visual banner fallback. |
| **Privacy & Consent** | `Privacy` | 300 m trim status, **Opt-in Sync toggle (default OFF)**, rotatable pseudonymous ID, deletion token fingerprint, **Delete My Data** modal. |
| **Fleet Safety Dashboard** | `Fleet` / `?view=dashboard` | Bundled Leaflet + OSM map, hour/type/condition filters, unmistakable **Real vs SIMULATED** toggle, `X cells hidden for k-anonymity` pill, trend SVG, governance charter. |

---

## Key Repository Documentation

- [SECURITY.md](SECURITY.md) — Threat model, privacy guarantees, endpoint hardening, and secret hygiene.
- [LIMITATIONS.md](LIMITATIONS.md) — Honest engineering boundaries, untested conditions, GPS multipath, and iOS/PWA limits.
- [eval/REPORT.md](eval/REPORT.md) — Held-out Evaluation Lab metrics, bootstrap 95% CIs, Mount vs Pocket gap, and SVG plots.
- [RESPONSIBLE_DESIGN.md](RESPONSIBLE_DESIGN.md) — Non-negotiable product ethics & scoring charter.
- [PILOT_PLAN.md](PILOT_PLAN.md) — Hyderabad, Madhapur field pilot plan, costs, risks, and mitigations.
- [DEMO_SCRIPT.md](DEMO_SCRIPT.md) — Tight 2-minute local hackathon demo script.
- [PITCH_OUTLINE.md](PITCH_OUTLINE.md) — Concise judge-ready pitch deck outline.
- [CREDITS.md](CREDITS.md) — Open-source licenses, OSM attribution, and offline/no-CDN guarantees.
