interface ToggleProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function Toggle({ id, label, description, checked, onChange, disabled }: ToggleProps) {
  return (
    <div className="rr-toggle-row">
      <label htmlFor={id} style={{ cursor: disabled ? 'not-allowed' : 'pointer', flex: 1 }}>
        <div className="rr-toggle-label">{label}</div>
        {description && <div className="rr-toggle-desc">{description}</div>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className="rr-switch"
        onClick={() => onChange(!checked)}
      >
        <span className="rr-switch-thumb" />
      </button>
    </div>
  );
}
