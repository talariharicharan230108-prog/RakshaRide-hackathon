# Deployment & Field Pilot Plan (`PILOT_PLAN.md`)

**Pilot Zone:** Hyderabad, Madhapur (`17.430–17.468° N, 78.368–78.414° E`) · **Duration:** 6 weeks

---

## 1. Target Users

- **Primary:** Daily two-wheeler commuters (IT park office riders, students) riding between Madhapur, Ayyappa Society, Durgam Cheruvu, and HITEC City.
- **Secondary (optional):** Local gig/fleet safety coordinators seeking **anonymous corridor maintenance insights** — explicitly *not* individual rider surveillance.
- **Civic consumer:** Municipal traffic/roads engineers prioritizing lighting, junction calming, and pothole patching.

---

## 2. Rollout Phases (6 Weeks)

1. **Week 1 — Ethics, Calibration & Consent (25–30 volunteer riders):** Distribute PWA install link, collect signed opt-in consent, run controlled handlebar-mount vs pocket baseline rides with manual ground-truth tagging to replace the `SIMULATED` benchmark in `eval/data/real_sessions.json`.
2. **Week 2–3 — Shadow Mode Tuning:** Collect real rides with passive logging (zero aggressive nudges). Re-run `eval/run_detector_cli.ts` + `eval/analyze_eval.py` with **low-pass IMU filtering** and tune specifically to cap `FP/hr <= 10` on the tuning split before testing on held-out rides.
3. **Week 4–5 — Live Calm Nudges & Offline Voice Cues:** Enable gentle visual/Web Speech cues only for validated k-anonymous cells (`>= 5 events AND >= 3 riders`). Collect real one-tap **Useful / Not useful** feedback directly in Ride Summary.
4. **Week 6 — Civic Review & Go/No-Go:** Publish anonymized corridor brief (with `suppressed_count` transparency) and decide whether to expand to Gachibowli / Jubilee Hills.

---

## 3. Post-Pilot Operations

- Weekly automated DB integrity check verifying zero raw GPS leakage and zero PII fields.
- Bi-weekly threshold drift review (seasonality: dry winter vs monsoon wet grip).
- Clear SLA for **Delete My Data** requests (instant synchronous token-verified cascade via `DELETE /api/v1/data`).
- Sunset policy: automatically purge individual trimmed ride rows older than 90 days while retaining only k-anonymous cell aggregates.

---

## 4. Realistic Pilot Budget (30 Riders · 6 Weeks)

| Line Item | Estimated Cost (INR) | Notes |
|---|---:|---|
| Small cloud VM (1 vCPU, 2 GB RAM, HTTPS proxy) | ₹2,000 – ₹3,500 | Single FastAPI + SQLite/Postgres container |
| Domain + automated TLS (Let's Encrypt) | ₹900 – ₹1,200 | Free cert, annual domain |
| Handlebar phone mounts (20 test riders) | ₹6,000 – ₹10,000 | Basic vibration-damped mounts (₹300–500 each) |
| Volunteer rider fuel / data stipends (30 riders) | ₹15,000 – ₹24,000 | ₹500–800 modest thank-you stipend |
| Error monitoring & backups (free tier) | ₹0 – ₹1,000 | Automated encrypted SQLite snapshots |
| **Total 6-Week Pilot** | **₹23,900 – ₹39,700** | *~$290–$480 USD* |

---

## 5. Key Risks & Mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| High false-positive rate in pocket mode (`112.5 FP/hr` on un-filtered simulated baseline) | High | Default to handlebar mount during pilot; add low-pass filter + 2-sample persistence before turning on pocket nudges. |
| Alert fatigue causing riders to mute/uninstall | Medium | Strict `60 s` per-cell cooldown, `12 s` per-event cooldown, calm tone, and **Useful / Not useful** feedback loop. |
| Sparse cells exposing rider identity in small pilot | Medium | Hard server-side k-anonymity gate (`>= 5 events & >= 3 unique riders`) applied *after* filters + visible `suppressed_count`. |
| Heat / battery drain on budget Android phones | Medium | Optional low-power sampling fallback + screen brightness guidance; benchmark mAh/hr in Week 1. |
| Fleet misuse (ranking/punishing riders) | Low–Med | Architecturally impossible without names/phones/persistent IDs; explicit governance charter embedded inside Dashboard UI. |
