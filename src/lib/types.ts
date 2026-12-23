export type ContextMode = 'clear' | 'night' | 'rain' | 'night_rain';

export type EventType =
  | 'harshBrake'
  | 'harshAccel'
  | 'sharpTurn'
  | 'highSpeedBurst'
  | 'roughRoad';

export type MountMode = 'mount' | 'pocket' | 'simulated';

export type NudgeFeedback = 'useful' | 'not_useful' | null;

export interface GeoPoint {
  lat: number;
  lng: number;
  timestamp: number;
  speedKmh: number;
  accuracyM?: number;
}

export interface RawSignalSnapshot {
  accelForwardMs2: number;
  accelLateralMs2: number;
  accelVerticalMs2: number;
  speedKmh: number;
  headingDeltaDeg: number;
}

export interface ThresholdSpec {
  metric: string;
  observed: number;
  threshold: number;
  unit: string;
}

export interface RideEvent {
  id: string;
  type: EventType;
  timestamp: number;
  offsetSec: number;
  severity: 'caution' | 'risky';
  mode: ContextMode;
  mountMode: MountMode;
  rawSignals: RawSignalSnapshot;
  triggeredThreshold: ThresholdSpec;
  message: string;
  is_simulated: boolean;
}

export interface NudgeRecord {
  id: string;
  eventId: string;
  type: EventType;
  timestamp: number;
  text: string;
  feedback: NudgeFeedback;
  is_simulated: boolean;
}

export interface TelemetrySample {
  offsetSec: number;
  timestamp: number;
  lat: number;
  lng: number;
  speedKmh: number;
  accelForwardMs2: number;
  accelLateralMs2: number;
  accelVerticalMs2: number;
  headingDeltaDeg: number;
  is_simulated: boolean;
}

export interface TrimSummary {
  originalCount: number;
  trimmedCount: number;
  removedStartCount: number;
  removedEndCount: number;
  trimMeters: number;
  startTrimActualM: number;
  endTrimActualM: number;
  verified: boolean;
}

export interface RideRecord {
  id: string;
  riderPseudoId: string;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  distanceKm: number;
  trimmedDistanceKm: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  mode: ContextMode;
  isNight: boolean;
  isRain: boolean;
  mountMode: MountMode;
  events: RideEvent[];
  nudges: NudgeRecord[];
  /** Stored locally only for Replay inspection; never uploaded raw to server. */
  samples: TelemetrySample[];
  trimSummary: TrimSummary;
  checklistCompleted: boolean;
  checklistItems: Record<string, boolean>;
  is_simulated: boolean;
}

export interface PrivacySettings {
  optInSync: boolean;
  riderPseudoId: string;
  riderIdRotatedAt: number;
  deletionTokenHash: string;
  deletionTokenLocal: string;
  theme: 'dark' | 'light';
}

export interface ScoreDeduction {
  type: EventType;
  label: string;
  count: number;
  per100Km: number;
  weightPerEvent: number;
  baseDeduction: number;
  multiplier: number;
  deduction: number;
}

export interface ScoreResult {
  eligible: boolean;
  reason?: string;
  score: number | null;
  rating: 'Smooth' | 'Mindful' | 'Caution' | 'Insufficient Data';
  distanceKm: number;
  contextMultiplier: number;
  contextLabel: string;
  eventsPer100KmTotal: number;
  eventsPer100KmByType: Record<EventType, number>;
  deductions: ScoreDeduction[];
  topDrivers: ScoreDeduction[];
  rawPenalty: number;
}

export interface NudgeRateStats {
  totalNudges: number;
  ratedCount: number;
  usefulCount: number;
  notUsefulCount: number;
  usefulRatePct: number | null;
}

export interface HourBucket {
  hour: number;
  label: string;
  eventCount: number;
  rideMinutes: number;
}

export interface EventTypeBucket {
  type: EventType;
  label: string;
  count: number;
  per100Km: number;
}

export interface CoachTip {
  id: string;
  title: string;
  body: string;
  focus: EventType | 'night' | 'rain' | 'general';
}

export interface WeekOverWeekBadge {
  eligible: boolean;
  direction: 'improved' | 'steady' | 'regressed' | 'none';
  deltaEventsPer100Km: number | null;
  label: string;
}

export interface WeeklyCoachSummary {
  hasEnoughData: boolean;
  rideCount: number;
  totalKm: number;
  totalEvents: number;
  eventsPer100Km: number;
  hourBuckets: HourBucket[];
  typeBuckets: EventTypeBucket[];
  tips: CoachTip[];
  weekOverWeek: WeekOverWeekBadge;
  includesSimulated: boolean;
}
