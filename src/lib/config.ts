import rawConfig from '../../raksharide.config.json';
import type { EventType } from './types';

export interface AppConfig {
  appName: string;
  version: string;
  pilotZone: {
    city: string;
    area: string;
    label: string;
    bounds: {
      minLat: number;
      maxLat: number;
      minLng: number;
      maxLng: number;
    };
    center: {
      lat: number;
      lng: number;
    };
    gridCellMeters: number;
  };
  privacy: {
    geofenceTrimMeters: number;
    kAnonymityMinEvents: number;
    kAnonymityMinRiders: number;
    optInSyncDefault: boolean;
    collectNamesOrPhones: boolean;
    uploadRawGpsTraces: boolean;
  };
  scoring: {
    minDistanceKm: number;
    weights: Record<EventType, number>;
    contextMultiplier: {
      clear: number;
      night: number;
      rain: number;
      nightAndRain: number;
    };
  };
  hud: {
    speedUnit: string;
    stopHoldMs: number;
    undoWindowMs: number;
    nightStartHour: number;
    nightEndHour: number;
  };
  coach: {
    minRidesForTips: number;
    minKmForWeeklyTrend: number;
  };
  dataFlags: {
    defaultSimulated: boolean;
  };
}

export const APP_CONFIG: AppConfig = rawConfig as AppConfig;

export const EVENT_LABELS: Record<EventType, string> = {
  harshBrake: 'Hard Braking',
  harshAccel: 'Sharp Acceleration',
  sharpTurn: 'Sharp Cornering',
  highSpeedBurst: 'Speed Surge',
  roughRoad: 'Rough Patch Jolt',
};
