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
            title="No trips yet"
            description="Go for a short ride or load demo trips from the Safety tab to see your score and alerts."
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
    score.rating === 'Great'
      ? 'var(--smooth)'
      : score.rating === 'Good'
        ? 'var(--caution)'
        : score.rating === 'Take Care'
          ? 'var(--risky)'
          : 'var(--text-muted)';

  return (
    <div className="page-content">
      {/* Trip Switcher */}
      <div className="chip-scroll" role="tablist" aria-label="Choose a trip">
        {rides.map((r) => (
          <button
            key={r.id}
            type="button"
            role="tab"
            aria-selected={r.id === ride.id}
            className={`chip-btn ${r.id === ride.id ? 'chip-btn--active' : ''}`}
            onClick={() => onSelectRide(r.id)}
          >
            {formatShortDate(r.startedAt)} {r.is_simulated ? '· Demo' : ''}
          </button>
        ))}
      </div>

      {/* Hero Score Card */}
      <Card>
        <div className="row-between" style={{ marginBottom: 14 }}>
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
            {ride.is_simulated && (
              <Badge tone="simulated" title="Simulated demo data">
                DEMO DATA
              </Badge>
            )}
          </div>
          <span className="small muted tabular">{formatDistanceKm(ride.distanceKm)}</span>
        </div>

        {score.eligible ? (
          <div className="row-between" style={{ alignItems: 'center', gap: 14 }}>
            <div>
              <div className="small muted">Trip Score (out of 100)</div>
              <div
                className="tabular"
                style={{ fontSize: '3.4rem', fontWeight: 800, lineHeight: 1.05, color: scoreAccent }}
              >
                {score.score}
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <Badge
                  tone={
                    score.rating === 'Great'
                      ? 'smooth'
                      : score.rating === 'Good'
                        ? 'caution'
                        : 'risky'
                  }
                >
                  {score.rating}
                </Badge>
                <span className="small muted tabular">
                  {score.eventsPer100KmTotal} alerts / 100 km
                </span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="small muted">Road factor</div>
              <div className="tabular" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                {score.contextMultiplier.toFixed(2)}×
              </div>
              <div className="small muted">−{score.rawPenalty} pts</div>
            </div>
          </div>
        ) : (
          <div className="stack-sm">
            <Badge tone="neutral" icon={<AlertTriangle size={13} />}>
              Short trip
            </Badge>
            <div style={{ fontSize: '0.96rem', fontWeight: 600 }}>
              {score.reason}
            </div>
            <div className="small muted">
              This trip was {formatDistanceKm(ride.distanceKm)} in {formatDuration(ride.durationSec)}.
            </div>
          </div>
        )}

        <div className="stat-grid" style={{ marginTop: 16 }}>
          <StatTile
            label="Distance"
            value={formatDistanceKm(ride.distanceKm)}
            hint="Start & end hidden"
            icon={<Route size={13} />}
          />
          <StatTile
            label="Time"
            value={formatDuration(ride.durationSec)}
            hint={`Avg ${ride.avgSpeedKmh} km/h`}
            icon={<Clock size={13} />}
          />
        </div>

        {/* Friendly reassurance right under the score */}
        <div className="privacy-callout" style={{ marginTop: 14 }}>
          <ShieldCheck size={17} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
          <span className="small">
            <strong>Just a helper</strong> — not for fines, insurance, or tracking you.
          </span>
        </div>

        {/* Optional expandable math breakdown */}
        {score.eligible && (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="rr-btn rr-btn--ghost rr-btn--block"
              style={{ minHeight: 42, justifyContent: 'space-between', padding: '0 12px' }}
              aria-expanded={showFormula}
              onClick={() => setShowFormula((v) => !v)}
            >
              <span className="small" style={{ fontWeight: 600 }}>
                How this score is calculated
              </span>
              {showFormula ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showFormula && (
              <div className="stack-sm small" style={{ marginTop: 10 }}>
                <div className="muted">
                  You start at <strong>100</strong>. Points are subtracted for bumpy or sudden
                  moments based on trip distance. Rain and night roads count slightly more (
                  <strong className="tabular">{score.contextMultiplier.toFixed(2)}×</strong>).
                </div>
                {score.deductions.length === 0 ? (
                  <div className="muted">Zero deductions — smooth riding all the way!</div>
                ) : (
                  score.deductions.map((d) => (
                    <div key={d.type} className="row-between tabular">
                      <span>
                        {d.label} ({d.count}×)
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

      {/* Top 3 things to watch */}
      {score.eligible && (
        <Card title="Top 3 things to watch" subtitle="Simple breakdown — alerts per 100 km.">
          {score.topDrivers.length > 0 ? (
            <div className="stack-sm" style={{ marginBottom: 14 }}>
              {score.topDrivers.map((d, idx) => (
                <div key={d.type} className="row-between">
                  <span className="small" style={{ fontWeight: 600 }}>
                    {idx + 1}. {d.label}
                  </span>
                  <span className="small tabular muted">
                    {d.count} time{d.count === 1 ? '' : 's'} (−{d.deduction} pts)
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="small muted" style={{ marginBottom: 14 }}>
              Nothing to worry about — very smooth trip!
            </div>
          )}

          <div
            style={{
              borderTop: '1px solid var(--border)',
              paddingTop: 12,
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '8px 14px',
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

      {/* Helpful / Not helpful Alert Feedback */}
      <Card
        title="Were these alerts helpful?"
        subtitle="Your feedback makes reminders calmer and smarter."
        headerRight={
          <Badge tone={aggregateRate.usefulRatePct !== null ? 'accent' : 'neutral'}>
            {aggregateRate.usefulRatePct !== null
              ? `${aggregateRate.usefulRatePct}% helpful`
              : 'Not rated yet'}
          </Badge>
        }
      >
        {ride.nudges.length === 0 ? (
          <div className="small muted">No alerts popped up on this trip.</div>
        ) : (
          <div className="stack-sm">
            {rideNudgeRate.ratedCount > 0 && (
              <div className="small muted tabular">
                This trip: {rideNudgeRate.usefulCount} of {rideNudgeRate.ratedCount} marked helpful
              </div>
            )}
            {ride.nudges.map((nudge) => (
              <div
                key={nudge.id}
                style={{
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                  borderRadius: 14,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div className="row-between">
                  <span className="small" style={{ fontWeight: 650 }}>
                    {EVENT_LABELS[nudge.type]}
                  </span>
                  {nudge.is_simulated && (
                    <Badge tone="simulated" title="Simulated demo data">
                      DEMO
                    </Badge>
                  )}
                </div>
                <div className="small muted">{nudge.text}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    className={`rr-btn ${nudge.feedback === 'useful' ? 'rr-btn--primary' : 'rr-btn--secondary'}`}
                    style={{ minHeight: 46, fontSize: '0.9rem' }}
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
                    <span>Helpful</span>
                  </button>
                  <button
                    type="button"
                    className={`rr-btn ${nudge.feedback === 'not_useful' ? 'rr-btn--danger' : 'rr-btn--secondary'}`}
                    style={{ minHeight: 46, fontSize: '0.9rem' }}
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
                    <span>Not helpful</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Trip Moments List */}
      <Card
        title="Trip moments"
        subtitle="Open Technical details only if you want raw phone sensor numbers."
      >
        <Timeline events={ride.events} />
      </Card>
    </div>
  );
}
