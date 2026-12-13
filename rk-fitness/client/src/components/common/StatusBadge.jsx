const BADGE_VARIANTS = {
  primary: 'bg-primary text-on-primary',
  success: 'bg-success text-on-success',
  warning: 'bg-warning text-on-warning',
  error: 'bg-error text-on-error',
  neutral: 'bg-surface-container-high text-on-surface-variant border border-outline',
};

function StatusBadge({ children, variant = 'primary', className = '' }) {
  return (
    <span
      className={`inline-flex items-center font-body text-label-sm uppercase tracking-wider px-3 py-1 rounded-full ${
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.primary
      } ${className}`}
    >
      {children}
    </span>
  );
}

export default StatusBadge;
