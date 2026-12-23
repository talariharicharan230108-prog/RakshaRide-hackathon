import { BigButton } from './BigButton';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;
  return (
    <div className="rr-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rr-modal-title">
      <div className="rr-modal">
        <h2 id="rr-modal-title" className="rr-card-title" style={{ fontSize: '1.15rem' }}>
          {title}
        </h2>
        <p className="muted" style={{ margin: 0, fontSize: '0.94rem' }}>
          {description}
        </p>
        <div className="rr-modal-actions">
          <BigButton variant="secondary" size="md" onClick={onCancel}>
            {cancelLabel}
          </BigButton>
          <BigButton variant={danger ? 'danger' : 'primary'} size="md" onClick={onConfirm}>
            {confirmLabel}
          </BigButton>
        </div>
      </div>
    </div>
  );
}
