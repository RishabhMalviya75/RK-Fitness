function FormInput({
  id,
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  required = false,
  error,
  as = 'input',
  rows = 4,
  name,
  autoComplete,
  className = '',
}) {
  const inputClasses =
    'w-full bg-surface-container-low border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary rounded px-gutter-md py-3 text-body-md text-on-surface placeholder:text-on-surface-variant';

  return (
    <label htmlFor={id} className={`flex flex-col gap-gutter-xs ${className}`}>
      <span className="text-label-lg text-on-surface">{label}</span>
      {as === 'textarea' ? (
        <textarea
          id={id}
          name={name}
          rows={rows}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          aria-invalid={Boolean(error)}
          className={inputClasses}
        />
      ) : (
        <input
          id={id}
          name={name}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          className={inputClasses}
        />
      )}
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

export default FormInput;
