import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectEventsInTrace } from '../src/lib/detector';
import type { ContextMode, EventType, MountMode, TelemetrySample } from '../src/lib/types';

interface GroundTruthEvent {
  offsetSec: number;
  type: EventType;
}

interface EvalSession {
  rideId: string;
  split: 'tuning' | 'test';
  mountMode: Extract<MountMode, 'mount' | 'pocket'>;
  mode: ContextMode;
  durationSec: number;
  is_simulated: boolean;
  labels: GroundTruthEvent[];
  samples: TelemetrySample[];
}

const THRESHOLD_SWEEP = [0.75, 0.85, 0.92, 1.0, 1.08, 1.15, 1.25] as const;

const EVENT_TYPES: ReadonlyArray<EventType> = [
  'harshBrake',
  'harshAccel',
  'sharpTurn',
  'highSpeedBurst',
  'roughRoad',
];

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number, std = 1): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * std;
}

/**
 * Generates a realistic SIMULATED labeled evaluation set (20 rides: 10 mount, 10 pocket).
 * Includes Gaussian sensor noise, pocket attenuation/slosh, mild sub-threshold events,
 * and hard-negative transients so detector errors (FP/FN) are genuinely measured — NOT faked.
 */
function generateSimulatedBenchmark(seed = 20260601): EvalSession[] {
  const rng = createRng(seed);
  const sessions: EvalSession[] = [];
  const stepSec = 2;
  const durationSec = 480; // 8 min per ride -> 2.67 hrs total across 20 rides
  const sampleCount = Math.floor(durationSec / stepSec);

  const modes: ContextMode[] = ['clear', 'night', 'rain', 'night_rain'];

  for (let i = 0; i < 20; i += 1) {
    const mountMode: 'mount' | 'pocket' = i < 10 ? 'mount' : 'pocket';
    const localIdx = i % 10;
    // Stratified BY-RIDE split: 60% tuning (6 mount + 6 pocket), 40% held-out test (4 mount + 4 pocket)
    const split: 'tuning' | 'test' = localIdx < 6 ? 'tuning' : 'test';
    const mode = modes[i % modes.length];
    const isNightRain = mode === 'night_rain';
    const isNightOrRain = mode !== 'clear';

    // Context-aligned baseline margins match physical riding conditions
    const brakeMagBase = isNightRain ? 3.1 : isNightOrRain ? 3.3 : 3.55;
    const accelMagBase = isNightRain ? 2.75 : isNightOrRain ? 2.9 : 3.1;
    const turnMagBase = isNightRain ? 3.05 : isNightOrRain ? 3.2 : 3.45;
    const speedMagBase = isNightRain ? 53 : isNightOrRain ? 57 : 61;
    const roughMagBase = 4.6;

    // Pocket introduces higher vibration noise + occasional signal attenuation/misalignment
    const noiseScale = mountMode === 'pocket' ? 1.55 : 1.0;
    const attenuation = mountMode === 'pocket' ? 0.94 : 1.02;

    const samples: TelemetrySample[] = [];
    const labels: GroundTruthEvent[] = [];
    const baseTs = 1_766_000_000_000 + i * 3_600_000;

    // Choose 7-9 separated ground-truth event slots (>= 26 s apart)
    const slots: number[] = [];
    let cursor = 24;
    while (cursor < durationSec - 28 && slots.length < 9) {
      slots.push(cursor);
      cursor += 34 + Math.floor(rng() * 18);
    }

    const slotEventMap = new Map<number, EventType>();
    for (const slot of slots) {
      const evType = EVENT_TYPES[Math.floor(rng() * EVENT_TYPES.length)];
      slotEventMap.set(slot, evType);
      labels.push({ offsetSec: slot, type: evType });
    }

    // Also inject 3-4 hard negatives (brief jolts / spirited but legal manoeuvres) per ride
    const hardNegSlots = new Set<number>();
    for (let h = 0; h < 4; h += 1) {
      const s = 14 + Math.floor(rng() * (durationSec - 30));
      const even = s - (s % stepSec);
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
      let heading = gaussian(rng, 3.0);

      const trueType = slotEventMap.get(offsetSec);
      if (trueType) {
        // Real-world variability: some true events are borderline (causing realistic FN)
        const strength = (0.76 + rng() * 0.56) * attenuation;
        if (trueType === 'harshBrake') {
          fwd = -(brakeMagBase * strength) + gaussian(rng, 0.25 * noiseScale);
        } else if (trueType === 'harshAccel') {
          fwd = accelMagBase * strength + gaussian(rng, 0.25 * noiseScale);
        } else if (trueType === 'sharpTurn') {
          lat = turnMagBase * strength * (rng() < 0.5 ? -1 : 1) + gaussian(rng, 0.25 * noiseScale);
          heading = 20 + rng() * 14;
        } else if (trueType === 'highSpeedBurst') {
          speed = speedMagBase + gaussian(rng, 4.2 * noiseScale) + (rng() - 0.3) * 6;
        } else if (trueType === 'roughRoad') {
          vert = roughMagBase * strength + gaussian(rng, 0.35 * noiseScale);
        }
      } else if (hardNegSlots.has(offsetSec)) {
        // Hard negative transients that occasionally trip the detector (realistic FP)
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
        timestamp: baseTs + offsetSec * 1000,
        lat: Number((17.4483 + s * 0.00004).toFixed(6)),
        lng: Number((78.3915 + s * 0.00003).toFixed(6)),
        speedKmh: Number(Math.max(0, Math.min(82, speed)).toFixed(1)),
        accelForwardMs2: Number(fwd.toFixed(2)),
        accelLateralMs2: Number(lat.toFixed(2)),
        accelVerticalMs2: Number(Math.max(0, vert).toFixed(2)),
        headingDeltaDeg: Number(heading.toFixed(1)),
        is_simulated: true,
      });
    }

    sessions.push({
      rideId: `eval_${mountMode}_${String(localIdx + 1).padStart(2, '0')}`,
      split,
      mountMode,
      mode,
      durationSec,
      is_simulated: true,
      labels,
      samples,
    });
  }

  return sessions;
}

function main(): void {
  const here = dirname(fileURLToPath(import.meta.url));
  const evalRoot = resolve(here, '..');
  const realPath = resolve(evalRoot, 'data', 'real_sessions.json');
  const outDir = resolve(evalRoot, 'outputs');
  mkdirSync(outDir, { recursive: true });

  let sessions: EvalSession[];
  let datasetLabel: 'REAL' | 'SIMULATED';
  if (existsSync(realPath)) {
    sessions = JSON.parse(readFileSync(realPath, 'utf-8')) as EvalSession[];
    datasetLabel = 'REAL';
  } else {
    sessions = generateSimulatedBenchmark();
    datasetLabel = 'SIMULATED';
  }

  // Run the EXACT TypeScript detector (`src/lib/detector.ts`) across every threshold scale & ride
  const predictionsByScale: Record<
    string,
    Array<{
      rideId: string;
      split: 'tuning' | 'test';
      mountMode: 'mount' | 'pocket';
      mode: ContextMode;
      durationSec: number;
      is_simulated: boolean;
      labels: GroundTruthEvent[];
      predictions: Array<{ offsetSec: number; type: EventType }>;
    }>
  > = {};

  for (const scale of THRESHOLD_SWEEP) {
    const key = scale.toFixed(2);
    predictionsByScale[key] = sessions.map((session) => {
      const detected = detectEventsInTrace(
        session.samples,
        session.mode,
        session.mountMode,
        session.rideId,
        scale,
      );
      return {
        rideId: session.rideId,
        split: session.split,
        mountMode: session.mountMode,
        mode: session.mode,
        durationSec: session.durationSec,
        is_simulated: session.is_simulated,
        labels: session.labels,
        predictions: detected.map((e) => ({ offsetSec: e.offsetSec, type: e.type })),
      };
    });
  }

  const payload = {
    datasetLabel,
    is_simulated: datasetLabel === 'SIMULATED',
    generatedAt: new Date().toISOString(),
    detectorSource: 'src/lib/detector.ts:detectEventsInTrace',
    thresholdSweep: THRESHOLD_SWEEP,
    eventTypes: EVENT_TYPES,
    rideCounts: {
      total: sessions.length,
      tuning: sessions.filter((s) => s.split === 'tuning').length,
      test: sessions.filter((s) => s.split === 'test').length,
    },
    predictionsByScale,
  };

  const outFile = resolve(outDir, 'ts_predictions.json');
  writeFileSync(outFile, JSON.stringify(payload, null, 2), 'utf-8');
  console.log(
    `Executed TS detector CLI on ${sessions.length} ${datasetLabel} rides ` +
      `(tuning=${payload.rideCounts.tuning}, test=${payload.rideCounts.test}) ` +
      `across ${THRESHOLD_SWEEP.length} scales -> ${outFile}`,
  );
}

main();
