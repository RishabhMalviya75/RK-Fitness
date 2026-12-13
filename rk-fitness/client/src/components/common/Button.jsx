import { Link } from 'react-router-dom';

const VARIANT_CLASSES = {
  primary:
    'bg-primary hover:bg-primary-hover text-on-primary border border-transparent',
  secondary:
    'bg-surface-container hover:bg-surface-container-high text-on-surface border border-outline-variant hover:border-primary',
  card:
    'bg-surface-container-high hover:bg-primary text-on-surface hover:text-on-primary border border-outline-variant hover:border-primary',
};

function Button({
  children,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  to,
  href,
  type = 'button',
  className = '',
  disabled = false,
  ...rest
}) {
  const sizeClass = size === 'sm' ? 'px-gutter-md py-2.5' : 'px-gutter-lg py-3';
  const widthClass = fullWidth ? 'w-full' : '';
  const disabledClass = disabled ? 'opacity-50 cursor-not-allowed pointer-events-none' : '';

  const classes = [
    'inline-flex items-center justify-center gap-gutter-sm font-body text-label-lg uppercase tracking-wider rounded transition-colors duration-state-change',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
    VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
    sizeClass,
    widthClass,
    disabledClass,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {children}
      </Link>
    );
  }

  if (href) {
    return (
      <a href={href} className={classes} {...rest}>
        {children}
      </a>
    );
  }

  return (
    <button type={type} disabled={disabled} className={classes} {...rest}>
      {children}
    </button>
  );
}

export default Button;
