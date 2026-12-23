# RakshaRide Evaluation Lab Report — SIMULATED

> **Dataset Tag:** `SIMULATED` (`is_simulated: True`) — These metrics come from a **deterministic synthetic benchmark** with injected noise, pocket damping, and hard negatives. They are **NOT** real road-trial results.

- **Detector executed:** `src/lib/detector.ts:detectEventsInTrace` (exact TypeScript code via CLI)
- **Ride-level split (zero leakage):** 12 tuning (60%) / 8 held-out test (40%)
- **Frozen threshold scale (selected on tuning set only):** `0.85×`
- **Aggregate nudge useful rate:** No real rider feedback collected yet

## Held-Out Test Headline Metrics

- **Macro F1:** `0.314` (95% CI: `[0.185, 0.44]`)
- **Micro Precision / Recall / F1:** `0.257` / `0.403` / `0.314`
- **Total False Positives / hr:** `78.75` across `1.07 h`

| Event Type | TP | FP | FN | Precision (95% CI) | Recall (95% CI) | F1 (95% CI) | FP / hr |
|---|---:|---:|---:|---|---|---|---:|
| `harshBrake` | 3 | 17 | 12 | 0.150 [0.0, 0.364] | 0.200 [0.0, 0.556] | 0.171 [0.0, 0.4] | 15.94 |
| `harshAccel` | 3 | 7 | 10 | 0.300 [0.077, 0.571] | 0.231 [0.071, 0.375] | 0.261 [0.083, 0.444] | 6.56 |
| `sharpTurn` | 8 | 30 | 4 | 0.211 [0.053, 0.405] | 0.667 [0.25, 0.941] | 0.320 [0.089, 0.556] | 28.12 |
| `highSpeedBurst` | 4 | 3 | 7 | 0.571 [0.167, 0.917] | 0.364 [0.083, 0.667] | 0.444 [0.111, 0.737] | 2.81 |
| `roughRoad` | 11 | 27 | 10 | 0.289 [0.143, 0.444] | 0.524 [0.3, 0.727] | 0.373 [0.197, 0.533] | 25.31 |

## Mount vs Pocket (Held-Out Test)

- **Handlebar Mount (4 rides):** Macro F1 `0.512`, Precision `0.467`, Recall `0.583`, FP/hr `45.00`
- **Pocket (4 rides):** Macro F1 `0.155`, Precision `0.118`, Recall `0.222`, FP/hr `112.50`

## Static Plots

- `eval/plots/confusion_matrix.svg`
- `eval/plots/threshold_sensitivity.svg`
- `eval/plots/mount_vs_pocket.svg`
