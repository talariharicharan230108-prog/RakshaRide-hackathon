import { BarChart3, Lightbulb, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { buildWeeklyCoachSummary } from '../lib/coach';
import { formatDistanceKm } from '../lib/format';
import type { RideRecord } from '../lib/types';
import { Badge, Card, EmptyState, ErrorState, SkeletonCard, StatTile } from '../components/ui';

interface CoachViewProps {
  rides: ReadonlyArray<RideRecord>;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onGoToPrivacy: () => void;
}

export function CoachView({
  rides,
  loading = false,
  error = null,
  onRetry,
  onGoToPrivacy,
}: CoachViewProps) {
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

  const summary = buildWeeklyCoachSummary(rides);

  if (!summary.hasEnoughData) {
    return (
      <div className="page-content">
        <Card>
          <EmptyState
            icon={<BarChart3 size={24} />}
            title="Too little data yet"
            description="Complete at least 2 rides totaling 1 km+ (or load SIMULATED demo rides in Privacy) to unlock hour-of-day patterns and calm riding tips."
            actionLabel="Open Privacy / Demo Data"
            onAction={onGoToPrivacy}
          />
        </Card>
      </div>
    );
  }

  const maxHourCount = Math.max(1, ...summary.hourBuckets.map((b) => b.eventCount));
  const maxTypeCount = Math.max(1, ...summary.typeBuckets.map((b) => b.count));

  const trendBadge = summary.weekOverWeek.eligible ? (
    <Badge
      tone={
        summary.weekOverWeek.direction === 'improved'
          ? 'smooth'
          : summary.weekOverWeek.direction === 'regressed'
            ? 'caution'
            : 'neutral'
      }
      icon={
        summary.weekOverWeek.direction === 'improved' ? (
          <TrendingDown size={13} />
        ) : summary.weekOverWeek.direction === 'regressed' ? (
          <TrendingUp size={13} />
        ) : (
          <Minus size={13} />
        )
      }
    >
      {summary.weekOverWeek.label}
    </Badge>
  ) : (
    <Badge tone="neutral">{summary.weekOverWeek.label}</Badge>
  );

  return (
    <div className="page-content">
      <Card
        title="Weekly Coach"
        subtitle="Patterns strictly on this device — zero speed pressure."
        headerRight={summary.includesSimulated ? <Badge tone="simulated">SIMULATED</Badge> : undefined}
      >
        <div className="stat-grid">
          <StatTile label="Rides logged" value={summary.rideCount} hint={formatDistanceKm(summary.totalKm)} />
          <StatTile
            label="Events / 100 km"
            value={summary.eventsPer100Km}
            hint={`${summary.totalEvents} total events`}
            accent="accent"
          />
        </div>
        <div style={{ marginTop: 12 }}>{trendBadge}</div>
      </Card>

      {/* Rule-Based Coaching Tips */}
      <Card title="Calm Riding Tips" subtitle="Deterministic rules based on your recent rides.">
        <div className="stack-sm">
          {summary.tips.map((tip) => (
            <div
              key={tip.id}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-elevated)',
                padding: 12,
                display: 'flex',
                gap: 10,
                alignItems: 'flex-start',
              }}
            >
              <Lightbulb size={18} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 650, fontSize: '0.96rem' }}>{tip.title}</div>
                <div className="small muted" style={{ marginTop: 2 }}>
                  {tip.body}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* SVG Hour of Day Chart (Zero external chart CDN) */}
      <Card title="Events by Hour of Day" subtitle="Spot busier windows to leave extra margin.">
        <svg
          viewBox="0 0 360 130"
          width="100%"
          role="img"
          aria-label="Bar chart of caution events by hour of day"
          style={{ display: 'block' }}
        >
          <line x1="0" y1="104" x2="360" y2="104" stroke="var(--border-strong)" strokeWidth="1" />
          {summary.hourBuckets.map((bucket) => {
            const x = bucket.hour * 15 + 2;
            const h = Math.max(2, (bucket.eventCount / maxHourCount) * 86);
            const y = 104 - h;
            const fill = bucket.eventCount > 0 ? 'var(--accent)' : 'var(--border)';
            return (
              <g key={bucket.hour}>
                <rect x={x} y={y} width="11" height={h} rx="3" fill={fill} opacity={bucket.eventCount > 0 ? 0.92 : 0.45}>
                  <title>{`${bucket.label}: ${bucket.eventCount} events`}</title>
                </rect>
                {bucket.hour % 6 === 0 && (
                  <text
                    x={x + 5.5}
                    y="122"
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--text-muted)"
                  >
                    {bucket.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </Card>

      {/* SVG Event Type Breakdown */}
      <Card title="Events by Type" subtitle="Count and normalized rate per 100 km.">
        <div className="stack-sm">
          {summary.typeBuckets.map((bucket) => {
            const pct = Math.max(0, Math.round((bucket.count / maxTypeCount) * 100));
            return (
              <div key={bucket.type} className="stack-sm" style={{ gap: 4 }}>
                <div className="row-between small">
                  <span>{bucket.label}</span>
                  <span className="tabular muted">
                    {bucket.count} ({bucket.per100Km}/100 km)
                  </span>
                </div>
                <div
                  style={{
                    height: 8,
                    borderRadius: 'var(--radius-pill)',
                    background: 'var(--bg-elevated)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${bucket.count > 0 ? Math.max(8, pct) : 0}%`,
                      height: '100%',
                      borderRadius: 'var(--radius-pill)',
                      background: bucket.count > 0 ? 'var(--caution)' : 'transparent',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
