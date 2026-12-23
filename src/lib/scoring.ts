import { APP_CONFIG, EVENT_LABELS } from './config';
import type {
  ContextMode,
  EventType,
  NudgeRateStats,
  NudgeRecord,
  RideEvent,
  ScoreDeduction,
  ScoreResult,
} from './types';

export const ALL_EVENT_TYPES: ReadonlyArray<EventType> = [
  'harshBrake',
  'harshAccel',
  'sharpTurn',
  'highSpeedBurst',
  'roughRoad',
];

export function resolveContextMode(isNight: boolean, isRain: boolean): ContextMode {
  if (isNight && isRain) return 'night_rain';
  if (isNight) return 'night';
  if (isRain) return 'rain';
  return 'clear';
}

export function getContextLabel(mode: ContextMode): string {
  switch (mode) {
    case 'night_rain':
      return 'Night + Rain';
    case 'night':
      return 'Night';
    case 'rain':
      return 'Rain';
    default:
      return 'Clear';
  }
}

export function getContextMultiplier(mode: ContextMode): number {
  const m = APP_CONFIG.scoring.contextMultiplier;
  switch (mode) {
    case 'night_rain':
      return m.nightAndRain;
    case 'night':
      return m.night;
    case 'rain':
      return m.rain;
    default:
      return m.clear;
  }
}

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function computeEventsPer100Km(
  events: ReadonlyArray<Pick<RideEvent, 'type'>>,
  distanceKm: number,
): Record<EventType, number> {
  const counts: Record<EventType, number> = {
    harshBrake: 0,
    harshAccel: 0,
    sharpTurn: 0,
    highSpeedBurst: 0,
    roughRoad: 0,
  };

  for (const event of events) {
    if (event.type in counts) {
      counts[event.type] += 1;
    }
  }

  const safeKm = distanceKm > 0 ? distanceKm : 0;
  const result = { ...counts };
  for (const type of ALL_EVENT_TYPES) {
    result[type] = safeKm > 0 ? roundTo((counts[type] / safeKm) * 100, 1) : 0;
  }
  return result;
}

/**
 * Transparent 0–100 Safety Score formula:
 * - Requires distance >= 1.0 km (configurable in raksharide.config.json).
 * - Each event deducts its documented weight scaled to a normalized 10 km baseline
 *   equivalent (`per100Km / 10` * weight * contextMultiplier) so short and long rides
 *   are compared fairly without rewarding excessive speed.
 * - Score is clamped to [0, 100].
 */
export function computeSafetyScore(
  events: ReadonlyArray<Pick<RideEvent, 'type'>>,
  distanceKm: number,
  mode: ContextMode,
  minDistanceKm = APP_CONFIG.scoring.minDistanceKm,
): ScoreResult {
  const eventsPer100KmByType = computeEventsPer100Km(events, distanceKm);
  const eventsPer100KmTotal =
    distanceKm > 0 ? roundTo((events.length / distanceKm) * 100, 1) : 0;
  const contextMultiplier = getContextMultiplier(mode);
  const contextLabel = getContextLabel(mode);

  if (!Number.isFinite(distanceKm) || distanceKm < minDistanceKm) {
    return {
      eligible: false,
      reason: `Ride is under ${minDistanceKm.toFixed(1)} km — score is withheld to avoid noisy ratings.`,
      score: null,
      rating: 'Insufficient Data',
      distanceKm: roundTo(Math.max(0, distanceKm), 2),
      contextMultiplier,
      contextLabel,
      eventsPer100KmTotal,
      eventsPer100KmByType,
      deductions: [],
      topDrivers: [],
      rawPenalty: 0,
    };
  }

  const counts: Record<EventType, number> = {
    harshBrake: 0,
    harshAccel: 0,
    sharpTurn: 0,
    highSpeedBurst: 0,
    roughRoad: 0,
  };
  for (const event of events) {
    if (event.type in counts) counts[event.type] += 1;
  }

  const deductions: ScoreDeduction[] = [];
  let totalPenalty = 0;

  for (const type of ALL_EVENT_TYPES) {
    const count = counts[type];
    const weightPerEvent = APP_CONFIG.scoring.weights[type];
    const per100Km = eventsPer100KmByType[type];
    // Normalized per-10 km equivalent penalty (capped fairly across ride lengths)
    const baseDeduction = (per100Km / 100) * weightPerEvent * 1.6;
    const deduction = roundTo(baseDeduction * contextMultiplier, 1);
    totalPenalty += deduction;

    if (count > 0 || deduction > 0) {
      deductions.push({
        type,
        label: EVENT_LABELS[type],
        count,
        per100Km,
        weightPerEvent,
        baseDeduction: roundTo(baseDeduction, 1),
        multiplier: contextMultiplier,
        deduction,
      });
    }
  }

  deductions.sort((a, b) => b.deduction - a.deduction);
  const rawPenalty = roundTo(totalPenalty, 1);
  const score = Math.max(0, Math.min(100, Math.round(100 - rawPenalty)));

  let rating: ScoreResult['rating'] = 'Smooth';
  if (score < 60) rating = 'Caution';
  else if (score < 82) rating = 'Mindful';

  return {
    eligible: true,
    score,
    rating,
    distanceKm: roundTo(distanceKm, 2),
    contextMultiplier,
    contextLabel,
    eventsPer100KmTotal,
    eventsPer100KmByType,
    deductions,
    topDrivers: deductions.slice(0, 3),
    rawPenalty,
  };
}

/**
 * Computes aggregate Useful Rate (%) across tagged nudges.
 * Returns `usefulRatePct: null` if zero nudges have been rated yet.
 */
export function computeNudgeUsefulRate(
  nudges: ReadonlyArray<Pick<NudgeRecord, 'feedback'>>,
): NudgeRateStats {
  const totalNudges = nudges.length;
  let usefulCount = 0;
  let notUsefulCount = 0;

  for (const nudge of nudges) {
    if (nudge.feedback === 'useful') usefulCount += 1;
    else if (nudge.feedback === 'not_useful') notUsefulCount += 1;
  }

  const ratedCount = usefulCount + notUsefulCount;
  const usefulRatePct = ratedCount > 0 ? Math.round((usefulCount / ratedCount) * 100) : null;

  return {
    totalNudges,
    ratedCount,
    usefulCount,
    notUsefulCount,
    usefulRatePct,
  };
}
