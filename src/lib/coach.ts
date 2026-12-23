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
          title: 'Brake early at junctions',
          body: `Steady braking before junctions saves fuel and keeps you safe (${topType.count} sudden stops so far).`,
          focus: 'harshBrake',
        });
        break;
      case 'sharpTurn':
        tips.push({
          id: 'tip-sharp-turn',
          title: 'Slow down before corners',
          body: `Easing off before a turn gives better grip on loose sand and paint (${topType.count} sharp turns).`,
          focus: 'sharpTurn',
        });
        break;
      case 'harshAccel':
        tips.push({
          id: 'tip-harsh-accel',
          title: 'Smooth, steady starts',
          body: `Gentle pickup in traffic saves petrol and keeps your ride balanced (${topType.count} fast pickups).`,
          focus: 'harshAccel',
        });
        break;
      case 'highSpeedBurst':
        tips.push({
          id: 'tip-speed-surge',
          title: 'Keep a steady pace',
          body: `A calm, steady speed gives extra time when autos or pedestrians step out (${topType.count} bursts).`,
          focus: 'highSpeedBurst',
        });
        break;
      case 'roughRoad':
        tips.push({
          id: 'tip-rough-road',
          title: 'Spot bumps a bit sooner',
          body: `Slowing gently before potholes and breakers protects your tyres and back (${topType.count} bumps).`,
          focus: 'roughRoad',
        });
        break;
    }
  }

  if (rainRides.length > 0) {
    tips.push({
      id: 'tip-rain-margin',
      title: 'Extra gap on wet roads',
      body: `Keep double distance in the rain — zebra lines and manhole covers get slippery fast.`,
      focus: 'rain',
    });
  } else if (nightRides.length > 0) {
    tips.push({
      id: 'tip-night-scan',
      title: 'Take it easy at night',
      body: `Use low beam for oncoming riders and ride slow enough to stop inside your headlight view.`,
      focus: 'night',
    });
  }

  if (tips.length < 2 && totalKm > 0) {
    tips.push({
      id: 'tip-consistent-checks',
      title: 'A 15-second check helps',
      body: 'Checking your helmet strap, tyres, and tail light prevents most small surprises on the road.',
      focus: 'general',
    });
  }

  if (tips.length < 3 && typeBuckets[1] && typeBuckets[1].count > 0) {
    const second = typeBuckets[1];
    tips.push({
      id: `tip-secondary-${second.type}`,
      title: `Keep an eye on ${second.label.toLowerCase()}`,
      body: `Easing up on ${second.label.toLowerCase()} (${second.count} times) will make your daily commute feel smoother.`,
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
      label: `Ride ${minKm.toFixed(0)}+ km each week to see progress`,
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
      label: `${Math.abs(delta)} fewer alerts / 100 km than last week`,
    };
  }
  if (delta >= 3) {
    return {
      eligible: true,
      direction: 'regressed',
      deltaEventsPer100Km: delta,
      label: `${delta} more alerts / 100 km than last week`,
    };
  }
  return {
    eligible: true,
    direction: 'steady',
    deltaEventsPer100Km: delta,
    label: 'Same steady pace as last week',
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
