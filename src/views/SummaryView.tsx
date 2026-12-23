import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Moon,
  Route,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { EVENT_LABELS } from '../lib/config';
import { formatDistanceKm, formatDuration, formatShortDate } from '../lib/format';
import {
  ALL_EVENT_TYPES,
  computeNudgeUsefulRate,
  computeSafetyScore,
  getContextLabel,
} from '../lib/scoring';
import type { NudgeFeedback, RideRecord } from '../lib/types';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  SkeletonCard,
  StatTile,
  Timeline,
} from '../components/ui';

interface SummaryViewProps {
  rides: ReadonlyArray<RideRecord>;
  selectedRideId: string | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSelectRide: (rideId: string) => void;
  onRateNudge: (rideId: string, nudgeId: string, feedback: NudgeFeedback) => void;
  onGoToRide: () => void;
}

export function SummaryView({
  rides,
  selectedRideId,
  loading = false,
  error = null,
  onRetry,
  onSelectRide,
  onRateNudge,
  onGoToRide,
}: SummaryViewProps) {
  const [showFormula, setShowFormula] = useState(false);

  if (loading) {
    return (
      <div className="page-content">
        <SkeletonCard lines={4} />
        <SkeletonCard lines={3} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-content">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    );
  }

  if (rides.length === 0) {
    return (
      <div className="page-content">
        <Card>
          <EmptyState
            icon={<Route size={24} />}
            title="No rides recorded yet"
            description="Complete a ride or load SIMULATED demo rides from the Privacy tab to inspect your safety score and event timeline."
            actionLabel="Start a Ride"
            onAction={onGoToRide}
          />
        </Card>
      </div>
    );
  }

  const ride = rides.find((r) => r.id === selectedRideId) ?? rides[0];
  const score = computeSafetyScore(ride.events, ride.distanceKm, ride.mode);
  const allNudges = rides.flatMap((r) => r.nudges);
  const aggregateRate = computeNudgeUsefulRate(allNudges);
  const rideNudgeRate = computeNudgeUsefulRate(ride.nudges);

  const scoreAccent =
    score.rating === 'Smooth'
      ? 'var(--smooth)'
      : score.rating === 'Mindful'
        ? 'var(--caution)'
        : score.rating === 'Caution'
          ? 'var(--risky)'
          : 'var(--text-muted)';

  return (
    <div className="page-content">
      {/* Ride Switcher */}
      <div className="chip-scroll" role="tablist" aria-label="Select ride summary">
        {rides.map((r) => (
          <button
            key={r.id}
            type="button"
            role="tab"
            aria-selected={r.id === ride.id}
            className={`chip-btn ${r.id === ride.id ? 'chip-btn--active' : ''}`}
            onClick={() => onSelectRide(r.id)}
          >
            {formatShortDate(r.startedAt)} {r.is_simulated ? '· SIM' : ''}
          </button>
        ))}
      </div>

      {/* Hero Score Card */}
      <Card>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div className="row-wrap">
            <Badge
              tone={ride.isNight || ride.isRain ? 'accent' : 'neutral'}
              icon={
                ride.isRain ? (
                  <CloudRain size={13} />
                ) : ride.isNight ? (
                  <Moon size={13} />
                ) : (
                  <ShieldCheck size={13} />
                )
              }
            >
              {getContextLabel(ride.mode)}
            </Badge>
            {ride.is_simulated && <Badge tone="simulated">SIMULATED</Badge>}
          </div>
          <span className="small muted tabular">{formatDistanceKm(ride.distanceKm)}</span>
        </div>

        {score.eligible ? (
          <div className="row-between" style={{ alignItems: 'flex-end', gap: 14 }}>
            <div>
              <div className="small muted">Safety Score (0–100)</div>
              <div
                className="tabular"
                style={{ fontSize: '3.25rem', fontWeight: 800, lineHeight: 1.05, color: scoreAccent }}
              >
                {score.score}
              </div>
              <div className="row" style={{ marginTop: 6 }}>
                <Badge
                  tone={
                    score.rating === 'Smooth'
                      ? 'smooth'
                      : score.rating === 'Mindful'
                        ? 'caution'
                        : 'risky'
                  }
                >
                  {score.rating}
                </Badge>
                <span className="small muted tabular">
                  {score.eventsPer100KmTotal} events / 100 km
                </span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="small muted">Context factor</div>
              <div className="tabular" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                {score.contextMultiplier.toFixed(2)}×
              </div>
              <div className="small muted">-{score.rawPenalty} pts</div>
            </div>
          </div>
        ) : (
          <div className="stack-sm">
            <Badge tone="neutral" icon={<AlertTriangle size={13} />}>
              Not enough distance
            </Badge>
            <div className="muted small">
              {score.reason} Recorded {formatDistanceKm(ride.distanceKm)} in{' '}
              {formatDuration(ride.durationSec)}.
            </div>
          </div>
        )}

        <div className="stat-grid" style={{ marginTop: 14 }}>
          <StatTile
            label="Distance"
            value={formatDistanceKm(ride.distanceKm)}
            hint={`Trimmed ${formatDistanceKm(ride.trimmedDistanceKm)}`}
            icon={<Route size={13} />}
          />
          <StatTile
            label="Duration"
            value={formatDuration(ride.durationSec)}
            hint={`Avg ${ride.avgSpeedKmh} km/h`}
            icon={<Clock size={13} />}
          />
        </div>

        {/* Expandable Transparent Formula Breakdown */}
        {score.eligible && (
          <div style={{ marginTop: 14 }}>
            <button
              type="button"
              className="rr-btn rr-btn--ghost rr-btn--block"
              style={{ minHeight: 44, justifyContent: 'space-between', padding: '0 12px' }}
              aria-expanded={showFormula}
              onClick={() => setShowFormula((v) => !v)}
            >
              <span className="small" style={{ fontWeight: 600 }}>
                Formula breakdown (transparent weights)
              </span>
              {showFormula ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showFormula && (
              <div className="stack-sm small" style={{ marginTop: 10 }}>
                <div className="muted">
                  Score = clamp(0, 100, 100 − Σ ((events / km) × weight × 1.6 × context)).
                  Multiplier for <strong>{score.contextLabel}</strong> is{' '}
                  <strong className="tabular">{score.contextMultiplier.toFixed(2)}×</strong>.
                </div>
                {score.deductions.length === 0 ? (
                  <div className="muted">Zero deductions — no caution events triggered.</div>
                ) : (
                  score.deductions.map((d) => (
                    <div key={d.type} className="row-between tabular">
                      <span>
                        {d.label} ({d.count}× · wt {d.weightPerEvent})
                      </span>
                      <span style={{ color: 'var(--caution)', fontWeight: 650 }}>
                        −{d.deduction} pts
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Top 3 Drivers + Events per 100 km */}
      {score.eligible && (
        <Card title="Top Score Drivers" subtitle="Normalized events per 100 km by type.">
          {score.topDrivers.length > 0 ? (
            <div className="stack-sm" style={{ marginBottom: 12 }}>
              {score.topDrivers.map((d, idx) => (
                <div key={d.type} className="row-between">
                  <span className="small">
                    <strong>{idx + 1}.</strong> {d.label}
                  </span>
                  <span className="small tabular muted">
                    {d.per100Km}/100 km (−{d.deduction} pts)
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="small muted" style={{ marginBottom: 12 }}>
              Smooth ride — no event deductions recorded.
            </div>
          )}

          <div
            style={{
              borderTop: '1px solid var(--border)',
              paddingTop: 10,
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '6px 12px',
            }}
          >
            {ALL_EVENT_TYPES.map((type) => (
              <div key={type} className="row-between small">
                <span className="muted">{EVENT_LABELS[type]}</span>
                <span className="tabular" style={{ fontWeight: 650 }}>
                  {score.eventsPer100KmByType[type]}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Explicit "What this score is NOT" Card */}
      <Card title="What this score is NOT" subtitle="Designed strictly for rider self-awareness.">
        <ul className="small muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
          <li>
            <strong>Not for insurance pricing</strong> — never shared with insurers or used for penalties.
          </li>
          <li>
            <strong>Not surveillance</strong> — no employer tracking, no names, no phone numbers.
          </li>
          <li>
            <strong>Not a speed target</strong> — never rewards arriving faster or chasing delivery quotas.
          </li>
        </ul>
      </Card>

      {/* Nudge Feedback Loop */}
      <Card
        title="Nudge Feedback"
        subtitle="Help tune alerts — mark whether each nudge was helpful."
        headerRight={
          <Badge tone={aggregateRate.usefulRatePct !== null ? 'accent' : 'neutral'}>
            {aggregateRate.usefulRatePct !== null
              ? `${aggregateRate.usefulRatePct}% useful (${aggregateRate.ratedCount})`
              : 'No ratings yet'}
          </Badge>
        }
      >
        {ride.nudges.length === 0 ? (
          <div className="small muted">No nudges fired during this ride.</div>
        ) : (
          <div className="stack-sm">
            {rideNudgeRate.ratedCount > 0 && (
              <div className="small muted tabular">
                This ride: {rideNudgeRate.usefulCount}/{rideNudgeRate.ratedCount} marked useful (
                {rideNudgeRate.usefulRatePct}%)
              </div>
            )}
            {ride.nudges.map((nudge) => (
              <div
                key={nudge.id}
                style={{
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                  borderRadius: 'var(--radius-sm)',
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="row-between">
                  <span className="small" style={{ fontWeight: 600 }}>
                    {EVENT_LABELS[nudge.type]}
                  </span>
                  {nudge.is_simulated && <Badge tone="simulated">SIM</Badge>}
                </div>
                <div className="small muted">{nudge.text}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    className={`rr-btn ${nudge.feedback === 'useful' ? 'rr-btn--primary' : 'rr-btn--secondary'}`}
                    style={{ minHeight: 44, fontSize: '0.88rem' }}
                    aria-pressed={nudge.feedback === 'useful'}
                    onClick={() =>
                      onRateNudge(
                        ride.id,
                        nudge.id,
                        nudge.feedback === 'useful' ? null : 'useful',
                      )
                    }
                  >
                    <ThumbsUp size={15} />
                    <span>Useful</span>
                  </button>
                  <button
                    type="button"
                    className={`rr-btn ${nudge.feedback === 'not_useful' ? 'rr-btn--danger' : 'rr-btn--secondary'}`}
                    style={{ minHeight: 44, fontSize: '0.88rem' }}
                    aria-pressed={nudge.feedback === 'not_useful'}
                    onClick={() =>
                      onRateNudge(
                        ride.id,
                        nudge.id,
                        nudge.feedback === 'not_useful' ? null : 'not_useful',
                      )
                    }
                  >
                    <ThumbsDown size={15} />
                    <span>Not useful</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Event Timeline */}
      <Card
        title="Event Timeline"
        subtitle="Tap any event to inspect raw signals and triggered thresholds."
      >
        <Timeline events={ride.events} />
      </Card>
    </div>
  );
}
