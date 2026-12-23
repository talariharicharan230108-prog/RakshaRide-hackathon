// eval/run_detector_cli.ts
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// src/lib/detector.ts
var BASE_THRESHOLDS = {
  harshBrakeMs2: -3.2,
  harshAccelMs2: 2.8,
  sharpTurnLatMs2: 3.1,
  highSpeedBurstKmh: 58,
  roughRoadVertMs2: 4.2,
  cooldownSec: 12
};
function getEffectiveThresholds(mode, mountMode) {
  const nightOrRain = mode === "night" || mode === "rain" || mode === "night_rain";
  const both = mode === "night_rain";
  const pocketScale = mountMode === "pocket" ? 1.12 : 1;
  return {
    harshBrakeMs2: (both ? -2.8 : nightOrRain ? -3 : BASE_THRESHOLDS.harshBrakeMs2) * pocketScale,
    harshAccelMs2: (both ? 2.5 : nightOrRain ? 2.65 : BASE_THRESHOLDS.harshAccelMs2) * pocketScale,
    sharpTurnLatMs2: (both ? 2.75 : nightOrRain ? 2.9 : BASE_THRESHOLDS.sharpTurnLatMs2) * pocketScale,
    highSpeedBurstKmh: both ? 50 : nightOrRain ? 54 : BASE_THRESHOLDS.highSpeedBurstKmh,
    roughRoadVertMs2: BASE_THRESHOLDS.roughRoadVertMs2 * pocketScale,
    cooldownSec: BASE_THRESHOLDS.cooldownSec
  };
}
var EVENT_MESSAGES = {
  harshBrake: "Ease off earlier \u2014 hard braking detected.",
  harshAccel: "Roll on smoothly \u2014 sharp acceleration.",
  sharpTurn: "Slow slightly before cornering.",
  highSpeedBurst: "Pace spiked \u2014 hold a steady speed.",
  roughRoad: "Rough patch jolts \u2014 scan road ahead."
};
function evaluateSample(sample, mode, mountMode, lastTriggeredByType, idPrefix = "evt", thresholdScale = 1) {
  const base = getEffectiveThresholds(mode, mountMode);
  const t = {
    harshBrakeMs2: base.harshBrakeMs2 * thresholdScale,
    harshAccelMs2: base.harshAccelMs2 * thresholdScale,
    sharpTurnLatMs2: base.sharpTurnLatMs2 * thresholdScale,
    // Scale speed delta above 30 km/h urban baseline so sweep behaves monotonically
    highSpeedBurstKmh: 30 + (base.highSpeedBurstKmh - 30) * thresholdScale,
    roughRoadVertMs2: base.roughRoadVertMs2 * thresholdScale,
    cooldownSec: base.cooldownSec
  };
  const candidates = [];
  if (sample.accelForwardMs2 <= t.harshBrakeMs2) {
    candidates.push({
      type: "harshBrake",
      severity: sample.accelForwardMs2 <= t.harshBrakeMs2 * 1.25 ? "risky" : "caution",
      metric: "Longitudinal decel",
      observed: Number(sample.accelForwardMs2.toFixed(2)),
      threshold: Number(t.harshBrakeMs2.toFixed(2)),
      unit: "m/s\xB2",
      priority: 5
    });
  }
  if (sample.accelLateralMs2 >= t.sharpTurnLatMs2 || Math.abs(sample.accelLateralMs2) >= t.sharpTurnLatMs2) {
    const absLat = Math.abs(sample.accelLateralMs2);
    candidates.push({
      type: "sharpTurn",
      severity: absLat >= t.sharpTurnLatMs2 * 1.25 ? "risky" : "caution",
      metric: "Lateral accel",
      observed: Number(absLat.toFixed(2)),
      threshold: Number(t.sharpTurnLatMs2.toFixed(2)),
      unit: "m/s\xB2",
      priority: 4
    });
  }
  if (sample.speedKmh >= t.highSpeedBurstKmh) {
    candidates.push({
      type: "highSpeedBurst",
      severity: sample.speedKmh >= t.highSpeedBurstKmh + 8 ? "risky" : "caution",
      metric: "Speed surge",
      observed: Number(sample.speedKmh.toFixed(1)),
      threshold: Number(t.highSpeedBurstKmh.toFixed(1)),
      unit: "km/h",
      priority: 3
    });
  }
  if (sample.accelForwardMs2 >= t.harshAccelMs2) {
    candidates.push({
      type: "harshAccel",
      severity: sample.accelForwardMs2 >= t.harshAccelMs2 * 1.25 ? "risky" : "caution",
      metric: "Longitudinal accel",
      observed: Number(sample.accelForwardMs2.toFixed(2)),
      threshold: Number(t.harshAccelMs2.toFixed(2)),
      unit: "m/s\xB2",
      priority: 2
    });
  }
  if (sample.accelVerticalMs2 >= t.roughRoadVertMs2) {
    candidates.push({
      type: "roughRoad",
      severity: "caution",
      metric: "Vertical shock",
      observed: Number(sample.accelVerticalMs2.toFixed(2)),
      threshold: Number(t.roughRoadVertMs2.toFixed(2)),
      unit: "m/s\xB2",
      priority: 1
    });
  }
  candidates.sort((a, b) => b.priority - a.priority);
  for (const cand of candidates) {
    const lastSec = lastTriggeredByType[cand.type];
    if (lastSec !== void 0 && sample.offsetSec - lastSec < t.cooldownSec) {
      continue;
    }
    return {
      id: `${idPrefix}_${cand.type}_${sample.offsetSec}`,
      type: cand.type,
      timestamp: sample.timestamp,
      offsetSec: sample.offsetSec,
      severity: cand.severity,
      mode,
      mountMode,
      rawSignals: {
        accelForwardMs2: Number(sample.accelForwardMs2.toFixed(2)),
        accelLateralMs2: Number(sample.accelLateralMs2.toFixed(2)),
        accelVerticalMs2: Number(sample.accelVerticalMs2.toFixed(2)),
        speedKmh: Number(sample.speedKmh.toFixed(1)),
        headingDeltaDeg: Number(sample.headingDeltaDeg.toFixed(1))
      },
      triggeredThreshold: {
        metric: cand.metric,
        observed: cand.observed,
        threshold: cand.threshold,
        unit: cand.unit
      },
      message: EVENT_MESSAGES[cand.type],
      is_simulated: sample.is_simulated
    };
  }
  return null;
}
function detectEventsInTrace(samples, mode, mountMode, idPrefix = "evt", thresholdScale = 1) {
  const lastTriggeredByType = {};
  const events = [];
  for (const sample of samples) {
    const evt = evaluateSample(
      sample,
      mode,
      mountMode,
      lastTriggeredByType,
      idPrefix,
      thresholdScale
    );
    if (evt) {
      lastTriggeredByType[evt.type] = sample.offsetSec;
      events.push(evt);
    }
  }
  return events;
}

// eval/run_detector_cli.ts
var THRESHOLD_SWEEP = [0.75, 0.85, 0.92, 1, 1.08, 1.15, 1.25];
var EVENT_TYPES = [
  "harshBrake",
  "harshAccel",
  "sharpTurn",
  "highSpeedBurst",
  "roughRoad"
];
function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function gaussian(rng, std = 1) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * std;
}
function generateSimulatedBenchmark(seed = 20260601) {
  const rng = createRng(seed);
  const sessions = [];
  const stepSec = 2;
  const durationSec = 480;
  const sampleCount = Math.floor(durationSec / stepSec);
  const modes = ["clear", "night", "rain", "night_rain"];
  for (let i = 0; i < 20; i += 1) {
    const mountMode = i < 10 ? "mount" : "pocket";
    const localIdx = i % 10;
    const split = localIdx < 6 ? "tuning" : "test";
    const mode = modes[i % modes.length];
    const isNightRain = mode === "night_rain";
    const isNightOrRain = mode !== "clear";
    const brakeMagBase = isNightRain ? 3.1 : isNightOrRain ? 3.3 : 3.55;
    const accelMagBase = isNightRain ? 2.75 : isNightOrRain ? 2.9 : 3.1;
    const turnMagBase = isNightRain ? 3.05 : isNightOrRain ? 3.2 : 3.45;
    const speedMagBase = isNightRain ? 53 : isNightOrRain ? 57 : 61;
    const roughMagBase = 4.6;
    const noiseScale = mountMode === "pocket" ? 1.55 : 1;
    const attenuation = mountMode === "pocket" ? 0.94 : 1.02;
    const samples = [];
    const labels = [];
    const baseTs = 1766e9 + i * 36e5;
    const slots = [];
    let cursor = 24;
    while (cursor < durationSec - 28 && slots.length < 9) {
      slots.push(cursor);
      cursor += 34 + Math.floor(rng() * 18);
    }
    const slotEventMap = /* @__PURE__ */ new Map();
    for (const slot of slots) {
      const evType = EVENT_TYPES[Math.floor(rng() * EVENT_TYPES.length)];
      slotEventMap.set(slot, evType);
      labels.push({ offsetSec: slot, type: evType });
    }
    const hardNegSlots = /* @__PURE__ */ new Set();
    for (let h = 0; h < 4; h += 1) {
      const s = 14 + Math.floor(rng() * (durationSec - 30));
      const even = s - s % stepSec;
      if (!slotEventMap.has(even) && !slotEventMap.has(even - 2) && !slotEventMap.has(even + 2)) {
        hardNegSlots.add(even);
      }
    }
    for (let s = 0; s < sampleCount; s += 1) {
      const offsetSec = s * stepSec;
      let speed = 32 + Math.sin(s * 0.09) * 7 + gaussian(rng, 2.2 * noiseScale);
      let fwd = gaussian(rng, 0.72 * noiseScale);
      let lat = gaussian(rng, 0.76 * noiseScale);
      let vert = 1.15 + Math.abs(gaussian(rng, 0.78 * noiseScale));
      let heading = gaussian(rng, 3);
      const trueType = slotEventMap.get(offsetSec);
      if (trueType) {
        const strength = (0.76 + rng() * 0.56) * attenuation;
        if (trueType === "harshBrake") {
          fwd = -(brakeMagBase * strength) + gaussian(rng, 0.25 * noiseScale);
        } else if (trueType === "harshAccel") {
          fwd = accelMagBase * strength + gaussian(rng, 0.25 * noiseScale);
        } else if (trueType === "sharpTurn") {
          lat = turnMagBase * strength * (rng() < 0.5 ? -1 : 1) + gaussian(rng, 0.25 * noiseScale);
          heading = 20 + rng() * 14;
        } else if (trueType === "highSpeedBurst") {
          speed = speedMagBase + gaussian(rng, 4.2 * noiseScale) + (rng() - 0.3) * 6;
        } else if (trueType === "roughRoad") {
          vert = roughMagBase * strength + gaussian(rng, 0.35 * noiseScale);
        }
      } else if (hardNegSlots.has(offsetSec)) {
        const kind = rng();
        if (kind < 0.35) {
          fwd = -(brakeMagBase * (0.78 + rng() * 0.26));
        } else if (kind < 0.65) {
          lat = turnMagBase * (0.78 + rng() * 0.27);
        } else if (kind < 0.85) {
          vert = roughMagBase * (0.78 + rng() * 0.25);
        } else {
          speed = speedMagBase - 1 + rng() * 4.5;
        }
      }
      samples.push({
        offsetSec,
        timestamp: baseTs + offsetSec * 1e3,
        lat: Number((17.4483 + s * 4e-5).toFixed(6)),
        lng: Number((78.3915 + s * 3e-5).toFixed(6)),
        speedKmh: Number(Math.max(0, Math.min(82, speed)).toFixed(1)),
        accelForwardMs2: Number(fwd.toFixed(2)),
        accelLateralMs2: Number(lat.toFixed(2)),
        accelVerticalMs2: Number(Math.max(0, vert).toFixed(2)),
        headingDeltaDeg: Number(heading.toFixed(1)),
        is_simulated: true
      });
    }
    sessions.push({
      rideId: `eval_${mountMode}_${String(localIdx + 1).padStart(2, "0")}`,
      split,
      mountMode,
      mode,
      durationSec,
      is_simulated: true,
      labels,
      samples
    });
  }
  return sessions;
}
function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const evalRoot = resolve(here, "..");
  const realPath = resolve(evalRoot, "data", "real_sessions.json");
  const outDir = resolve(evalRoot, "outputs");
  mkdirSync(outDir, { recursive: true });
  let sessions;
  let datasetLabel;
  if (existsSync(realPath)) {
    sessions = JSON.parse(readFileSync(realPath, "utf-8"));
    datasetLabel = "REAL";
  } else {
    sessions = generateSimulatedBenchmark();
    datasetLabel = "SIMULATED";
  }
  const predictionsByScale = {};
  for (const scale of THRESHOLD_SWEEP) {
    const key = scale.toFixed(2);
    predictionsByScale[key] = sessions.map((session) => {
      const detected = detectEventsInTrace(
        session.samples,
        session.mode,
        session.mountMode,
        session.rideId,
        scale
      );
      return {
        rideId: session.rideId,
        split: session.split,
        mountMode: session.mountMode,
        mode: session.mode,
        durationSec: session.durationSec,
        is_simulated: session.is_simulated,
        labels: session.labels,
        predictions: detected.map((e) => ({ offsetSec: e.offsetSec, type: e.type }))
      };
    });
  }
  const payload = {
    datasetLabel,
    is_simulated: datasetLabel === "SIMULATED",
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    detectorSource: "src/lib/detector.ts:detectEventsInTrace",
    thresholdSweep: THRESHOLD_SWEEP,
    eventTypes: EVENT_TYPES,
    rideCounts: {
      total: sessions.length,
      tuning: sessions.filter((s) => s.split === "tuning").length,
      test: sessions.filter((s) => s.split === "test").length
    },
    predictionsByScale
  };
  const outFile = resolve(outDir, "ts_predictions.json");
  writeFileSync(outFile, JSON.stringify(payload, null, 2), "utf-8");
  console.log(
    `Executed TS detector CLI on ${sessions.length} ${datasetLabel} rides (tuning=${payload.rideCounts.tuning}, test=${payload.rideCounts.test}) across ${THRESHOLD_SWEEP.length} scales -> ${outFile}`
  );
}
main();
