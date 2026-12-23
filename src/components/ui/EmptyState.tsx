import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { BigButton } from './BigButton';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="rr-empty">
      <div className="rr-empty-icon" aria-hidden="true">
        {icon}
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {actionLabel && onAction && (
        <div style={{ marginTop: 6, width: '100%', maxWidth: 260 }}>
          <BigButton variant="primary" size="md" onClick={onAction}>
            {actionLabel}
          </BigButton>
        </div>
      )}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: ErrorStateProps) {
  return (
    <div className="rr-card rr-empty" role="alert">
      <div
        className="rr-empty-icon"
        style={{ background: 'var(--risky-soft)', color: 'var(--risky)' }}
        aria-hidden="true"
      >
        <AlertCircle size={24} />
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      {onRetry && (
        <div style={{ marginTop: 6, width: '100%', maxWidth: 220 }}>
          <BigButton variant="secondary" size="md" onClick={onRetry}>
            Retry
          </BigButton>
        </div>
      )}
    </div>
  );
}
