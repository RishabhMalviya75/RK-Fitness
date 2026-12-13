function Loader({ label = 'Loading...', fullScreen = false }) {
  const wrapperClass = fullScreen
    ? 'min-h-[50vh] flex flex-col items-center justify-center gap-gutter-md p-gutter-xl'
    : 'flex items-center justify-center gap-gutter-sm p-gutter-lg';

  return (
    <div className={wrapperClass} role="status" aria-live="polite">
      <span
        className="w-6 h-6 rounded-full border-2 border-outline-variant border-t-primary animate-spin"
        aria-hidden="true"
      />
      <span className="text-body-md text-on-surface-variant">{label}</span>
    </div>
  );
}

export default Loader;
