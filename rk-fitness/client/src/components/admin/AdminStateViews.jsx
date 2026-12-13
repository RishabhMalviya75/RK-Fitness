import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';

export function LoadingState({ label = 'Loading data...' }) {
  return (
    <div
      className="bg-surface-container border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-md"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <p className="text-body-md text-on-surface-variant">{label}</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <div className="h-16 bg-surface-container-high rounded animate-pulse" />
        <div className="h-16 bg-surface-container-high rounded animate-pulse" />
        <div className="h-16 bg-surface-container-high rounded animate-pulse" />
      </div>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div
      className="bg-surface-container border border-error rounded-lg p-gutter-xl flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
      role="alert"
    >
      <div className="flex flex-col gap-gutter-xs">
        <p className="text-label-sm uppercase tracking-widest text-error">Error</p>
        <p className="text-body-md text-on-surface">{message}</p>
      </div>
      {typeof onRetry === 'function' ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title = 'No records found', description = 'Try adjusting your search or filter criteria.' }) {
  return (
    <div
      className="bg-surface-container border border-outline rounded-lg p-gutter-xl text-center flex flex-col items-center gap-gutter-xs"
      role="status"
    >
      <p className="font-headline text-headline-md uppercase text-on-surface">{title}</p>
      <p className="text-body-md text-on-surface-variant">{description}</p>
    </div>
  );
}

export function SearchInput({ id, label, value, onChange, placeholder }) {
  return (
    <div className="relative flex items-center min-w-0 flex-1 sm:max-w-xs">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <span
        className="material-symbols-outlined absolute left-3 text-on-surface-variant pointer-events-none text-title-md"
        aria-hidden="true"
      >
        search
      </span>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full bg-surface-container border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary rounded pl-10 pr-gutter-md py-2 text-body-md text-on-surface placeholder:text-on-surface-variant"
      />
    </div>
  );
}

export function FilterControls({ id, label, value, onChange, options }) {
  return (
    <div className="flex items-center gap-gutter-xs">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-surface-container border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary rounded px-gutter-md py-2 text-body-md text-on-surface"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Pagination({ page, totalPages, total, onPageChange, itemLabel = 'records' }) {
  if (!totalPages || totalPages <= 1) {
    return (
      <p className="text-label-sm text-on-surface-variant">
        Showing {total} {itemLabel}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm">
      <p className="text-label-sm text-on-surface-variant font-mono tabular-nums">
        Page {page} of {totalPages} · {total} {itemLabel}
      </p>
      <div className="flex items-center gap-gutter-sm">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export function ConfirmationDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirming = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal isOpen={isOpen} onClose={confirming ? () => {} : onCancel} title={title}>
      <p className="text-body-md text-on-surface-variant">{message}</p>
      <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm">
        <Button variant="secondary" size="sm" disabled={confirming} onClick={onCancel} autoFocus>
          {cancelLabel}
        </Button>
        <Button variant="primary" size="sm" disabled={confirming} onClick={onConfirm}>
          {confirming ? 'Updating...' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
