"""RakshaRide Phase 6 Evaluation Lab (Honest Numbers).

Reads the exact TypeScript detector CLI outputs (`eval/outputs/ts_predictions.json`),
tunes thresholds STRICTLY on the ~60% tuning split (BY RIDE), freezes the selected
threshold scale, and reports headline metrics STRICTLY on the ~40% held-out test split.

Uses Python stdlib only — generates crisp static SVG plots with zero external deps.
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

EVENT_TYPES = ["harshBrake", "harshAccel", "sharpTurn", "highSpeedBurst", "roughRoad"]
SHORT_LABELS = {
    "harshBrake": "Brake",
    "harshAccel": "Accel",
    "sharpTurn": "Turn",
    "highSpeedBurst": "Speed",
    "roughRoad": "Rough",
    "background": "Bg",
}
MATCH_TOLERANCE_SEC = 4


def _safe_div(num: float, den: float) -> float:
    return num / den if den > 0 else 0.0


def match_ride_events(
    labels: List[Dict[str, Any]],
    predictions: List[Dict[str, Any]],
    tolerance_sec: int = MATCH_TOLERANCE_SEC,
) -> Dict[str, Any]:
    """
    Matches predictions to ground-truth events within `tolerance_sec` using greedy
    nearest-timestamp matching. Computes per-type TP/FP/FN and confusion matrix entries.
    """
    used_pred = set()
    used_lbl = set()

    # Exact-type matches first
    tp_by_type = {t: 0 for t in EVENT_TYPES}
    fp_by_type = {t: 0 for t in EVENT_TYPES}
    fn_by_type = {t: 0 for t in EVENT_TYPES}

    all_classes = EVENT_TYPES + ["background"]
    cm: Dict[str, Dict[str, int]] = {r: {c: 0 for c in all_classes} for r in all_classes}

    for li, lbl in enumerate(labels):
        best_pi: Optional[int] = None
        best_dt = tolerance_sec + 1
        for pi, pred in enumerate(predictions):
            if pi in used_pred or pred["type"] != lbl["type"]:
                continue
            dt = abs(int(pred["offsetSec"]) - int(lbl["offsetSec"]))
            if dt <= tolerance_sec and dt < best_dt:
                best_dt = dt
                best_pi = pi
        if best_pi is not None:
            used_lbl.add(li)
            used_pred.add(best_pi)
            tp_by_type[lbl["type"]] += 1
            cm[lbl["type"]][lbl["type"]] += 1

    # Cross-type overlaps (label confused with a different predicted event)
    for li, lbl in enumerate(labels):
        if li in used_lbl:
            continue
        best_pi = None
        best_dt = tolerance_sec + 1
        for pi, pred in enumerate(predictions):
            if pi in used_pred:
                continue
            dt = abs(int(pred["offsetSec"]) - int(lbl["offsetSec"]))
            if dt <= tolerance_sec and dt < best_dt:
                best_dt = dt
                best_pi = pi
        if best_pi is not None:
            used_lbl.add(li)
            used_pred.add(best_pi)
            pred_type = predictions[best_pi]["type"]
            fn_by_type[lbl["type"]] += 1
            fp_by_type[pred_type] += 1
            cm[lbl["type"]][pred_type] += 1
        else:
            fn_by_type[lbl["type"]] += 1
            cm[lbl["type"]]["background"] += 1

    for pi, pred in enumerate(predictions):
        if pi in used_pred:
            continue
        fp_by_type[pred["type"]] += 1
        cm["background"][pred["type"]] += 1

    return {
        "tp": tp_by_type,
        "fp": fp_by_type,
        "fn": fn_by_type,
        "cm": cm,
    }


def compute_split_metrics(rides: List[Dict[str, Any]]) -> Dict[str, Any]:
    total_hours = sum(float(r["durationSec"]) for r in rides) / 3600.0
    all_classes = EVENT_TYPES + ["background"]
    cm: Dict[str, Dict[str, int]] = {r: {c: 0 for c in all_classes} for r in all_classes}
    tp = {t: 0 for t in EVENT_TYPES}
    fp = {t: 0 for t in EVENT_TYPES}
    fn = {t: 0 for t in EVENT_TYPES}

    per_ride_stats: List[Dict[str, Any]] = []
    for ride in rides:
        m = match_ride_events(ride["labels"], ride["predictions"])
        per_ride_stats.append(
            {
                "rideId": ride["rideId"],
                "durationSec": ride["durationSec"],
                "tp": m["tp"],
                "fp": m["fp"],
                "fn": m["fn"],
            }
        )
        for t in EVENT_TYPES:
            tp[t] += m["tp"][t]
            fp[t] += m["fp"][t]
            fn[t] += m["fn"][t]
        for r_cls in all_classes:
            for c_cls in all_classes:
                cm[r_cls][c_cls] += m["cm"][r_cls][c_cls]

    per_type: Dict[str, Dict[str, float]] = {}
    f1s: List[float] = []
    for t in EVENT_TYPES:
        prec = _safe_div(tp[t], tp[t] + fp[t])
        rec = _safe_div(tp[t], tp[t] + fn[t])
        f1 = _safe_div(2 * prec * rec, prec + rec)
        fp_hr = _safe_div(fp[t], total_hours)
        f1s.append(f1)
        per_type[t] = {
            "tp": tp[t],
            "fp": fp[t],
            "fn": fn[t],
            "precision": round(prec, 3),
            "recall": round(rec, 3),
            "f1": round(f1, 3),
            "fp_per_hour": round(fp_hr, 2),
        }

    total_tp = sum(tp.values())
    total_fp = sum(fp.values())
    total_fn = sum(fn.values())
    micro_p = _safe_div(total_tp, total_tp + total_fp)
    micro_r = _safe_div(total_tp, total_tp + total_fn)
    micro_f1 = _safe_div(2 * micro_p * micro_r, micro_p + micro_r)

    return {
        "ride_count": len(rides),
        "total_hours": round(total_hours, 3),
        "macro_f1": round(sum(f1s) / len(f1s), 3),
        "micro_precision": round(micro_p, 3),
        "micro_recall": round(micro_r, 3),
        "micro_f1": round(micro_f1, 3),
        "total_fp_per_hour": round(_safe_div(total_fp, total_hours), 2),
        "per_type": per_type,
        "confusion_matrix": cm,
        "per_ride_stats": per_ride_stats,
    }


def bootstrap_cis(
    per_ride_stats: List[Dict[str, Any]],
    n_resamples: int = 1000,
    seed: int = 20260602,
) -> Dict[str, Dict[str, List[float]]]:
    """Ride-level bootstrap 95% CIs (resamples whole rides to preserve intra-ride correlation)."""
    rng = random.Random(seed)
    n = len(per_ride_stats)
    if n == 0:
        return {}

    samples: Dict[str, Dict[str, List[float]]] = {
        t: {"precision": [], "recall": [], "f1": []} for t in EVENT_TYPES
    }
    macro_f1_samples: List[float] = []

    for _ in range(n_resamples):
        drawn = [per_ride_stats[rng.randrange(n)] for _ in range(n)]
        f1s: List[float] = []
        for t in EVENT_TYPES:
            tp = sum(d["tp"][t] for d in drawn)
            fp = sum(d["fp"][t] for d in drawn)
            fn = sum(d["fn"][t] for d in drawn)
            p = _safe_div(tp, tp + fp)
            r = _safe_div(tp, tp + fn)
            f1 = _safe_div(2 * p * r, p + r)
            samples[t]["precision"].append(p)
            samples[t]["recall"].append(r)
            samples[t]["f1"].append(f1)
            f1s.append(f1)
        macro_f1_samples.append(sum(f1s) / len(f1s))

    def ci95(vals: List[float]) -> List[float]:
        s = sorted(vals)
        lo = s[int(0.025 * (len(s) - 1))]
        hi = s[int(0.975 * (len(s) - 1))]
        return [round(lo, 3), round(hi, 3)]

    out: Dict[str, Dict[str, List[float]]] = {}
    for t in EVENT_TYPES:
        out[t] = {
            "precision_ci95": ci95(samples[t]["precision"]),
            "recall_ci95": ci95(samples[t]["recall"]),
            "f1_ci95": ci95(samples[t]["f1"]),
        }
    out["__macro__"] = {"macro_f1_ci95": ci95(macro_f1_samples)}
    return out


def render_confusion_matrix_svg(cm: Dict[str, Dict[str, int]], dataset_label: str, path: Path) -> None:
    classes = EVENT_TYPES + ["background"]
    cell = 64
    left = 104
    top = 92
    w = left + len(classes) * cell + 28
    h = top + len(classes) * cell + 46
    max_val = max(1, max(cm[r][c] for r in classes for c in classes))

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" font-family="system-ui, sans-serif">',
        f'<rect width="{w}" height="{h}" rx="14" fill="#0B1120"/>',
        f'<text x="20" y="30" fill="#F1F5F9" font-size="16" font-weight="700">Held-Out Test Confusion Matrix ({dataset_label})</text>',
        '<text x="20" y="50" fill="#94A3B8" font-size="12">Rows = ground truth · Columns = TS detector prediction (±4 s window)</text>',
    ]

    for ci, c_cls in enumerate(classes):
        x = left + ci * cell + cell / 2
        lines.append(
            f'<text x="{x}" y="{top - 12}" text-anchor="middle" fill="#CBD5E1" font-size="11" font-weight="600">{SHORT_LABELS[c_cls]}</text>'
        )

    for ri, r_cls in enumerate(classes):
        y = top + ri * cell
        lines.append(
            f'<text x="{left - 12}" y="{y + cell / 2 + 4}" text-anchor="end" fill="#CBD5E1" font-size="11" font-weight="600">{SHORT_LABELS[r_cls]}</text>'
        )
        for ci, c_cls in enumerate(classes):
            val = cm[r_cls][c_cls]
            x = left + ci * cell
            intensity = val / max_val
            if r_cls == c_cls and r_cls != "background":
                fill = f"rgba(20, 184, 166, {0.14 + intensity * 0.72:.2f})"
            elif val > 0:
                fill = f"rgba(245, 158, 11, {0.12 + intensity * 0.62:.2f})"
            else:
                fill = "#0F172A"
            lines.append(
                f'<rect x="{x + 2}" y="{y + 2}" width="{cell - 4}" height="{cell - 4}" rx="6" fill="{fill}" stroke="rgba(148,163,184,0.18)"/>'
            )
            lines.append(
                f'<text x="{x + cell / 2}" y="{y + cell / 2 + 5}" text-anchor="middle" fill="#F8FAFC" font-size="13" font-weight="700">{val}</text>'
            )

    lines.append(
        f'<text x="{w / 2}" y="{h - 16}" text-anchor="middle" fill="#64748B" font-size="11">Generated strictly from held-out test rides · zero hardcoded metrics</text>'
    )
    lines.append("</svg>")
    path.write_text("\n".join(lines), encoding="utf-8")


def render_sensitivity_svg(
    sweep_points: List[Dict[str, Any]],
    chosen_scale: str,
    held_out_f1: float,
    dataset_label: str,
    path: Path,
) -> None:
    w, h = 620, 320
    pad_l, pad_r, pad_t, pad_b = 60, 44, 68, 52
    plot_w = w - pad_l - pad_r
    plot_h = h - pad_t - pad_b

    scales = [float(p["scale"]) for p in sweep_points]
    min_s, max_s = min(scales), max(scales)
    max_fp = max(10.0, max(p["fp_per_hour"] for p in sweep_points) * 1.15)

    def x_of(s: float) -> float:
        return pad_l + ((s - min_s) / max(0.01, max_s - min_s)) * plot_w

    def y_f1(v: float) -> float:
        return pad_t + (1.0 - v) * plot_h

    def y_fp(v: float) -> float:
        return pad_t + (1.0 - v / max_fp) * plot_h

    f1_pts = " ".join(f"{x_of(float(p['scale'])):.1f},{y_f1(p['macro_f1']):.1f}" for p in sweep_points)
    fp_pts = " ".join(f"{x_of(float(p['scale'])):.1f},{y_fp(p['fp_per_hour']):.1f}" for p in sweep_points)
    cx = x_of(float(chosen_scale))

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" font-family="system-ui, sans-serif">',
        f'<rect width="{w}" height="{h}" rx="14" fill="#0B1120"/>',
        f'<text x="20" y="28" fill="#F1F5F9" font-size="16" font-weight="700">Threshold Sensitivity Curve — Tuning Set ({dataset_label})</text>',
        '<text x="20" y="48" fill="#94A3B8" font-size="12">Teal = Macro F1 (0–1) · Amber = False Positives / hr · Star = Frozen Held-Out Test F1</text>',
        f'<line x1="{pad_l}" y1="{pad_t}" x2="{pad_l}" y2="{pad_t + plot_h}" stroke="#334155"/>',
        f'<line x1="{pad_l}" y1="{pad_t + plot_h}" x2="{pad_l + plot_w}" y2="{pad_t + plot_h}" stroke="#334155"/>',
        f'<line x1="{cx:.1f}" y1="{pad_t}" x2="{cx:.1f}" y2="{pad_t + plot_h}" stroke="#22C55E" stroke-dasharray="5 4" stroke-width="1.5"/>',
        f'<polyline fill="none" stroke="#14B8A6" stroke-width="2.6" points="{f1_pts}"/>',
        f'<polyline fill="none" stroke="#F59E0B" stroke-width="2.2" stroke-dasharray="6 3" points="{fp_pts}"/>',
    ]

    for p in sweep_points:
        px = x_of(float(p["scale"]))
        lines.append(f'<circle cx="{px:.1f}" cy="{y_f1(p["macro_f1"]):.1f}" r="4" fill="#14B8A6"/>')
        lines.append(f'<circle cx="{px:.1f}" cy="{y_fp(p["fp_per_hour"]):.1f}" r="3.5" fill="#F59E0B"/>')
        lines.append(
            f'<text x="{px:.1f}" y="{pad_t + plot_h + 18}" text-anchor="middle" fill="#94A3B8" font-size="11">{p["scale"]}×</text>'
        )

    hy = y_f1(held_out_f1)
    lines.append(f'<circle cx="{cx:.1f}" cy="{hy:.1f}" r="7" fill="#22C55E" stroke="#070B14" stroke-width="2"/>')
    lines.append(
        f'<text x="{min(w - 130, cx + 10):.1f}" y="{max(pad_t + 14, hy - 8):.1f}" fill="#22C55E" font-size="11" font-weight="700">Held-out F1: {held_out_f1:.3f}</text>'
    )
    lines.append(f'<text x="16" y="{pad_t + 8}" fill="#14B8A6" font-size="10">1.0</text>')
    lines.append(f'<text x="16" y="{pad_t + plot_h}" fill="#14B8A6" font-size="10">0.0</text>')
    lines.append(f'<text x="{w - 38}" y="{pad_t + 8}" fill="#F59E0B" font-size="10">{max_fp:.0f}</text>')
    lines.append(
        f'<text x="{w / 2}" y="{h - 14}" text-anchor="middle" fill="#64748B" font-size="11">Threshold scale multiplier (frozen at {chosen_scale}× from tuning set)</text>'
    )
    lines.append("</svg>")
    path.write_text("\n".join(lines), encoding="utf-8")


def render_mount_vs_pocket_svg(
    mount_m: Dict[str, Any],
    pocket_m: Dict[str, Any],
    dataset_label: str,
    path: Path,
) -> None:
    w, h = 560, 290
    pad_l, pad_t, plot_h = 56, 72, 160
    group_w = 148

    metrics = [
        ("Macro F1", mount_m["macro_f1"], pocket_m["macro_f1"], 1.0),
        ("Precision", mount_m["micro_precision"], pocket_m["micro_precision"], 1.0),
        ("Recall", mount_m["micro_recall"], pocket_m["micro_recall"], 1.0),
    ]

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" font-family="system-ui, sans-serif">',
        f'<rect width="{w}" height="{h}" rx="14" fill="#0B1120"/>',
        f'<text x="20" y="28" fill="#F1F5F9" font-size="16" font-weight="700">Mount vs Pocket Comparison — Held-Out Test ({dataset_label})</text>',
        '<text x="20" y="48" fill="#94A3B8" font-size="12">Teal = Handlebar Mount · Amber = Pocket (higher vibration noise &amp; damping)</text>',
        f'<line x1="{pad_l}" y1="{pad_t + plot_h}" x2="{w - 24}" y2="{pad_t + plot_h}" stroke="#334155"/>',
    ]

    for i, (label, mv, pv, max_v) in enumerate(metrics):
        gx = pad_l + 24 + i * group_w
        mh = (mv / max_v) * plot_h
        ph = (pv / max_v) * plot_h
        lines.append(f'<rect x="{gx}" y="{pad_t + plot_h - mh:.1f}" width="44" height="{mh:.1f}" rx="6" fill="#14B8A6"/>')
        lines.append(f'<text x="{gx + 22}" y="{pad_t + plot_h - mh - 6:.1f}" text-anchor="middle" fill="#F1F5F9" font-size="11" font-weight="700">{mv:.2f}</text>')
        lines.append(f'<rect x="{gx + 52}" y="{pad_t + plot_h - ph:.1f}" width="44" height="{ph:.1f}" rx="6" fill="#F59E0B"/>')
        lines.append(f'<text x="{gx + 74}" y="{pad_t + plot_h - ph - 6:.1f}" text-anchor="middle" fill="#F1F5F9" font-size="11" font-weight="700">{pv:.2f}</text>')
        lines.append(f'<text x="{gx + 48}" y="{pad_t + plot_h + 20}" text-anchor="middle" fill="#CBD5E1" font-size="12" font-weight="600">{label}</text>')

    lines.append(
        f'<text x="{w / 2}" y="{h - 14}" text-anchor="middle" fill="#64748B" font-size="11">FP/hr — Mount: {mount_m["total_fp_per_hour"]} · Pocket: {pocket_m["total_fp_per_hour"]}</text>'
    )
    lines.append("</svg>")
    path.write_text("\n".join(lines), encoding="utf-8")


def run_evaluation(eval_root: Path) -> Dict[str, Any]:
    pred_path = eval_root / "outputs" / "ts_predictions.json"
    data = json.loads(pred_path.read_text(encoding="utf-8"))
    dataset_label = data["datasetLabel"]

    # Check if any REAL rider nudge feedback file exists
    feedback_path = eval_root / "data" / "nudge_feedback.json"
    if feedback_path.exists():
        fb = json.loads(feedback_path.read_text(encoding="utf-8"))
        rated = [x for x in fb if x.get("feedback") in ("useful", "not_useful")]
        useful = sum(1 for x in rated if x["feedback"] == "useful")
        nudge_report = {
            "has_real_feedback": True,
            "rated_count": len(rated),
            "useful_count": useful,
            "useful_rate_pct": round((useful / len(rated)) * 100.0, 1) if rated else None,
            "summary": f"{round((useful / len(rated)) * 100.0, 1)}% useful ({useful}/{len(rated)} ratings)" if rated else "No rated nudges",
        }
    else:
        nudge_report = {
            "has_real_feedback": False,
            "rated_count": 0,
            "useful_count": 0,
            "useful_rate_pct": None,
            "summary": "No real rider feedback collected yet",
        }

    # 1. Sweep strictly on TUNING split (by ride)
    sweep_results: List[Dict[str, Any]] = []
    best_scale = None
    best_macro = -1.0

    for scale_val in data["thresholdSweep"]:
        key = f"{float(scale_val):.2f}"
        rides = data["predictionsByScale"][key]
        tuning_rides = [r for r in rides if r["split"] == "tuning"]
        test_rides = [r for r in rides if r["split"] == "test"]
        # Sanity check: zero ride-ID leakage
        assert not ({r["rideId"] for r in tuning_rides} & {r["rideId"] for r in test_rides}), "Ride leakage detected!"

        tm = compute_split_metrics(tuning_rides)
        sweep_results.append(
            {
                "scale": key,
                "macro_f1": tm["macro_f1"],
                "micro_precision": tm["micro_precision"],
                "micro_recall": tm["micro_recall"],
                "fp_per_hour": tm["total_fp_per_hour"],
            }
        )
        if tm["macro_f1"] > best_macro:
            best_macro = tm["macro_f1"]
            best_scale = key

    assert best_scale is not None

    # 2. Freeze threshold scale & evaluate STRICTLY on HELD-OUT TEST split
    frozen_rides = data["predictionsByScale"][best_scale]
    test_rides = [r for r in frozen_rides if r["split"] == "test"]
    test_metrics = compute_split_metrics(test_rides)
    cis = bootstrap_cis(test_metrics["per_ride_stats"], n_resamples=1000)

    mount_test = compute_split_metrics([r for r in test_rides if r["mountMode"] == "mount"])
    pocket_test = compute_split_metrics([r for r in test_rides if r["mountMode"] == "pocket"])

    plots_dir = eval_root / "plots"
    plots_dir.mkdir(parents=True, exist_ok=True)
    render_confusion_matrix_svg(test_metrics["confusion_matrix"], dataset_label, plots_dir / "confusion_matrix.svg")
    render_sensitivity_svg(sweep_results, best_scale, test_metrics["macro_f1"], dataset_label, plots_dir / "threshold_sensitivity.svg")
    render_mount_vs_pocket_svg(mount_test, pocket_test, dataset_label, plots_dir / "mount_vs_pocket.svg")

    report = {
        "datasetLabel": dataset_label,
        "is_simulated": data["is_simulated"],
        "detectorSource": data["detectorSource"],
        "rideCounts": data["rideCounts"],
        "selectedThresholdScaleFromTuning": best_scale,
        "tuningSweep": sweep_results,
        "heldOutTest": {
            "macro_f1": test_metrics["macro_f1"],
            "macro_f1_ci95": cis.get("__macro__", {}).get("macro_f1_ci95", []),
            "micro_precision": test_metrics["micro_precision"],
            "micro_recall": test_metrics["micro_recall"],
            "micro_f1": test_metrics["micro_f1"],
            "total_fp_per_hour": test_metrics["total_fp_per_hour"],
            "total_hours": test_metrics["total_hours"],
            "per_type": test_metrics["per_type"],
            "bootstrap_ci95": {t: cis[t] for t in EVENT_TYPES},
            "confusion_matrix": test_metrics["confusion_matrix"],
        },
        "mountVsPocketHeldOut": {
            "mount": {
                "ride_count": mount_test["ride_count"],
                "macro_f1": mount_test["macro_f1"],
                "micro_precision": mount_test["micro_precision"],
                "micro_recall": mount_test["micro_recall"],
                "total_fp_per_hour": mount_test["total_fp_per_hour"],
            },
            "pocket": {
                "ride_count": pocket_test["ride_count"],
                "macro_f1": pocket_test["macro_f1"],
                "micro_precision": pocket_test["micro_precision"],
                "micro_recall": pocket_test["micro_recall"],
                "total_fp_per_hour": pocket_test["total_fp_per_hour"],
            },
        },
        "nudgeUsefulRate": nudge_report,
    }

    (eval_root / "outputs" / "eval_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    # Write clean Markdown summary report
    md = [
        f"# RakshaRide Evaluation Lab Report — {dataset_label}",
        "",
        f"> **Dataset Tag:** `{dataset_label}` (`is_simulated: {data['is_simulated']}`) — "
        + (
            "These metrics come from a **deterministic synthetic benchmark** with injected noise, pocket damping, and hard negatives. They are **NOT** real road-trial results."
            if data["is_simulated"]
            else "Evaluated on real recorded sessions."
        ),
        "",
        f"- **Detector executed:** `{data['detectorSource']}` (exact TypeScript code via CLI)",
        f"- **Ride-level split (zero leakage):** {data['rideCounts']['tuning']} tuning (60%) / {data['rideCounts']['test']} held-out test (40%)",
        f"- **Frozen threshold scale (selected on tuning set only):** `{best_scale}×`",
        f"- **Aggregate nudge useful rate:** {nudge_report['summary']}",
        "",
        "## Held-Out Test Headline Metrics",
        "",
        f"- **Macro F1:** `{test_metrics['macro_f1']:.3f}` (95% CI: `{report['heldOutTest']['macro_f1_ci95']}`)",
        f"- **Micro Precision / Recall / F1:** `{test_metrics['micro_precision']:.3f}` / `{test_metrics['micro_recall']:.3f}` / `{test_metrics['micro_f1']:.3f}`",
        f"- **Total False Positives / hr:** `{test_metrics['total_fp_per_hour']:.2f}` across `{test_metrics['total_hours']:.2f} h`",
        "",
        "| Event Type | TP | FP | FN | Precision (95% CI) | Recall (95% CI) | F1 (95% CI) | FP / hr |",
        "|---|---:|---:|---:|---|---|---|---:|",
    ]
    for t in EVENT_TYPES:
        m = test_metrics["per_type"][t]
        ci = cis[t]
        md.append(
            f"| `{t}` | {m['tp']} | {m['fp']} | {m['fn']} | "
            f"{m['precision']:.3f} {ci['precision_ci95']} | "
            f"{m['recall']:.3f} {ci['recall_ci95']} | "
            f"{m['f1']:.3f} {ci['f1_ci95']} | {m['fp_per_hour']:.2f} |"
        )
    md.extend(
        [
            "",
            "## Mount vs Pocket (Held-Out Test)",
            "",
            f"- **Handlebar Mount ({mount_test['ride_count']} rides):** Macro F1 `{mount_test['macro_f1']:.3f}`, Precision `{mount_test['micro_precision']:.3f}`, Recall `{mount_test['micro_recall']:.3f}`, FP/hr `{mount_test['total_fp_per_hour']:.2f}`",
            f"- **Pocket ({pocket_test['ride_count']} rides):** Macro F1 `{pocket_test['macro_f1']:.3f}`, Precision `{pocket_test['micro_precision']:.3f}`, Recall `{pocket_test['micro_recall']:.3f}`, FP/hr `{pocket_test['total_fp_per_hour']:.2f}`",
            "",
            "## Static Plots",
            "",
            "- `eval/plots/confusion_matrix.svg`",
            "- `eval/plots/threshold_sensitivity.svg`",
            "- `eval/plots/mount_vs_pocket.svg`",
        ]
    )
    (eval_root / "REPORT.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    res = run_evaluation(root)
    print(
        f"Eval complete [{res['datasetLabel']}]: scale={res['selectedThresholdScaleFromTuning']}x | "
        f"held-out macro-F1={res['heldOutTest']['macro_f1']} {res['heldOutTest']['macro_f1_ci95']} | "
        f"FP/hr={res['heldOutTest']['total_fp_per_hour']} | nudges={res['nudgeUsefulRate']['summary']}"
    )
