import { describe, expect, it } from 'vitest';
import {
  computeEventsPer100Km,
  computeNudgeUsefulRate,
  computeSafetyScore,
  resolveContextMode,
} from '../scoring';

describe('scoring & nudge rate', () => {
  it('withholds score for rides shorter than 1.0 km', () => {
    const res = computeSafetyScore([{ type: 'harshBrake' }], 0.85, 'clear');
    expect(res.eligible).toBe(false);
    expect(res.score).toBeNull();
    expect(res.rating).toBe('Insufficient Data');
  });

  it('returns 100 Smooth for an event-free ride >= 1 km', () => {
    const res = computeSafetyScore([], 5.0, 'clear');
    expect(res.eligible).toBe(true);
    expect(res.score).toBe(100);
    expect(res.rating).toBe('Smooth');
    expect(res.topDrivers).toHaveLength(0);
  });

  it('normalizes events per 100 km accurately', () => {
    const byType = computeEventsPer100Km(
      [{ type: 'harshBrake' }, { type: 'harshBrake' }, { type: 'sharpTurn' }],
      4.0,
    );
    expect(byType.harshBrake).toBe(50);
    expect(byType.sharpTurn).toBe(25);
    expect(byType.harshAccel).toBe(0);
  });

  it('applies context multiplier transparently for night and rain', () => {
    const events = [{ type: 'harshBrake' as const }, { type: 'sharpTurn' as const }];
    const clear = computeSafetyScore(events, 5, resolveContextMode(false, false));
    const nightRain = computeSafetyScore(events, 5, resolveContextMode(true, true));
    expect(clear.score).not.toBeNull();
    expect(nightRain.score).not.toBeNull();
    expect(nightRain.contextMultiplier).toBeGreaterThan(clear.contextMultiplier);
    expect(nightRain.rawPenalty).toBeGreaterThan(clear.rawPenalty);
    expect(nightRain.topDrivers).toHaveLength(2);
  });

  it('clamps score at 0 for extreme event counts', () => {
    const events = Array.from({ length: 40 }, () => ({ type: 'highSpeedBurst' as const }));
    const res = computeSafetyScore(events, 1.0, 'night_rain');
    expect(res.score).toBe(0);
    expect(res.rating).toBe('Caution');
  });

  it('computes nudge useful rate accurately', () => {
    expect(computeNudgeUsefulRate([]).usefulRatePct).toBeNull();
    expect(computeNudgeUsefulRate([{ feedback: null }]).usefulRatePct).toBeNull();

    const stats = computeNudgeUsefulRate([
      { feedback: 'useful' },
      { feedback: 'useful' },
      { feedback: 'useful' },
      { feedback: 'not_useful' },
      { feedback: null },
    ]);
    expect(stats.totalNudges).toBe(5);
    expect(stats.ratedCount).toBe(4);
    expect(stats.usefulCount).toBe(3);
    expect(stats.notUsefulCount).toBe(1);
    expect(stats.usefulRatePct).toBe(75);
  });
});
