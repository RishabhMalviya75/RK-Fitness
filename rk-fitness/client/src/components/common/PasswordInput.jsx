import { useState } from 'react';

function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  required = false,
  error,
  name,
  autoComplete,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <label htmlFor={id} className="flex flex-col gap-gutter-xs">
      <span className="text-label-lg text-on-surface">{label}</span>
      <div className="relative flex items-center">
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          className="w-full bg-surface-container-low border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary rounded pl-gutter-md pr-12 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          className="absolute right-3 text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            {visible ? 'visibility_off' : 'visibility'}
          </span>
        </button>
      </div>
      {error ? (
        <span
          role="alert"
          className="text-label-sm bg-error text-on-error px-2 py-1 rounded-sm w-fit"
        >
          {error}
        </span>
      ) : null}
    </label>
  );
}

export default PasswordInput;
