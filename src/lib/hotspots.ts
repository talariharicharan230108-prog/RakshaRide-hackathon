import { APP_CONFIG } from './config';
import { haversineMeters, parseValidatedJson, sanitizeText } from './privacy';
import type { EventType } from './types';

export interface HotspotCell {
  cell_id: string;
  center_lat: number;
  center_lng: number;
  bounds: {
    min_lat: number;
    min_lng: number;
    max_lat: number;
    max_lng: number;
  };
  event_count: number;
  unique_riders: number;
  top_event_type: EventType;
  type_counts: Partial<Record<EventType, number>>;
  mode_counts: Record<string, number>;
  is_simulated: boolean;
  cue_text: string;
}

export interface HotspotResponse {
  cells: HotspotCell[];
  exposed_count: number;
  suppressed_count: number;
  k_min_events: number;
  k_min_riders: number;
  is_simulated: boolean;
  pilot_zone: { city: string; area: string };
}

export interface TrendPoint {
  day: string;
  distance_km: number;
  event_count: number;
  events_per_100_km: number;
}

export interface TrendResponse {
  is_simulated: boolean;
  ride_count: number;
  unique_riders: number;
  total_km: number;
  series: TrendPoint[];
}

export interface HotspotSnapshot {
  is_simulated: boolean;
  pilot_zone: { city: string; area: string };
  hotspots: HotspotResponse;
  trends: TrendResponse;
}

export interface ProximityCue {
  cellId: string;
  distanceMeters: number;
  cueText: string;
  eventCount: number;
  uniqueRiders: number;
  is_simulated: boolean;
}

const HOTSPOT_CACHE_KEY = 'raksharide.hotspots.cache.v1';

function isHotspotCell(value: unknown): value is HotspotCell {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.cell_id === 'string' &&
    typeof c.center_lat === 'number' &&
    typeof c.center_lng === 'number' &&
    typeof c.event_count === 'number' &&
    typeof c.unique_riders === 'number' &&
    typeof c.is_simulated === 'boolean' &&
    c.event_count >= APP_CONFIG.privacy.kAnonymityMinEvents &&
    c.unique_riders >= APP_CONFIG.privacy.kAnonymityMinRiders
  );
}

function isHotspotResponse(value: unknown): value is HotspotResponse {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    Array.isArray(r.cells) &&
    r.cells.every(isHotspotCell) &&
    typeof r.exposed_count === 'number' &&
    typeof r.suppressed_count === 'number' &&
    typeof r.is_simulated === 'boolean'
  );
}

function isHotspotSnapshot(value: unknown): value is HotspotSnapshot {
  if (!value || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  return isHotspotResponse(s.hotspots) && Boolean(s.trends && typeof s.trends === 'object');
}

export function loadCachedHotspotSnapshot(): HotspotSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return parseValidatedJson(window.localStorage.getItem(HOTSPOT_CACHE_KEY), isHotspotSnapshot);
  } catch {
    return null;
  }
}

export function saveCachedHotspotSnapshot(snapshot: HotspotSnapshot): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(HOTSPOT_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Non-fatal: quota or private browsing mode
  }
}

/**
 * Fetches k-anonymous hotspot data from backend when available, caches it locally,
 * and falls back cleanly to the offline pre-cached snapshot when offline or server is down.
 */
export async function fetchHotspotSnapshot(
  isSimulated: boolean,
  filters?: { hour?: number | null; eventType?: string; mode?: string },
): Promise<{ snapshot: HotspotSnapshot; source: 'api' | 'cache' | 'bundled_offline' }> {
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
  const params = new URLSearchParams({ is_simulated: String(isSimulated) });
  if (filters?.hour !== null && filters?.hour !== undefined) params.set('hour', String(filters.hour));
  if (filters?.eventType && filters.eventType !== 'all') params.set('event_type', filters.eventType);
  if (filters?.mode && filters.mode !== 'all') params.set('mode', filters.mode);

  try {
    const [hsRes, trRes] = await Promise.all([
      fetch(`${apiBase}/api/v1/hotspots?${params.toString()}`, { signal: AbortSignal.timeout(2200) }),
      fetch(`${apiBase}/api/v1/trends?is_simulated=${String(isSimulated)}`, {
        signal: AbortSignal.timeout(2200),
      }),
    ]);
    if (hsRes.ok && trRes.ok) {
      const hsRaw = await hsRes.text();
      const hotspots = parseValidatedJson(hsRaw, isHotspotResponse);
      const trends = (await trRes.json()) as TrendResponse;
      if (hotspots && trends && typeof trends.ride_count === 'number') {
        const snapshot: HotspotSnapshot = {
          is_simulated: isSimulated,
          pilot_zone: hotspots.pilot_zone,
          hotspots,
          trends,
        };
        if (isSimulated) saveCachedHotspotSnapshot(snapshot);
        return { snapshot, source: 'api' };
      }
    }
  } catch {
    // Expected when running offline or backend server isn't started.
  }

  // Strict Real vs SIMULATED separation: never show SIMULATED data in Real mode.
  if (!isSimulated) {
    return {
      source: 'cache',
      snapshot: {
        is_simulated: false,
        pilot_zone: { city: APP_CONFIG.pilotZone.city, area: APP_CONFIG.pilotZone.area },
        hotspots: {
          cells: [],
          exposed_count: 0,
          suppressed_count: 0,
          k_min_events: APP_CONFIG.privacy.kAnonymityMinEvents,
          k_min_riders: APP_CONFIG.privacy.kAnonymityMinRiders,
          is_simulated: false,
          pilot_zone: { city: APP_CONFIG.pilotZone.city, area: APP_CONFIG.pilotZone.area },
        },
        trends: {
          is_simulated: false,
          ride_count: 0,
          unique_riders: 0,
          total_km: 0,
          series: [],
        },
      },
    };
  }

  const cached = loadCachedHotspotSnapshot();
  if (cached) {
    return { snapshot: cached, source: 'cache' };
  }

  const offlineRes = await fetch('/simulated-hotspots.json');
  const raw = await offlineRes.text();
  const bundled = parseValidatedJson(raw, isHotspotSnapshot);
  if (bundled) {
    saveCachedHotspotSnapshot(bundled);
    return { snapshot: bundled, source: 'bundled_offline' };
  }

  throw new Error('Unable to load k-anonymous hotspot cache.');
}

/**
 * Pure proximity check against cached k-anonymous hotspot cells with per-cell cooldown.
 * Works 100% offline with zero network calls.
 */
export function checkHotspotProximity(
  lat: number,
  lng: number,
  cells: ReadonlyArray<HotspotCell>,
  lastAlertByCellMs: Record<string, number>,
  nowMs: number,
  options?: { radiusMeters?: number; cooldownMs?: number },
): ProximityCue | null {
  const radiusM = options?.radiusMeters ?? 280;
  const cooldownMs = options?.cooldownMs ?? 60_000;

  let closest: ProximityCue | null = null;
  for (const cell of cells) {
    // Defense-in-depth: refuse to cue on cells below k-anonymity floor.
    if (
      cell.event_count < APP_CONFIG.privacy.kAnonymityMinEvents ||
      cell.unique_riders < APP_CONFIG.privacy.kAnonymityMinRiders
    ) {
      continue;
    }
    const lastMs = lastAlertByCellMs[cell.cell_id];
    if (lastMs !== undefined && nowMs - lastMs < cooldownMs) continue;

    const dist = haversineMeters(lat, lng, cell.center_lat, cell.center_lng);
    if (dist <= radiusM && (!closest || dist < closest.distanceMeters)) {
      closest = {
        cellId: cell.cell_id,
        distanceMeters: Math.round(dist),
        cueText: sanitizeText(cell.cue_text || 'Busy junction ahead, ease off', 80),
        eventCount: cell.event_count,
        uniqueRiders: cell.unique_riders,
        is_simulated: cell.is_simulated,
      };
    }
  }
  return closest;
}

/**
 * Speaks a short calm voice cue using Web Speech API when available.
 * Returns true if speech synthesis was invoked, false when falling back to visual banner only.
 */
export function speakCalmCue(text: string): boolean {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    const synth = window.speechSynthesis;
    if (typeof SpeechSynthesisUtterance === 'undefined') return false;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(sanitizeText(text, 80));
    utter.rate = 0.96;
    utter.pitch = 1.0;
    utter.volume = 0.9;
    utter.lang = 'en-IN';
    synth.speak(utter);
    return true;
  } catch {
    return false;
  }
}

/**
 * Filters an array of cached HotspotCells locally when running offline (mirrors backend filters).
 */
export function filterHotspotCells(
  cells: ReadonlyArray<HotspotCell>,
  eventType?: string,
  mode?: string,
): HotspotCell[] {
  return cells.filter((cell) => {
    if (eventType && eventType !== 'all') {
      if (!cell.type_counts[eventType as EventType]) return false;
    }
    if (mode && mode !== 'all') {
      const counts = cell.mode_counts || {};
      if (mode === 'night' && !counts.night && !counts.night_rain) return false;
      if (mode === 'rain' && !counts.rain && !counts.night_rain) return false;
      if (mode !== 'night' && mode !== 'rain' && !counts[mode]) return false;
    }
    return true;
  });
}
