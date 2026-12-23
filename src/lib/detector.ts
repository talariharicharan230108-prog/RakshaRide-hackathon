import type { ContextMode, EventType, MountMode, RideEvent, TelemetrySample } from './types';

export interface DetectorThresholds {
  harshBrakeMs2: number;
  harshAccelMs2: number;
  sharpTurnLatMs2: number;
  highSpeedBurstKmh: number;
  roughRoadVertMs2: number;
  cooldownSec: number;
}

export const BASE_THRESHOLDS: DetectorThresholds = {
  harshBrakeMs2: -3.2,
  harshAccelMs2: 2.8,
  sharpTurnLatMs2: 3.1,
  highSpeedBurstKmh: 58,
  roughRoadVertMs2: 4.2,
  cooldownSec: 12,
};

/**
 * Adjusts detection thresholds slightly for wet/night visibility margins and
 * pocket mount damping so sensor noise doesn't cause false alarms.
 */
export function getEffectiveThresholds(
  mode: ContextMode,
  mountMode: MountMode,
): DetectorThresholds {
  const nightOrRain = mode === 'night' || mode === 'rain' || mode === 'night_rain';
  const both = mode === 'night_rain';
  const pocketScale = mountMode === 'pocket' ? 1.12 : 1.0;

  return {
    harshBrakeMs2: (both ? -2.8 : nightOrRain ? -3.0 : BASE_THRESHOLDS.harshBrakeMs2) * pocketScale,
    harshAccelMs2: (both ? 2.5 : nightOrRain ? 2.65 : BASE_THRESHOLDS.harshAccelMs2) * pocketScale,
    sharpTurnLatMs2: (both ? 2.75 : nightOrRain ? 2.9 : BASE_THRESHOLDS.sharpTurnLatMs2) * pocketScale,
    highSpeedBurstKmh: both ? 50 : nightOrRain ? 54 : BASE_THRESHOLDS.highSpeedBurstKmh,
    roughRoadVertMs2: BASE_THRESHOLDS.roughRoadVertMs2 * pocketScale,
    cooldownSec: BASE_THRESHOLDS.cooldownSec,
  };
}

const EVENT_MESSAGES: Record<EventType, string> = {
  harshBrake: 'Brake a little earlier — sudden stop.',
  harshAccel: 'Roll the throttle gently for smoother pickup.',
  sharpTurn: 'Slow down a bit before turning.',
  highSpeedBurst: 'Hold a steady speed — safer ahead.',
  roughRoad: 'Bumpy patch — watch the road ahead.',
};

/**
 * Evaluates a single telemetry sample against effective thresholds with per-type cooldown.
 */
export function evaluateSample(
  sample: TelemetrySample,
  mode: ContextMode,
  mountMode: MountMode,
  lastTriggeredByType: Partial<Record<EventType, number>>,
  idPrefix = 'evt',
  thresholdScale = 1.0,
): RideEvent | null {
  const base = getEffectiveThresholds(mode, mountMode);
  const t: DetectorThresholds = {
    harshBrakeMs2: base.harshBrakeMs2 * thresholdScale,
    harshAccelMs2: base.harshAccelMs2 * thresholdScale,
    sharpTurnLatMs2: base.sharpTurnLatMs2 * thresholdScale,
    // Scale speed delta above 30 km/h urban baseline so sweep behaves monotonically
    highSpeedBurstKmh: 30 + (base.highSpeedBurstKmh - 30) * thresholdScale,
    roughRoadVertMs2: base.roughRoadVertMs2 * thresholdScale,
    cooldownSec: base.cooldownSec,
  };
  const candidates: Array<{
    type: EventType;
    severity: 'caution' | 'risky';
    metric: string;
    observed: number;
    threshold: number;
    unit: string;
    priority: number;
  }> = [];

  if (sample.accelForwardMs2 <= t.harshBrakeMs2) {
    candidates.push({
      type: 'harshBrake',
      severity: sample.accelForwardMs2 <= t.harshBrakeMs2 * 1.25 ? 'risky' : 'caution',
      metric: 'Longitudinal decel',
      observed: Number(sample.accelForwardMs2.toFixed(2)),
      threshold: Number(t.harshBrakeMs2.toFixed(2)),
      unit: 'm/s²',
      priority: 5,
    });
  }

  if (sample.accelLateralMs2 >= t.sharpTurnLatMs2 || Math.abs(sample.accelLateralMs2) >= t.sharpTurnLatMs2) {
    const absLat = Math.abs(sample.accelLateralMs2);
    candidates.push({
      type: 'sharpTurn',
      severity: absLat >= t.sharpTurnLatMs2 * 1.25 ? 'risky' : 'caution',
      metric: 'Lateral accel',
      observed: Number(absLat.toFixed(2)),
      threshold: Number(t.sharpTurnLatMs2.toFixed(2)),
      unit: 'm/s²',
      priority: 4,
    });
  }

  if (sample.speedKmh >= t.highSpeedBurstKmh) {
    candidates.push({
      type: 'highSpeedBurst',
      severity: sample.speedKmh >= t.highSpeedBurstKmh + 8 ? 'risky' : 'caution',
      metric: 'Speed surge',
      observed: Number(sample.speedKmh.toFixed(1)),
      threshold: Number(t.highSpeedBurstKmh.toFixed(1)),
      unit: 'km/h',
      priority: 3,
    });
  }

  if (sample.accelForwardMs2 >= t.harshAccelMs2) {
    candidates.push({
      type: 'harshAccel',
      severity: sample.accelForwardMs2 >= t.harshAccelMs2 * 1.25 ? 'risky' : 'caution',
      metric: 'Longitudinal accel',
      observed: Number(sample.accelForwardMs2.toFixed(2)),
      threshold: Number(t.harshAccelMs2.toFixed(2)),
      unit: 'm/s²',
      priority: 2,
    });
  }

  if (sample.accelVerticalMs2 >= t.roughRoadVertMs2) {
    candidates.push({
      type: 'roughRoad',
      severity: 'caution',
      metric: 'Vertical shock',
      observed: Number(sample.accelVerticalMs2.toFixed(2)),
      threshold: Number(t.roughRoadVertMs2.toFixed(2)),
      unit: 'm/s²',
      priority: 1,
    });
  }

  candidates.sort((a, b) => b.priority - a.priority);

  for (const cand of candidates) {
    const lastSec = lastTriggeredByType[cand.type];
    if (lastSec !== undefined && sample.offsetSec - lastSec < t.cooldownSec) {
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
        headingDeltaDeg: Number(sample.headingDeltaDeg.toFixed(1)),
      },
      triggeredThreshold: {
        metric: cand.metric,
        observed: cand.observed,
        threshold: cand.threshold,
        unit: cand.unit,
      },
      message: EVENT_MESSAGES[cand.type],
      is_simulated: sample.is_simulated,
    };
  }

  return null;
}

/**
 * Runs the deterministic detector across an ordered trace of telemetry samples.
 */
export function detectEventsInTrace(
  samples: ReadonlyArray<TelemetrySample>,
  mode: ContextMode,
  mountMode: MountMode,
  idPrefix = 'evt',
  thresholdScale = 1.0,
): RideEvent[] {
  const lastTriggeredByType: Partial<Record<EventType, number>> = {};
  const events: RideEvent[] = [];

  for (const sample of samples) {
    const evt = evaluateSample(
      sample,
      mode,
      mountMode,
      lastTriggeredByType,
      idPrefix,
      thresholdScale,
    );
    if (evt) {
      lastTriggeredByType[evt.type] = sample.offsetSec;
      events.push(evt);
    }
  }
  return events;
}
