import { APP_CONFIG } from './config';
import { detectEventsInTrace } from './detector';
import { totalPathMeters, trimGeofenceEndpoints } from './privacy';
import { resolveContextMode, roundTo } from './scoring';
import type { NudgeRecord, RideRecord, TelemetrySample } from './types';

/**
 * Deterministic mulberry32 PRNG so SIMULATED rides are 100% reproducible.
 */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DemoRideSpec {
  id: string;
  seed: number;
  daysAgo: number;
  hourOfDay: number;
  durationSec: number;
  isNight: boolean;
  isRain: boolean;
  intensity: 'calm' | 'moderate' | 'busy';
  mountMode: 'mount' | 'pocket' | 'simulated';
}

export function generateSimulatedRide(
  spec: DemoRideSpec,
  riderPseudoId: string,
  nowMs = Date.now(),
): RideRecord {
  const rng = createSeededRng(spec.seed);
  const startDate = new Date(nowMs - spec.daysAgo * 24 * 60 * 60 * 1000);
  startDate.setHours(spec.hourOfDay, Math.floor(rng() * 35), 0, 0);
  const startedAt = startDate.getTime();
  const mode = resolveContextMode(spec.isNight, spec.isRain);

  const center = APP_CONFIG.pilotZone.center;
  const stepSec = 4;
  const count = Math.max(12, Math.floor(spec.durationSec / stepSec));
  const samples: TelemetrySample[] = [];

  // Pass smoothly through Madhapur center (17.4483, 78.3915) so Replay exercises offline hotspot cues
  let lat = center.lat - 0.008 + (rng() - 0.5) * 0.0015;
  let lng = center.lng - 0.007 + (rng() - 0.5) * 0.0015;
  let speed = 24;

  const eventChance =
    spec.intensity === 'busy' ? 0.14 : spec.intensity === 'moderate' ? 0.08 : 0.03;

  for (let i = 0; i < count; i += 1) {
    const offsetSec = i * stepSec;
    const progress = i / Math.max(1, count - 1);

    // Smooth corridor cruise with realistic ramp-up and ramp-down
    const baseSpeed =
      progress < 0.08 || progress > 0.92
        ? 18 + rng() * 8
        : (spec.isNight ? 32 : 34) + Math.sin(i * 0.25) * 8 + (rng() - 0.5) * 5;
    speed = Math.max(0, Math.min(68, baseSpeed));

    const metersMoved = (speed / 3.6) * stepSec;
    const bearingRad = 0.72 + Math.sin(i * 0.12) * 0.28;
    lat += (metersMoved * Math.cos(bearingRad)) / 111320;
    lng += (metersMoved * Math.sin(bearingRad)) / (111320 * Math.cos((lat * Math.PI) / 180));

    let accelFwd = (rng() - 0.5) * 1.1;
    let accelLat = (rng() - 0.5) * 1.2;
    let accelVert = 0.8 + rng() * 1.0;
    let headingDelta = (rng() - 0.5) * 6;

    // Inject occasional deterministic urban events
    const roll = rng();
    if (i > 4 && i < count - 4 && roll < eventChance) {
      const pick = rng();
      if (pick < 0.36) {
        accelFwd = -3.4 - rng() * 1.1;
        speed = Math.max(12, speed - 12);
      } else if (pick < 0.62) {
        accelLat = 3.2 + rng() * 1.2;
        headingDelta = 18 + rng() * 16;
      } else if (pick < 0.78) {
        accelFwd = 2.95 + rng() * 0.8;
      } else if (pick < 0.9) {
        speed = 56 + rng() * 11;
      } else {
        accelVert = 4.5 + rng() * 1.2;
      }
    }

    samples.push({
      offsetSec,
      timestamp: startedAt + offsetSec * 1000,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      speedKmh: Number(speed.toFixed(1)),
      accelForwardMs2: Number(accelFwd.toFixed(2)),
      accelLateralMs2: Number(accelLat.toFixed(2)),
      accelVerticalMs2: Number(accelVert.toFixed(2)),
      headingDeltaDeg: Number(headingDelta.toFixed(1)),
      is_simulated: true,
    });
  }

  const rawMeters = totalPathMeters(samples);
  const { trimmed, summary } = trimGeofenceEndpoints(
    samples,
    APP_CONFIG.privacy.geofenceTrimMeters,
  );
  const trimmedMeters = totalPathMeters(trimmed);

  const events = detectEventsInTrace(samples, mode, spec.mountMode, spec.id);
  const nudges: NudgeRecord[] = events.map((evt, idx) => ({
    id: `${spec.id}_nudge_${idx}`,
    eventId: evt.id,
    type: evt.type,
    timestamp: evt.timestamp,
    text: evt.message,
    feedback: idx % 4 === 3 ? 'not_useful' : idx % 3 === 0 ? 'useful' : null,
    is_simulated: true,
  }));

  const maxSpeedKmh = roundTo(
    samples.reduce((max, s) => Math.max(max, s.speedKmh), 0),
    1,
  );
  const avgSpeedKmh = roundTo(
    samples.reduce((sum, s) => sum + s.speedKmh, 0) / Math.max(1, samples.length),
    1,
  );

  return {
    id: spec.id,
    riderPseudoId,
    startedAt,
    endedAt: startedAt + spec.durationSec * 1000,
    durationSec: spec.durationSec,
    distanceKm: roundTo(rawMeters / 1000, 2),
    trimmedDistanceKm: roundTo(trimmedMeters / 1000, 2),
    maxSpeedKmh,
    avgSpeedKmh,
    mode,
    isNight: spec.isNight,
    isRain: spec.isRain,
    mountMode: spec.mountMode,
    events,
    nudges,
    samples,
    trimSummary: summary,
    checklistCompleted: true,
    checklistItems: {
      helmet: true,
      lights: true,
      brakes: true,
      tyres: true,
      mount: spec.mountMode !== 'pocket',
    },
    is_simulated: true,
  };
}

/**
 * Generates a realistic 2-week seeded demo ride set for immediate evaluation
 * of Summary, Event Timeline, Nudge Useful Rate, Replay, and Weekly Coach.
 * Every record is explicitly flagged `is_simulated: true`.
 */
export function generateDemoRideSet(
  riderPseudoId: string,
  nowMs = Date.now(),
): RideRecord[] {
  const specs: DemoRideSpec[] = [
    {
      id: 'sim_ride_01',
      seed: 10421,
      daysAgo: 1,
      hourOfDay: 19,
      durationSec: 420,
      isNight: true,
      isRain: false,
      intensity: 'moderate',
      mountMode: 'simulated',
    },
    {
      id: 'sim_ride_02',
      seed: 20813,
      daysAgo: 3,
      hourOfDay: 9,
      durationSec: 520,
      isNight: false,
      isRain: true,
      intensity: 'calm',
      mountMode: 'simulated',
    },
    {
      id: 'sim_ride_03',
      seed: 31197,
      daysAgo: 5,
      hourOfDay: 18,
      durationSec: 480,
      isNight: false,
      isRain: false,
      intensity: 'moderate',
      mountMode: 'simulated',
    },
    {
      id: 'sim_ride_04',
      seed: 42019,
      daysAgo: 9,
      hourOfDay: 21,
      durationSec: 560,
      isNight: true,
      isRain: true,
      intensity: 'busy',
      mountMode: 'simulated',
    },
    {
      id: 'sim_ride_05',
      seed: 55103,
      daysAgo: 11,
      hourOfDay: 8,
      durationSec: 500,
      isNight: false,
      isRain: false,
      intensity: 'busy',
      mountMode: 'simulated',
    },
  ];

  return specs
    .map((spec) => generateSimulatedRide(spec, riderPseudoId, nowMs))
    .sort((a, b) => b.startedAt - a.startedAt);
}
