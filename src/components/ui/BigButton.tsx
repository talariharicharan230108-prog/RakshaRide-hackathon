import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface BigButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'md' | 'lg';
  block?: boolean;
  icon?: ReactNode;
}

export function BigButton({
  variant = 'primary',
  size = 'lg',
  block = true,
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}: BigButtonProps) {
  const classes = [
    'rr-btn',
    `rr-btn--${variant}`,
    size === 'lg' ? 'rr-btn--lg' : '',
    block ? 'rr-btn--block' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} className={classes} {...rest}>
      {icon}
      <span>{children}</span>
    </button>
  );
}
