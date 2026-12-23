import type { GeoPoint, TrimSummary } from './types';

const EARTH_RADIUS_M = 6371000;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Computes total path length in meters for an ordered sequence of points.
 */
export function totalPathMeters(points: ReadonlyArray<Pick<GeoPoint, 'lat' | 'lng'>>): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += haversineMeters(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
  }
  return total;
}

/**
 * Strictly trims at least `trimMeters` (default 300 m) from both the start and
 * end of a ride trace BEFORE any storage or upload. If the trace is shorter than
 * `2 * trimMeters`, all points are removed so home/work endpoints are never exposed.
 */
export function trimGeofenceEndpoints<T extends { lat: number; lng: number }>(
  points: ReadonlyArray<T>,
  trimMeters = 300,
): { trimmed: T[]; summary: TrimSummary } {
  if (trimMeters <= 0) {
    return {
      trimmed: [...points],
      summary: {
        originalCount: points.length,
        trimmedCount: points.length,
        removedStartCount: 0,
        removedEndCount: 0,
        trimMeters,
        startTrimActualM: 0,
        endTrimActualM: 0,
        verified: true,
      },
    };
  }

  if (points.length < 2) {
    return {
      trimmed: [],
      summary: {
        originalCount: points.length,
        trimmedCount: 0,
        removedStartCount: points.length,
        removedEndCount: 0,
        trimMeters,
        startTrimActualM: 0,
        endTrimActualM: 0,
        verified: true,
      },
    };
  }

  // Cumulative distance from start
  const cumStart: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    cumStart.push(
      cumStart[i - 1] +
        haversineMeters(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng),
    );
  }

  const totalM = cumStart[cumStart.length - 1];
  const roundedTotalM = Math.round(totalM * 10) / 10;
  if (totalM < trimMeters * 2) {
    return {
      trimmed: [],
      summary: {
        originalCount: points.length,
        trimmedCount: 0,
        removedStartCount: points.length,
        removedEndCount: 0,
        trimMeters,
        startTrimActualM: roundedTotalM,
        endTrimActualM: roundedTotalM,
        verified: true,
      },
    };
  }

  // First index where cumulative distance from start >= trimMeters
  let startIdx = 0;
  while (startIdx < points.length && cumStart[startIdx] < trimMeters) {
    startIdx += 1;
  }

  // Last index where distance remaining to end >= trimMeters
  let endIdx = points.length - 1;
  while (endIdx >= 0 && totalM - cumStart[endIdx] < trimMeters) {
    endIdx -= 1;
  }

  if (startIdx > endIdx) {
    return {
      trimmed: [],
      summary: {
        originalCount: points.length,
        trimmedCount: 0,
        removedStartCount: points.length,
        removedEndCount: 0,
        trimMeters,
        startTrimActualM: roundedTotalM,
        endTrimActualM: roundedTotalM,
        verified: true,
      },
    };
  }

  const trimmed = points.slice(startIdx, endIdx + 1);
  const startTrimActualM = cumStart[startIdx];
  const endTrimActualM = totalM - cumStart[endIdx];
  const verified = verifyTrimmedTrace(points, trimmed, trimMeters);

  return {
    trimmed,
    summary: {
      originalCount: points.length,
      trimmedCount: trimmed.length,
      removedStartCount: startIdx,
      removedEndCount: points.length - 1 - endIdx,
      trimMeters,
      startTrimActualM: Math.round(startTrimActualM * 10) / 10,
      endTrimActualM: Math.round(endTrimActualM * 10) / 10,
      verified,
    },
  };
}

/**
 * Independent verification helper confirming trimmed endpoints sit >= trimMeters
 * along the original trace from both start and end.
 */
export function verifyTrimmedTrace<T extends { lat: number; lng: number }>(
  original: ReadonlyArray<T>,
  trimmed: ReadonlyArray<T>,
  trimMeters = 300,
): boolean {
  if (trimmed.length === 0) return true;
  if (original.length < 2) return false;

  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  const startDist = haversineMeters(original[0].lat, original[0].lng, first.lat, first.lng);
  const endDist = haversineMeters(
    original[original.length - 1].lat,
    original[original.length - 1].lng,
    last.lat,
    last.lng,
  );

  // Also check path distance in case of curved start/end streets.
  const firstIdx = original.indexOf(first);
  const lastIdx = original.lastIndexOf(last);
  if (firstIdx < 0 || lastIdx < 0 || firstIdx > lastIdx) {
    return startDist >= trimMeters && endDist >= trimMeters;
  }

  const startPathDist = totalPathMeters(original.slice(0, firstIdx + 1));
  const endPathDist = totalPathMeters(original.slice(lastIdx));
  return startPathDist >= trimMeters && endPathDist >= trimMeters;
}

/**
 * Generates a cryptographically random hex token using Web Crypto API.
 */
export function generateRandomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure Web Crypto API is unavailable in this environment.');
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates a pseudonymous rotating rider ID (`rr_<hex>`). Never derived from
 * name, phone, email, or hardware serial.
 */
export function generatePseudoRiderId(): string {
  return `rr_${generateRandomHex(12)}`;
}

/**
 * Creates a SHA-256 hex digest using Web Crypto SubtleCrypto when available,
 * with a clear rejection if unavailable.
 */
export async function sha256Hex(input: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.digest !== 'function') {
    throw new Error('SubtleCrypto SHA-256 is unavailable in this environment.');
  }
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Lightweight, synchronous FNV-1a-style display fingerprint for local UI previews
 * (NOT used for authentication — actual deletion tokens use crypto.getRandomValues).
 */
export function shortDisplayFingerprint(token: string): string {
  if (!token) return 'none';
  return token.length > 10 ? `${token.slice(0, 6)}…${token.slice(-4)}` : token;
}

/**
 * Validates that a candidate rider pseudonymous ID matches our strict format.
 */
export function isValidPseudoRiderId(id: string): boolean {
  return /^rr_[a-f0-9]{16,64}$/.test(id);
}

/**
 * Strips control characters and neutralizes angle brackets for safe text rendering
 * of any dynamic or cached string.
 */
export function sanitizeText(value: unknown, maxLength = 240): string {
  if (typeof value !== 'string') return '';
  return value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Safely parses JSON from storage or service-worker cache and enforces a caller-provided
 * runtime type guard before returning data.
 */
export function parseValidatedJson<T>(
  raw: string | null | undefined,
  validator: (value: unknown) => value is T,
): T | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validator(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
