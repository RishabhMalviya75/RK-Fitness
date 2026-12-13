function DashboardSection({ id, title, description, action, children, className = '' }) {
  const headingId = `${id}-heading`;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`flex flex-col gap-gutter-md scroll-mt-24 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs">
          <h2
            id={headingId}
            className="text-label-sm uppercase tracking-widest text-on-surface-variant"
          >
            {title}
          </h2>
          {description ? (
            <p className="text-body-md text-on-surface-variant">{description}</p>
          ) : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export default DashboardSection;
