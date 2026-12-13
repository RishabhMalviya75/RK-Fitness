import { useState } from 'react';

function SafeImage({ src, alt, className = '', fallbackLabel = 'RK FITNESS' }) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        aria-label={alt || fallbackLabel}
        className={`bg-gradient-to-br from-surface-container-high via-surface-container to-primary-container/40 flex items-center justify-center ${className}`}
      >
        <span className="font-headline text-headline-md text-on-surface-variant/60 uppercase tracking-widest">
          {fallbackLabel}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}

export default SafeImage;
