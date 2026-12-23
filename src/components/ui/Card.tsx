import type { ReactNode } from 'react';

interface CardProps {
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({ title, subtitle, headerRight, children, className = '' }: CardProps) {
  return (
    <section className={`rr-card ${className}`.trim()}>
      {(title || subtitle || headerRight) && (
        <div className="rr-card-header">
          <div>
            {title && <h2 className="rr-card-title">{title}</h2>}
            {subtitle && <p className="rr-card-subtitle">{subtitle}</p>}
          </div>
          {headerRight}
        </div>
      )}
      {children}
    </section>
  );
}
