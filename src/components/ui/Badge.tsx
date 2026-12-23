import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'smooth' | 'caution' | 'risky' | 'simulated';

interface BadgeProps {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
}

export function Badge({ tone = 'neutral', icon, children }: BadgeProps) {
  return (
    <span className={`rr-badge rr-badge--${tone}`}>
      {icon}
      <span>{children}</span>
    </span>
  );
}
