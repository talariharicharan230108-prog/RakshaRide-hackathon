import { BarChart3, Lightbulb, Minus, Sun, Sunset, Moon, CloudSun, TrendingDown, TrendingUp } from 'lucide-react';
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

const DAY_SLOTS = [
  { id: 'morning', label: 'Morning', range: '5 AM–12 PM', hours: [5, 6, 7, 8, 9, 10, 11], icon: Sun },
  { id: 'afternoon', label: 'Afternoon', range: '12–5 PM', hours: [12, 13, 14, 15, 16], icon: CloudSun },
  { id: 'evening', label: 'Evening', range: '5–8 PM', hours: [17, 18, 19], icon: Sunset },
  { id: 'night', label: 'Night', range: '8 PM–5 AM', hours: [20, 21, 22, 23, 0, 1, 2, 3, 4], icon: Moon },
] as const;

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
            title="Need a couple more trips"
            description="Take 2 rides (at least 1 km total) — or load demo trips in Safety — to see helpful riding tips."
            actionLabel="Open Safety & Demo Trips"
            onAction={onGoToPrivacy}
          />
        </Card>
      </div>
    );
  }

  const slotTotals = DAY_SLOTS.map((slot) => ({
    ...slot,
    count: slot.hours.reduce<number>((sum, h) => sum + (summary.hourBuckets[h]?.eventCount ?? 0), 0),
  }));
  const maxSlotCount = Math.max(1, ...slotTotals.map((s) => s.count));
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
        title="Your Riding Tips"
        subtitle="Simple ideas from your own trips. No rush, no pressure."
        headerRight={
          summary.includesSimulated ? (
            <Badge tone="simulated" title="Simulated demo data">
              DEMO DATA
            </Badge>
          ) : undefined
        }
      >
        <div className="stat-grid">
          <StatTile label="Trips" value={summary.rideCount} hint={formatDistanceKm(summary.totalKm)} />
          <StatTile
            label="Alerts per 100 km"
            value={summary.eventsPer100Km}
            hint={`${summary.totalEvents} total alerts`}
            accent="accent"
          />
        </div>
        <div style={{ marginTop: 12 }}>{trendBadge}</div>
      </Card>

      {/* Short, warm rule-based tips */}
      <Card title="Small habits that help" subtitle="Based only on your rides on this phone.">
        <div className="stack-sm">
          {summary.tips.map((tip) => (
            <div
              key={tip.id}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 14,
                background: 'var(--bg-elevated)',
                padding: 14,
                display: 'flex',
                gap: 12,
                alignItems: 'flex-start',
              }}
            >
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: 'var(--accent-soft)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Lightbulb size={18} color="var(--accent)" aria-hidden="true" />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>{tip.title}</div>
                <div className="small muted" style={{ marginTop: 3 }}>
                  {tip.body}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Easy-to-read Time of Day Bars */}
      <Card title="When alerts happen most" subtitle="Take a little extra care during busy hours.">
        <div className="stack-sm">
          {slotTotals.map((slot) => {
            const Icon = slot.icon;
            const pct = Math.max(0, Math.round((slot.count / maxSlotCount) * 100));
            return (
              <div key={slot.id} className="stack-sm" style={{ gap: 6 }}>
                <div className="row-between small">
                  <span className="row" style={{ gap: 7, fontWeight: 600 }}>
                    <Icon size={15} color="var(--accent)" aria-hidden="true" />
                    <span>{slot.label}</span>
                    <span className="muted" style={{ fontWeight: 400 }}>
                      {slot.range}
                    </span>
                  </span>
                  <span className="tabular muted">
                    {slot.count} alert{slot.count === 1 ? '' : 's'}
                  </span>
                </div>
                <div
                  style={{
                    height: 10,
                    borderRadius: 'var(--radius-pill)',
                    background: 'var(--bg-elevated)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${slot.count > 0 ? Math.max(8, pct) : 0}%`,
                      height: '100%',
                      borderRadius: 'var(--radius-pill)',
                      background: slot.count > 0 ? 'var(--accent)' : 'transparent',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Alert Type Breakdown */}
      <Card title="Most common alerts" subtitle="Count and smoothness rate per 100 km.">
        <div className="stack-sm">
          {summary.typeBuckets.map((bucket) => {
            const pct = Math.max(0, Math.round((bucket.count / maxTypeCount) * 100));
            return (
              <div key={bucket.type} className="stack-sm" style={{ gap: 5 }}>
                <div className="row-between small">
                  <span style={{ fontWeight: 550 }}>{bucket.label}</span>
                  <span className="tabular muted">
                    {bucket.count} ({bucket.per100Km}/100 km)
                  </span>
                </div>
                <div
                  style={{
                    height: 9,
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
