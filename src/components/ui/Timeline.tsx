import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';
import { EVENT_LABELS } from '../../lib/config';
import { getContextLabel } from '../../lib/scoring';
import { formatDuration } from '../../lib/format';
import type { RideEvent } from '../../lib/types';
import { Badge } from './Badge';

interface TimelineProps {
  events: ReadonlyArray<RideEvent>;
}

export function Timeline({ events }: TimelineProps) {
  const [openId, setOpenId] = useState<string | null>(events[0]?.id ?? null);

  if (events.length === 0) {
    return (
      <div className="small muted" style={{ padding: '8px 0' }}>
        No caution events triggered during this ride.
      </div>
    );
  }

  return (
    <div className="rr-timeline" role="list">
      {events.map((evt) => {
        const expanded = openId === evt.id;
        return (
          <button
            key={evt.id}
            type="button"
            role="listitem"
            className="rr-timeline-item"
            aria-expanded={expanded}
            onClick={() => setOpenId(expanded ? null : evt.id)}
          >
            <div className="rr-timeline-top">
              <div className="row" style={{ minWidth: 0 }}>
                <Badge
                  tone={evt.severity === 'risky' ? 'risky' : 'caution'}
                  icon={
                    evt.severity === 'risky' ? (
                      <ShieldAlert size={13} aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={13} aria-hidden="true" />
                    )
                  }
                >
                  {EVENT_LABELS[evt.type]}
                </Badge>
                <span className="small muted tabular">+{formatDuration(evt.offsetSec)}</span>
              </div>
              {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </div>

            <div className="small" style={{ color: 'var(--text)' }}>
              {evt.message}
            </div>

            {expanded && (
              <div className="rr-timeline-detail tabular">
                <div>
                  <span className="muted">Triggered: </span>
                  <strong>
                    {evt.triggeredThreshold.observed} {evt.triggeredThreshold.unit}
                  </strong>
                </div>
                <div>
                  <span className="muted">Threshold: </span>
                  <strong>
                    {evt.triggeredThreshold.threshold} {evt.triggeredThreshold.unit}
                  </strong>
                </div>
                <div>
                  <span className="muted">Forward accel: </span>
                  {evt.rawSignals.accelForwardMs2} m/s²
                </div>
                <div>
                  <span className="muted">Lateral accel: </span>
                  {evt.rawSignals.accelLateralMs2} m/s²
                </div>
                <div>
                  <span className="muted">Vertical jolt: </span>
                  {evt.rawSignals.accelVerticalMs2} m/s²
                </div>
                <div>
                  <span className="muted">Speed: </span>
                  {evt.rawSignals.speedKmh} km/h
                </div>
                <div>
                  <span className="muted">Heading Δ: </span>
                  {evt.rawSignals.headingDeltaDeg}°
                </div>
                <div>
                  <span className="muted">Mode: </span>
                  {getContextLabel(evt.mode)} ({evt.mountMode})
                </div>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
