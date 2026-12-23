# RakshaRide — Hackathon Pitch Deck Outline (`PITCH_OUTLINE.md`)

**Format:** 7 tight slides (~3 minutes max or 2-minute live demo + Q&A)

---

### Slide 1 · Title & Hook
- **RakshaRide:** Privacy-first, offline-capable safe-riding cockpit for two-wheeler riders in India.
- **Pilot Zone:** Hyderabad, Madhapur (`17.4483, 78.3915`).
- Tagline: *Calm coaching for riders. Anonymous corridor fixes for cities. Zero surveillance.*

### Slide 2 · The Problem
- Two-wheeler riders face dense junctions, sudden braking, wet grip hazards, and rough patches daily.
- Existing telematics apps fail riders for 3 reasons:
  1. Invasive tracking (raw GPS, names/phones, home/work leakage).
  2. Hostile incentives (leaderboards, speed/delivery-time pressure, insurance penalties).
  3. Break offline in basement garages, low-network zones, and budget phones.

### Slide 3 · Live Product (Built & Running Offline)
- **Zero-scroll Ride HUD:** Status Ring, massive tabular speed, Wake Lock fallback, 4 s Undo stop button.
- **Transparent Summary & Coach:** 0–100 score w/ expandable formula, **"What this score is NOT"**, Useful/Not useful feedback loop, calm rule-based tips (inline SVG charts, zero CDN).
- **Offline Voice Heads-Up:** Pre-cached k-anonymous cells trigger `"Busy junction ahead, ease off"` via Web Speech API + visual banner fallback with 60 s cooldown.

### Slide 4 · Privacy & Security Moat (By Architecture, Not Promises)
- **Client 300 m geofence trim** before storage/upload (verified independently; `< 600 m` rides dropped completely).
- **Opt-in sync default OFF**, rotating `rr_<hex>` pseudonymous IDs, zero PII, zero raw GPS stored server-side.
- **k-Anonymity Gate:** `>= 5 events AND >= 3 unique riders` per `250 m` grid cell, with visible **`3 cells hidden for k-anonymity`** suppression pill.
- **Hardened FastAPI + SQLite:** Pydantic v2 `extra="forbid"`, Madhapur bounding box, parameterized queries, rate limiting, strict CORS allowlist, CSP/`nosniff`/`DENY` headers, and token-verified cascading **`DELETE /api/v1/data`**.

### Slide 5 · Fleet Safety Dashboard & Responsible Governance
- Bundled Leaflet + OSM hotspot map, hour/type/condition filters, unmistakable **Real vs SIMULATED** toggle, events/100 km trend.
- Embedded **"How this must & must not be used"** charter: lighting/potholes/junction fixes = YES; rider ranking/penalties/insurance/speed quotas = NO.

### Slide 6 · Honest Evaluation Lab (`SIMULATED` Benchmark — Zero Cherry-Picking)
- Exact same TypeScript detector (`src/lib/detector.ts`) executed via CLI, split **BY RIDE** (12 tuning / 8 held-out test, zero leakage).
- Held-out overall: Macro F1 **`0.314`** (95% CI `[0.185, 0.440]`), `78.75 FP/hr`; Nudge useful rate: *"No real rider feedback collected yet."*
- **Key Engineering Discovery — Mount vs Pocket Gap:**
  - Handlebar Mount: Macro F1 **`0.512`** (`45.0 FP/hr`)
  - Pocket: Macro F1 **`0.155`** (`112.5 FP/hr`)
- Actionable fix before field rollout: low-pass IMU filtering + multi-sample persistence + FP/hr-capped tuning.

### Slide 7 · 6-Week Madhapur Pilot Plan & Ask
- **30 volunteer riders · 6 weeks · ~₹24k–₹40k budget** (small VM, TLS, 20 handlebar mounts, modest rider stipends).
- Week 1–3: Replace `SIMULATED` benchmark with labeled real rides & filter pocket noise.
- Week 4–6: Live calm cues + real **Useful Rate %** + anonymized corridor brief for local civic engineers.
- **Close:** *Every claim in this repo is reproducible in 5 commands and honestly labeled when simulated.*
