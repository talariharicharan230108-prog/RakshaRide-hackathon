# Responsible Design Charter (`RESPONSIBLE_DESIGN.md`)

Safety tools fail when riders feel policed, rushed, or judged. RakshaRide encodes ethics directly into its UI, API schema, and scoring math.

---

## 1. What the 0–100 Safety Score IS and IS NOT

- **IS:** A private, self-awareness mirror showing smoothness trends across your own rides, normalized per 100 km, with an **expandable transparent formula** (exact weights, event deductions, and context multipliers).
- **IS NOT insurance pricing:** Never shared with insurers, underwriting platforms, or brokers.
- **IS NOT surveillance:** No names, phone numbers, emails, employer dashboards, or live location tracking exist anywhere in the backend schema.
- **IS NOT a speed or productivity target:** Never compares riders on leaderboards, never rewards faster arrival times, and withholds scores completely under `1.0 km` to avoid noisy judgments.

*(This card is rendered permanently inside the `Summary` screen.)*

---

## 2. Calm Coaching Without Delivery-Time Pressure

- Rule-based tips in `src/lib/coach.ts` are **deterministic** (no black-box LLM hallucinations) and unit-tested (`src/lib/__tests__/coach.test.ts`) against banned urgency language (`/faster|delivery time|quota|beat your record|hurry|rush/i`).
- Tips focus strictly on **comfort, following margin, wet-road grip, and junction scanning**.
- `"Too little data"` empty states and sample-gated week-over-week badges prevent misleading feedback on 1-ride samples.

---

## 3. Suppression Transparency & Civic Governance

- Every map query returns and visibly badges **`X cells hidden for k-anonymity`** so operators always see what privacy removed instead of assuming empty streets are perfectly safe.
- The **Fleet Safety Dashboard** embeds a permanent **"How this must & must not be used"** panel defining permitted uses (lighting, pothole repair, junction design, offline rider warnings) and prohibited uses (ranking, penalties, ticketing, insurance, un-trimmed home/work exposure).

---

## 4. Honest AI & Synthetic Data Disclosure

- Every synthetic ride, event, hotspot cell, voice cue, and Phase 6 metric carries `is_simulated: true` in code, JSON, SQLite, and UI (`SIMULATED` / `SIM` badges).
- `Real` and `SIMULATED` datasets are strictly separated in both API queries and the Dashboard toggle — `Real` cleanly shows an empty state rather than borrowing fake points.
- Known weaknesses (e.g., pocket-mode `0.155` Macro F1 on the un-filtered synthetic baseline, `78.75 FP/hr`) are published upfront in [LIMITATIONS.md](LIMITATIONS.md) and [eval/REPORT.md](eval/REPORT.md).
