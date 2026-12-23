import { APP_CONFIG, EVENT_LABELS } from './config';
import { ALL_EVENT_TYPES, roundTo } from './scoring';
import type {
  CoachTip,
  EventType,
  EventTypeBucket,
  HourBucket,
  RideRecord,
  WeekOverWeekBadge,
  WeeklyCoachSummary,
} from './types';

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12a';
  if (h < 12) return `${h}a`;
  if (h === 12) return '12p';
  return `${h - 12}p`;
}

/**
 * Buckets events and ride minutes by hour of day (0–23).
 */
export function bucketByHour(rides: ReadonlyArray<RideRecord>): HourBucket[] {
  const buckets: HourBucket[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: formatHourLabel(hour),
    eventCount: 0,
    rideMinutes: 0,
  }));

  for (const ride of rides) {
    const startHour = new Date(ride.startedAt).getHours();
    buckets[startHour].rideMinutes += Math.round(ride.durationSec / 60);
    for (const event of ride.events) {
      const eventHour = new Date(event.timestamp).getHours();
      buckets[eventHour].eventCount += 1;
    }
  }
  return buckets;
}

/**
 * Buckets events by event type and normalizes to per-100-km rate.
 */
export function bucketByEventType(
  rides: ReadonlyArray<RideRecord>,
  totalKm: number,
): EventTypeBucket[] {
  const counts: Record<EventType, number> = {
    harshBrake: 0,
    harshAccel: 0,
    sharpTurn: 0,
    highSpeedBurst: 0,
    roughRoad: 0,
  };

  for (const ride of rides) {
    for (const event of ride.events) {
      if (event.type in counts) counts[event.type] += 1;
    }
  }

  return ALL_EVENT_TYPES.map((type) => ({
    type,
    label: EVENT_LABELS[type],
    count: counts[type],
    per100Km: totalKm > 0 ? roundTo((counts[type] / totalKm) * 100, 1) : 0,
  })).sort((a, b) => b.count - a.count);
}

/**
 * Generates 2–3 calm, deterministic rule-based coaching tips.
 * Safety rule: never push speed, shorter travel time, or delivery pressure.
 */
export function generateRuleBasedTips(
  rides: ReadonlyArray<RideRecord>,
  typeBuckets: ReadonlyArray<EventTypeBucket>,
  totalKm: number,
): CoachTip[] {
  const tips: CoachTip[] = [];
  const topType = typeBuckets[0];
  const nightRides = rides.filter((r) => r.isNight);
  const rainRides = rides.filter((r) => r.isRain);

  if (topType && topType.count > 0) {
    switch (topType.type) {
      case 'harshBrake':
        tips.push({
          id: 'tip-harsh-brake',
          title: 'Build a bigger front buffer',
          body: `${topType.count} hard braking events (${topType.per100Km}/100 km). Leaving one extra bike-length before busy junctions lets you coast smoothly instead of grabbing the lever.`,
          focus: 'harshBrake',
        });
        break;
      case 'sharpTurn':
        tips.push({
          id: 'tip-sharp-turn',
          title: 'Settle before the corner',
          body: `${topType.count} sharp cornering events (${topType.per100Km}/100 km). Ease off the throttle before entering intersections so mid-turn lean stays calm on loose gravel or painted lines.`,
          focus: 'sharpTurn',
        });
        break;
      case 'harshAccel':
        tips.push({
          id: 'tip-harsh-accel',
          title: 'Roll on the throttle gently',
          body: `${topType.count} sharp acceleration events (${topType.per100Km}/100 km). Progressive throttle starts improve traction on wet patches and keep you steadier in mixed traffic.`,
          focus: 'harshAccel',
        });
        break;
      case 'highSpeedBurst':
        tips.push({
          id: 'tip-speed-surge',
          title: 'Hold a steady cruising pace',
          body: `${topType.count} sudden speed surges (${topType.per100Km}/100 km). Steady pacing cuts sudden braking ahead and leaves more time to scan side-street entries.`,
          focus: 'highSpeedBurst',
        });
        break;
      case 'roughRoad':
        tips.push({
          id: 'tip-rough-road',
          title: 'Scan pavement early',
          body: `${topType.count} rough-patch jolts (${topType.per100Km}/100 km). Spot speed breakers and potholes sooner and slow smoothly before the suspension loads up.`,
          focus: 'roughRoad',
        });
        break;
    }
  }

  if (rainRides.length > 0) {
    tips.push({
      id: 'tip-rain-margin',
      title: 'Extra margin on wet roads',
      body: `You logged ${rainRides.length} wet-condition ride${rainRides.length > 1 ? 's' : ''}. Double your following gap and avoid sudden front-brake input over painted crossings and manhole covers.`,
      focus: 'rain',
    });
  } else if (nightRides.length > 0) {
    tips.push({
      id: 'tip-night-scan',
      title: 'Stay relaxed after dark',
      body: `You logged ${nightRides.length} night ride${nightRides.length > 1 ? 's' : ''}. Dip high beams for oncoming riders and keep your pace calm enough to stop within your headlamp throw.`,
      focus: 'night',
    });
  }

  if (tips.length < 2 && totalKm > 0) {
    tips.push({
      id: 'tip-consistent-checks',
      title: 'Keep pre-ride checks quick',
      body: 'A 15-second pause for helmet strap, tyre pressure, and tail lamp check prevents more roadside surprises than any phone alert.',
      focus: 'general',
    });
  }

  if (tips.length < 3 && typeBuckets[1] && typeBuckets[1].count > 0) {
    const second = typeBuckets[1];
    tips.push({
      id: `tip-secondary-${second.type}`,
      title: `Watch ${second.label.toLowerCase()}`,
      body: `Your second most common signal is ${second.label.toLowerCase()} (${second.count} events). Smooth transitions here give the biggest lift to your riding comfort.`,
      focus: second.type,
    });
  }

  return tips.slice(0, 3);
}

/**
 * Computes a week-over-week improvement badge ONLY when both current and previous
 * 7-day windows meet minimum distance sample thresholds.
 */
export function computeWeekOverWeekBadge(
  rides: ReadonlyArray<RideRecord>,
  nowMs = Date.now(),
  minKm = APP_CONFIG.coach.minKmForWeeklyTrend,
): WeekOverWeekBadge {
  const currentStart = nowMs - ONE_WEEK_MS;
  const previousStart = nowMs - ONE_WEEK_MS * 2;

  const currentRides = rides.filter((r) => r.startedAt >= currentStart && r.startedAt <= nowMs);
  const previousRides = rides.filter(
    (r) => r.startedAt >= previousStart && r.startedAt < currentStart,
  );

  const curKm = currentRides.reduce((sum, r) => sum + r.distanceKm, 0);
  const prevKm = previousRides.reduce((sum, r) => sum + r.distanceKm, 0);

  if (curKm < minKm || prevKm < minKm) {
    return {
      eligible: false,
      direction: 'none',
      deltaEventsPer100Km: null,
      label: `Need ${minKm.toFixed(0)}+ km in both weeks for trend`,
    };
  }

  const curEvents = currentRides.reduce((sum, r) => sum + r.events.length, 0);
  const prevEvents = previousRides.reduce((sum, r) => sum + r.events.length, 0);

  const curRate = (curEvents / curKm) * 100;
  const prevRate = (prevEvents / prevKm) * 100;
  const delta = roundTo(curRate - prevRate, 1);

  if (delta <= -3) {
    return {
      eligible: true,
      direction: 'improved',
      deltaEventsPer100Km: delta,
      label: `${Math.abs(delta)} fewer events/100 km vs last week`,
    };
  }
  if (delta >= 3) {
    return {
      eligible: true,
      direction: 'regressed',
      deltaEventsPer100Km: delta,
      label: `${delta} more events/100 km vs last week`,
    };
  }
  return {
    eligible: true,
    direction: 'steady',
    deltaEventsPer100Km: delta,
    label: 'Holding steady vs last week',
  };
}

/**
 * Full deterministic Weekly Coach computation.
 */
export function buildWeeklyCoachSummary(
  rides: ReadonlyArray<RideRecord>,
  nowMs = Date.now(),
): WeeklyCoachSummary {
  const validRides = rides.filter((r) => r.distanceKm > 0);
  const totalKm = roundTo(
    validRides.reduce((sum, r) => sum + r.distanceKm, 0),
    2,
  );
  const totalEvents = validRides.reduce((sum, r) => sum + r.events.length, 0);
  const eventsPer100Km = totalKm > 0 ? roundTo((totalEvents / totalKm) * 100, 1) : 0;
  const hourBuckets = bucketByHour(validRides);
  const typeBuckets = bucketByEventType(validRides, totalKm);
  const includesSimulated = validRides.some((r) => r.is_simulated);

  const hasEnoughData =
    validRides.length >= APP_CONFIG.coach.minRidesForTips && totalKm >= APP_CONFIG.scoring.minDistanceKm;

  if (!hasEnoughData) {
    return {
      hasEnoughData: false,
      rideCount: validRides.length,
      totalKm,
      totalEvents,
      eventsPer100Km,
      hourBuckets,
      typeBuckets,
      tips: [],
      weekOverWeek: {
        eligible: false,
        direction: 'none',
        deltaEventsPer100Km: null,
        label: 'Complete more rides to unlock week-over-week trends',
      },
      includesSimulated,
    };
  }

  return {
    hasEnoughData: true,
    rideCount: validRides.length,
    totalKm,
    totalEvents,
    eventsPer100Km,
    hourBuckets,
    typeBuckets,
    tips: generateRuleBasedTips(validRides, typeBuckets, totalKm),
    weekOverWeek: computeWeekOverWeekBadge(validRides, nowMs),
    includesSimulated,
  };
}
