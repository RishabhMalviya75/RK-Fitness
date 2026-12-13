const ALERT_STYLES = {
  error: {
    container: 'bg-error/15 border-error text-on-surface',
    icon: 'error',
    iconClass: 'text-error',
  },
  success: {
    container: 'bg-success/15 border-success text-on-surface',
    icon: 'check_circle',
    iconClass: 'text-success',
  },
  warning: {
    container: 'bg-warning/15 border-warning text-on-surface',
    icon: 'warning',
    iconClass: 'text-warning',
  },
  info: {
    container: 'bg-primary-container/60 border-primary text-on-primary-container',
    icon: 'info',
    iconClass: 'text-primary',
  },
};

function AlertBanner({ variant = 'info', message, onClose, className = '' }) {
  if (!message) return null;

  const style = ALERT_STYLES[variant] || ALERT_STYLES.info;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`border rounded p-gutter-md flex items-start justify-between gap-gutter-sm text-body-md ${style.container} ${className}`}
    >
      <div className="flex items-start gap-gutter-sm">
        <span
          className={`material-symbols-outlined text-title-md shrink-0 mt-0.5 ${style.iconClass}`}
          aria-hidden="true"
        >
          {style.icon}
        </span>
        <span>{message}</span>
      </div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="text-on-surface-variant hover:text-on-surface shrink-0"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            close
          </span>
        </button>
      ) : null}
    </div>
  );
}

export default AlertBanner;
