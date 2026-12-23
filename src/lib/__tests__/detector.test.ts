import { describe, expect, it } from 'vitest';
import { detectEventsInTrace, getEffectiveThresholds } from '../detector';
import type { TelemetrySample } from '../types';

function sample(overrides: Partial<TelemetrySample> & { offsetSec: number }): TelemetrySample {
  return {
    timestamp: 1700000000000 + overrides.offsetSec * 1000,
    lat: 12.97,
    lng: 77.64,
    speedKmh: 30,
    accelForwardMs2: 0,
    accelLateralMs2: 0,
    accelVerticalMs2: 1.0,
    headingDeltaDeg: 0,
    is_simulated: true,
    ...overrides,
  };
}

describe('event detector', () => {
  it('detects harsh braking and applies per-type cooldown', () => {
    const trace = [
      sample({ offsetSec: 0, accelForwardMs2: -3.9 }),
      sample({ offsetSec: 4, accelForwardMs2: -4.1 }), // within 12s cooldown
      sample({ offsetSec: 16, accelForwardMs2: -4.0 }), // after cooldown
    ];
    const events = detectEventsInTrace(trace, 'clear', 'mount');
    expect(events).toHaveLength(2);
    expect(events[0].type).toBe('harshBrake');
    expect(events[0].offsetSec).toBe(0);
    expect(events[1].offsetSec).toBe(16);
  });

  it('uses tighter speed threshold in night+rain mode', () => {
    const clearT = getEffectiveThresholds('clear', 'mount');
    const nightRainT = getEffectiveThresholds('night_rain', 'mount');
    expect(nightRainT.highSpeedBurstKmh).toBeLessThan(clearT.highSpeedBurstKmh);
  });

  it('applies pocket mount damping to reduce false positives', () => {
    const mountT = getEffectiveThresholds('clear', 'mount');
    const pocketT = getEffectiveThresholds('clear', 'pocket');
    expect(pocketT.harshAccelMs2).toBeGreaterThan(mountT.harshAccelMs2);
    expect(pocketT.sharpTurnLatMs2).toBeGreaterThan(mountT.sharpTurnLatMs2);
  });
});
