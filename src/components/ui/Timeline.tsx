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
  const [techOpenId, setTechOpenId] = useState<string | null>(null);

  if (events.length === 0) {
    return (
      <div className="small muted" style={{ padding: '8px 0' }}>
        Nice and smooth — no alerts during this trip.
      </div>
    );
  }

  return (
    <div className="rr-timeline" role="list">
      {events.map((evt) => {
        const showTech = techOpenId === evt.id;
        return (
          <div key={evt.id} role="listitem" className="rr-timeline-item" style={{ cursor: 'default' }}>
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
                <span className="small muted tabular">{formatDuration(evt.offsetSec)} in</span>
              </div>
              <span className="small muted">{getContextLabel(evt.mode)}</span>
            </div>

            <div className="small" style={{ color: 'var(--text)' }}>
              {evt.message}
            </div>

            <button
              type="button"
              className="rr-btn rr-btn--ghost"
              style={{
                minHeight: 36,
                padding: '0 10px',
                fontSize: '0.8rem',
                justifyContent: 'space-between',
                width: '100%',
              }}
              aria-expanded={showTech}
              onClick={() => setTechOpenId(showTech ? null : evt.id)}
            >
              <span>Technical details</span>
              {showTech ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showTech && (
              <div className="rr-timeline-detail tabular">
                <div>
                  <span className="muted">Measured: </span>
                  <strong>
                    {evt.triggeredThreshold.observed} {evt.triggeredThreshold.unit}
                  </strong>
                </div>
                <div>
                  <span className="muted">Alert limit: </span>
                  <strong>
                    {evt.triggeredThreshold.threshold} {evt.triggeredThreshold.unit}
                  </strong>
                </div>
                <div>
                  <span className="muted">Forward force: </span>
                  {evt.rawSignals.accelForwardMs2} m/s²
                </div>
                <div>
                  <span className="muted">Sideways lean: </span>
                  {evt.rawSignals.accelLateralMs2} m/s²
                </div>
                <div>
                  <span className="muted">Road bump: </span>
                  {evt.rawSignals.accelVerticalMs2} m/s²
                </div>
                <div>
                  <span className="muted">Speed: </span>
                  {evt.rawSignals.speedKmh} km/h
                </div>
                <div>
                  <span className="muted">Turn angle: </span>
                  {evt.rawSignals.headingDeltaDeg}°
                </div>
                <div>
                  <span className="muted">Phone spot: </span>
                  {evt.mountMode}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
