import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'smooth' | 'caution' | 'risky' | 'simulated';

interface BadgeProps {
  tone?: BadgeTone;
  icon?: ReactNode;
  title?: string;
  children: ReactNode;
}

export function Badge({ tone = 'neutral', icon, title, children }: BadgeProps) {
  return (
    <span className={`rr-badge rr-badge--${tone}`} title={title}>
      {icon}
      <span>{children}</span>
    </span>
  );
}
