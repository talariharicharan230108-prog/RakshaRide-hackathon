interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  hud?: boolean;
}

export function Toast({ message, actionLabel, onAction, hud = false }: ToastProps) {
  return (
    <div className={`rr-toast-wrap ${hud ? 'rr-toast-wrap--hud' : ''}`} role="status" aria-live="polite">
      <div className="rr-toast">
        <span>{message}</span>
        {actionLabel && onAction && (
          <button type="button" className="rr-toast-action" onClick={onAction}>
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
