import { describe, expect, it } from 'vitest';
import {
  generatePseudoRiderId,
  haversineMeters,
  isValidPseudoRiderId,
  parseValidatedJson,
  sanitizeText,
  totalPathMeters,
  trimGeofenceEndpoints,
  verifyTrimmedTrace,
} from '../privacy';

function makeStraightLine(count: number, stepMeters: number): Array<{ lat: number; lng: number }> {
  // Using mean spherical radius 6,371,000 m (~111,194.9 m per degree latitude)
  const latStep = stepMeters / 111194.9266;
  return Array.from({ length: count }, (_, i) => ({
    lat: 12.9719 + i * latStep,
    lng: 77.6412,
  }));
}

describe('privacy helpers', () => {
  it('computes accurate haversine distance', () => {
    const line = makeStraightLine(2, 500);
    const d = haversineMeters(line[0].lat, line[0].lng, line[1].lat, line[1].lng);
    expect(d).toBeGreaterThan(495);
    expect(d).toBeLessThan(505);
  });

  it('strictly trims at least 300 m from start and end', () => {
    const points = makeStraightLine(41, 50); // 2000 m total
    const { trimmed, summary } = trimGeofenceEndpoints(points, 300);

    expect(summary.verified).toBe(true);
    expect(summary.startTrimActualM).toBeGreaterThanOrEqual(300);
    expect(summary.endTrimActualM).toBeGreaterThanOrEqual(300);
    expect(trimmed.length).toBeGreaterThan(0);
    expect(summary.removedStartCount).toBeGreaterThanOrEqual(6);
    expect(summary.removedEndCount).toBeGreaterThanOrEqual(6);
    expect(totalPathMeters(trimmed)).toBeGreaterThan(1290);
    expect(verifyTrimmedTrace(points, trimmed, 300)).toBe(true);
  });

  it('removes all points when total ride distance is under 600 m (2x300 m)', () => {
    const shortLine = makeStraightLine(10, 50); // 450 m total
    const { trimmed, summary } = trimGeofenceEndpoints(shortLine, 300);
    expect(trimmed).toEqual([]);
    expect(summary.trimmedCount).toBe(0);
    expect(summary.verified).toBe(true);
    expect(Number.isInteger(summary.startTrimActualM * 10)).toBe(true);
    expect(Number.isInteger(summary.endTrimActualM * 10)).toBe(true);
  });

  it('fails verification when untrimmed endpoints are passed', () => {
    const points = makeStraightLine(41, 50);
    expect(verifyTrimmedTrace(points, points, 300)).toBe(false);
    expect(verifyTrimmedTrace(points, points.slice(2, -2), 300)).toBe(false);
  });

  it('generates valid cryptographically random pseudonymous rider IDs', () => {
    const a = generatePseudoRiderId();
    const b = generatePseudoRiderId();
    expect(a).not.toBe(b);
    expect(isValidPseudoRiderId(a)).toBe(true);
    expect(isValidPseudoRiderId('phone_9876543210')).toBe(false);
    expect(isValidPseudoRiderId('rr_short')).toBe(false);
  });

  it('sanitizes dynamic strings safely', () => {
    expect(sanitizeText('<script>alert(1)</script>')).toBe('scriptalert(1)/script');
    expect(sanitizeText('ok\u0000text')).toBe('ok text');
    expect(sanitizeText(12345)).toBe('');
  });

  it('validates cached JSON with strict runtime guard', () => {
    const isCount = (v: unknown): v is { count: number } =>
      Boolean(v && typeof v === 'object' && typeof (v as { count?: unknown }).count === 'number');
    expect(parseValidatedJson('{"count":3}', isCount)).toEqual({ count: 3 });
    expect(parseValidatedJson('{"count":"bad"}', isCount)).toBeNull();
    expect(parseValidatedJson('{broken json', isCount)).toBeNull();
    expect(parseValidatedJson(null, isCount)).toBeNull();
  });
});
