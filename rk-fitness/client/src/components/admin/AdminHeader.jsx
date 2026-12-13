import Button from '../common/Button.jsx';

function AdminHeader({ title, subtitle, isSidebarOpen = false, onOpenSidebar, onAddPlan }) {
  return (
    <header className="min-h-[5rem] bg-surface-container-low border-b border-outline px-gutter-md md:px-gutter-xl py-gutter-sm flex items-center justify-between gap-gutter-md">
      <div className="flex items-center gap-gutter-md min-w-0">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open navigation menu"
          aria-expanded={isSidebarOpen}
          aria-controls="admin-sidebar"
          className="lg:hidden shrink-0 inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container border border-outline text-on-surface hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            menu
          </span>
        </button>
        <div className="min-w-0">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface uppercase leading-none truncate">
            {title}
          </h1>
          {subtitle ? (
            <p className="text-label-sm text-on-surface-variant truncate pt-1">{subtitle}</p>
          ) : null}
        </div>
      </div>

      {typeof onAddPlan === 'function' ? (
        <Button variant="primary" size="sm" onClick={onAddPlan} className="shrink-0 whitespace-nowrap">
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            add
          </span>
          <span>Add Plan</span>
        </Button>
      ) : null}
    </header>
  );
}

export default AdminHeader;
