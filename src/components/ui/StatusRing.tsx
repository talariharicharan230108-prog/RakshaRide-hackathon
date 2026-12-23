import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge } from './Badge';

interface StatusRingProps {
  speedKmh: number;
  status: 'smooth' | 'caution';
  statusText: string;
}

const RADIUS = 114;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function StatusRing({ speedKmh, status, statusText }: StatusRingProps) {
  const clamped = Math.max(0, Math.min(80, speedKmh));
  const fraction = clamped / 80;
  const dashOffset = CIRCUMFERENCE * (1 - fraction);
  const strokeColor = status === 'caution' ? 'var(--caution)' : 'var(--smooth)';

  return (
    <div className="status-ring-wrap" aria-live="polite">
      <svg className="status-ring-svg" viewBox="0 0 260 260" aria-hidden="true">
        <circle
          cx="130"
          cy="130"
          r={RADIUS}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="12"
          opacity="0.45"
        />
        <circle
          className="status-ring-progress"
          cx="130"
          cy="130"
          r={RADIUS}
          fill="none"
          stroke={strokeColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          style={{ filter: `drop-shadow(0 0 10px ${strokeColor})` }}
        />
      </svg>

      <div className="status-ring-center">
        <div className="hud-speed tabular">{Math.round(speedKmh)}</div>
        <div className="hud-unit">km/h</div>
        <div className="hud-status-pill">
          <Badge
            tone={status === 'caution' ? 'caution' : 'smooth'}
            icon={
              status === 'caution' ? (
                <AlertTriangle size={14} aria-hidden="true" />
              ) : (
                <CheckCircle2 size={14} aria-hidden="true" />
              )
            }
          >
            {statusText}
          </Badge>
        </div>
      </div>
    </div>
  );
}
