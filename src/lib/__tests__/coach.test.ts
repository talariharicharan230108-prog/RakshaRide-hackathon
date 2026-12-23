import { describe, expect, it } from 'vitest';
import {
  bucketByEventType,
  bucketByHour,
  buildWeeklyCoachSummary,
  computeWeekOverWeekBadge,
} from '../coach';
import { generateSimulatedRide } from '../simulator';

const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);

describe('weekly coach', () => {
  it('shows insufficient data guard when fewer than 2 rides exist', () => {
    const oneRide = generateSimulatedRide(
      {
        id: 't1',
        seed: 101,
        daysAgo: 1,
        hourOfDay: 10,
        durationSec: 240,
        isNight: false,
        isRain: false,
        intensity: 'calm',
        mountMode: 'simulated',
      },
      'rr_0123456789abcdef',
      NOW,
    );
    const summary = buildWeeklyCoachSummary([oneRide], NOW);
    expect(summary.hasEnoughData).toBe(false);
    expect(summary.tips).toHaveLength(0);
    expect(summary.weekOverWeek.eligible).toBe(false);
  });

  it('buckets events by hour (24 buckets) and by event type', () => {
    const r1 = generateSimulatedRide(
      {
        id: 't2',
        seed: 202,
        daysAgo: 2,
        hourOfDay: 19,
        durationSec: 400,
        isNight: true,
        isRain: false,
        intensity: 'busy',
        mountMode: 'simulated',
      },
      'rr_0123456789abcdef',
      NOW,
    );
    const hours = bucketByHour([r1]);
    expect(hours).toHaveLength(24);
    expect(hours[19].rideMinutes).toBeGreaterThan(0);

    const byType = bucketByEventType([r1], r1.distanceKm);
    expect(byType).toHaveLength(5);
    const totalCount = byType.reduce((sum, b) => sum + b.count, 0);
    expect(totalCount).toBe(r1.events.length);
  });

  it('generates calm rule-based tips without speed/delivery pressure language', () => {
    const rides = [
      generateSimulatedRide(
        {
          id: 't3',
          seed: 303,
          daysAgo: 1,
          hourOfDay: 20,
          durationSec: 500,
          isNight: true,
          isRain: true,
          intensity: 'busy',
          mountMode: 'simulated',
        },
        'rr_0123456789abcdef',
        NOW,
      ),
      generateSimulatedRide(
        {
          id: 't4',
          seed: 404,
          daysAgo: 4,
          hourOfDay: 9,
          durationSec: 500,
          isNight: false,
          isRain: false,
          intensity: 'moderate',
          mountMode: 'simulated',
        },
        'rr_0123456789abcdef',
        NOW,
      ),
    ];

    const summary = buildWeeklyCoachSummary(rides, NOW);
    expect(summary.hasEnoughData).toBe(true);
    expect(summary.tips.length).toBeGreaterThanOrEqual(2);
    expect(summary.tips.length).toBeLessThanOrEqual(3);
    expect(summary.includesSimulated).toBe(true);

    const banned = /faster|delivery time|quota|beat your record|hurry|rush/i;
    for (const tip of summary.tips) {
      expect(tip.title).not.toMatch(banned);
      expect(tip.body).not.toMatch(banned);
    }
  });

  it('gates week-over-week improvement badge on sufficient distance in both weeks', () => {
    const thisWeek = generateSimulatedRide(
      {
        id: 'tw',
        seed: 505,
        daysAgo: 2,
        hourOfDay: 10,
        durationSec: 700,
        isNight: false,
        isRain: false,
        intensity: 'calm',
        mountMode: 'simulated',
      },
      'rr_0123456789abcdef',
      NOW,
    );
    expect(computeWeekOverWeekBadge([thisWeek], NOW, 5).eligible).toBe(false);

    const lastWeek = generateSimulatedRide(
      {
        id: 'lw',
        seed: 606,
        daysAgo: 10,
        hourOfDay: 10,
        durationSec: 700,
        isNight: false,
        isRain: false,
        intensity: 'busy',
        mountMode: 'simulated',
      },
      'rr_0123456789abcdef',
      NOW,
    );
    const badge = computeWeekOverWeekBadge([thisWeek, lastWeek], NOW, 2);
    expect(badge.eligible).toBe(true);
    expect(['improved', 'steady', 'regressed']).toContain(badge.direction);
  });
});
