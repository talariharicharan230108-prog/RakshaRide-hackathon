import { APP_CONFIG } from './config';
import {
  generatePseudoRiderId,
  generateRandomHex,
  isValidPseudoRiderId,
  parseValidatedJson,
  shortDisplayFingerprint,
} from './privacy';
import type { NudgeFeedback, PrivacySettings, RideRecord } from './types';

const RIDES_KEY = 'raksharide.rides.v1';
const SETTINGS_KEY = 'raksharide.settings.v1';

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function createDefaultSettings(): PrivacySettings {
  const deletionTokenLocal = generateRandomHex(24);
  return {
    optInSync: APP_CONFIG.privacy.optInSyncDefault,
    riderPseudoId: generatePseudoRiderId(),
    riderIdRotatedAt: Date.now(),
    deletionTokenLocal,
    deletionTokenHash: shortDisplayFingerprint(deletionTokenLocal),
    theme: 'dark',
  };
}

function isPrivacySettings(value: unknown): value is PrivacySettings {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.optInSync === 'boolean' &&
    typeof v.riderPseudoId === 'string' &&
    isValidPseudoRiderId(v.riderPseudoId) &&
    typeof v.riderIdRotatedAt === 'number' &&
    typeof v.deletionTokenLocal === 'string' &&
    typeof v.deletionTokenHash === 'string' &&
    (v.theme === 'dark' || v.theme === 'light')
  );
}

function isRideArray(value: unknown): value is RideRecord[] {
  if (!Array.isArray(value)) return false;
  return value.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const r = item as Record<string, unknown>;
    return (
      typeof r.id === 'string' &&
      typeof r.startedAt === 'number' &&
      typeof r.distanceKm === 'number' &&
      Array.isArray(r.events) &&
      Array.isArray(r.nudges) &&
      typeof r.is_simulated === 'boolean'
    );
  });
}

export function loadSettings(): PrivacySettings {
  if (!hasStorage()) return createDefaultSettings();
  const raw = window.localStorage.getItem(SETTINGS_KEY);
  const parsed = parseValidatedJson(raw, isPrivacySettings);
  if (parsed) return parsed;
  const defaults = createDefaultSettings();
  saveSettings(defaults);
  return defaults;
}

export function saveSettings(settings: PrivacySettings): void {
  if (!hasStorage()) return;
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadRides(): RideRecord[] {
  if (!hasStorage()) return [];
  const raw = window.localStorage.getItem(RIDES_KEY);
  const parsed = parseValidatedJson(raw, isRideArray);
  if (!parsed) return [];
  return [...parsed].sort((a, b) => b.startedAt - a.startedAt);
}

export function saveRides(rides: ReadonlyArray<RideRecord>): void {
  if (!hasStorage()) return;
  window.localStorage.setItem(RIDES_KEY, JSON.stringify(rides));
}

export function updateNudgeFeedback(
  rides: ReadonlyArray<RideRecord>,
  rideId: string,
  nudgeId: string,
  feedback: NudgeFeedback,
): RideRecord[] {
  const next = rides.map((ride) => {
    if (ride.id !== rideId) return ride;
    return {
      ...ride,
      nudges: ride.nudges.map((n) => (n.id === nudgeId ? { ...n, feedback } : n)),
    };
  });
  saveRides(next);
  return next;
}

/**
 * Local-only Delete My Data cascade (Phase 4). Phase 5 extends this to call the
 * token-verified server DELETE endpoint when opt-in sync is enabled.
 */
export function wipeAllLocalData(): { removedRides: number; settings: PrivacySettings } {
  const existingCount = loadRides().length;
  if (hasStorage()) {
    window.localStorage.removeItem(RIDES_KEY);
    window.localStorage.removeItem(SETTINGS_KEY);
  }
  const freshSettings = createDefaultSettings();
  saveSettings(freshSettings);
  return { removedRides: existingCount, settings: freshSettings };
}
