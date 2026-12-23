# RakshaRide — 2-Minute Live Demo Script (`DEMO_SCRIPT.md`)

Everything runs **100% locally** from this repository — zero internet or external API keys required.

**Pre-Demo Setup (10 seconds before presenting):**
```powershell
npm run preview -- --host 127.0.0.1 --port 4173
```
Have two tabs ready:
1. Mobile viewport (`390×844`): `http://127.0.0.1:4173/`
2. Desktop viewport (`1280×800`): `http://127.0.0.1:4173/?view=dashboard`

---

## 0:00–0:20 · Hook & Problem
> "Two-wheeler riders in Hyderabad navigate chaotic junctions, potholes, and rain — yet safety apps either spy on riders with GPS tracking or nag them with delivery-speed targets. **RakshaRide** is a privacy-first, offline-capable safe-riding cockpit built for **Hyderabad, Madhapur**."

## 0:20–0:45 · Pre-Ride & Zero-Scroll Ride HUD (`390×844`)
1. On **`Ride`**, point out the 5-item checklist, auto Night/Rain badge, and `300 m privacy trim active`.
2. Tap **Skip & Start Ride**.
3. Show the uncluttered **Ride Mode HUD**: massive tabular speed inside the animated **Status Ring**, `Smooth` / `Ease Off` badge, streak timer, Wake Lock fallback, and **one** bottom **Stop Ride** button.
4. Tap **Stop Ride** → point out the **4-second Undo toast** preventing accidental stops.

## 0:45–1:10 · Transparent Summary & Nudge Feedback Loop
1. Switch to the seeded `3.47 km` ride on **`Summary`** (note the `SIM` badge — honest labeling!).
2. Expand **Formula breakdown (transparent weights)** showing exact deductions and context multiplier.
3. Point to the **"What this score is NOT"** card (not insurance, not surveillance, not a speed target).
4. Tap **Useful** on a nudge → watch the aggregate **Useful Rate %** update live.
5. Expand one event in **Event Timeline** to show raw IMU signals & triggered thresholds.

## 1:10–1:30 · Offline Hotspot Voice Cue (`Replay` Tab)
1. Open **`Replay`** → point out **`7 cached k-anonymous cells`**. *(Mention it works even in Airplane Mode via Service Worker + `localStorage`.)*
2. Click **Jump to Hotspot & Test Cue**.
3. Hear/show the calm cue: **`"Busy junction ahead, ease off"`** (`cell g_8_9`, `13 events / 8 riders`, `60 s` cooldown).

## 1:30–1:50 · Fleet Safety Dashboard (`1280×800`, `/?view=dashboard`)
1. Show the bundled **Leaflet + OSM map** of **Madhapur** with dashed pilot boundary and **7 colored k-anonymous cells**.
2. Point out the **`3 cells hidden for k-anonymity`** suppression pill — privacy made visible!
3. Click **`Real`** → honest empty state (`0 exposed`). Switch back to **`SIMULATED`** → never silently mixed.
4. Highlight **"How this must & must not be used"** governance panel + `Events per 100 km` trend.

## 1:50–2:00 · Live `Delete My Data` & Honest Eval Close
1. On mobile **`Privacy`**, show **Opt-in sync (OFF by default)**, rotatable pseudonymous ID (`rr_...`), and deletion token fingerprint.
2. Tap **Delete My Data** → confirm in modal → all local rides vanish & keys rotate live (with token-verified `DELETE /api/v1/data` cascade when backend sync is ON).
3. Close: *"And in `eval/REPORT.md`, we ran our exact TypeScript detector with ride-level splits and bootstrap CIs — honestly reporting a `0.512` Mount vs `0.155` Pocket F1 gap so we know exactly what to fix in our 6-week Madhapur pilot."*
