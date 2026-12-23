# Security & Privacy Architecture (`SECURITY.md`)

RakshaRide is built around **Privacy by Design** so neither the server operator nor a fleet manager can reconstruct where a rider lives, works, or rides.

---

## 1. Threat Model

| Asset / Threat | Mitigation in Code |
|---|---|
| **Home / work endpoint exposure** | Client-side **300 m start/end geofence trimming** (`src/lib/privacy.ts:trimGeofenceEndpoints`) runs *before* storage/upload; rides `< 600 m` drop all points. Server independently rejects `trim_start_m < 300` or `trim_end_m < 300`. |
| **Single-rider re-identification on map** | Server enforces **k-anonymity (`>= 5 events AND >= 3 unique riders`)** per `250 m` grid cell (`backend/k_anonymity.py`) *after* all query filters. Suppressed cells are counted and surfaced explicitly (`suppressed_count`). Client re-checks the same floor before speaking hotspot cues (`src/lib/hotspots.ts`). |
| **Identity linkage / PII leakage** | Zero names, emails, phone numbers, device serials, or raw GPS traces are accepted or stored. Riders use cryptographically random, rotatable **pseudonymous IDs** (`rr_<24 hex>` via Web Crypto `getRandomValues`). Raw event coords are bucketed into `250 m` grid cell centers server-side and discarded immediately. |
| **Unauthorized cross-rider deletion** | `DELETE /api/v1/data` requires the locally generated cryptographic deletion token (`>= 24 chars`). Server compares SHA-256 hashes in constant time (`hmac.compare_digest`), cascading across `ride_events`, `rides`, and `riders` with SQLite `PRAGMA foreign_keys = ON`. |
| **Malformed payloads / injection / abuse** | Pydantic v2 strict models (`extra="forbid"`, enums, pilot bounding box `17.430..17.468, 78.368..78.414`, event cap `<= 200`), `413` payload size limit (`65,536` bytes), **100% parameterized SQLite queries**, and sliding-window rate limiting (`30 writes/min`, `10 deletes/min`). |
| **XSS / clickjacking / data exfiltration** | Security headers middleware sets `Content-Security-Policy: default-src 'self'; frame-ancestors 'none';`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`. Strict CORS allowlist strips wildcard `*`. Client uses zero `dangerouslySetInnerHTML`, zero `eval`, string sanitization (`sanitizeText`), and runtime JSON schema validation (`parseValidatedJson`). |
| **Silent synthetic data mixing** | Every synthetic record carries `is_simulated: true` in DB, API responses, JSON caches, and UI badges (`SIMULATED`). Queries filter strictly by `is_simulated` so Real and `SIMULATED` datasets never mix silently. |

---

## 2. Consent & Opt-In Sync

- **Default OFF:** `raksharide.config.json` sets `optInSyncDefault: false`. Fresh installs stay 100% local-only until a rider explicitly toggles **Opt-in anonymous sync** on the `Privacy` tab.
- **No secret keys in repository:** `.env` and `*.db` files are gitignored; [.env.example](.env.example) documents safe local configuration variables (`VITE_API_BASE_URL`, `VITE_ENABLE_SYNC`).

---

## 3. Known Security Hardening Next Steps (Pre-Production)

- Replace the in-memory `SlidingWindowRateLimiter` with Redis/shared storage before running multi-worker FastAPI deployments.
- Put FastAPI behind TLS termination (`HTTPS` only) with `Strict-Transport-Security` enabled at the reverse proxy.
- Run `pytest backend/tests/test_api_and_kanonymity.py -v` in a `pip`-enabled Python 3.11–3.13 CI container (Windows Application Control blocked venv creation in the hackathon build environment).
- Add automated dependency scanning (`npm audit`, `pip-audit`) for transitive dev dependencies.
