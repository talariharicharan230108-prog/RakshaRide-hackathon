import type { ReactNode } from 'react';

interface StatTileProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  accent?: 'default' | 'smooth' | 'caution' | 'risky' | 'accent';
}

const COLOR_MAP: Record<NonNullable<StatTileProps['accent']>, string> = {
  default: 'var(--text)',
  smooth: 'var(--smooth)',
  caution: 'var(--caution)',
  risky: 'var(--risky)',
  accent: 'var(--accent)',
};

export function StatTile({ label, value, hint, icon, accent = 'default' }: StatTileProps) {
  return (
    <div className="stat-tile">
      <div className="stat-tile-label">
        {icon}
        <span>{label}</span>
      </div>
      <div className="stat-tile-value tabular" style={{ color: COLOR_MAP[accent] }}>
        {value}
      </div>
      {hint && <div className="stat-tile-hint">{hint}</div>}
    </div>
  );
}
