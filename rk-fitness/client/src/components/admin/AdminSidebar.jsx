import { Link } from 'react-router-dom';

export const ADMIN_NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: 'analytics' },
  { id: 'members', label: 'Members', icon: 'group' },
  { id: 'memberships', label: 'Memberships', icon: 'folder_shared' },
  { id: 'payments', label: 'Payments', icon: 'payments' },
  { id: 'plans', label: 'Plans', icon: 'card_membership' },
  { id: 'profile', label: 'Admin Profile', icon: 'manage_accounts' },
];

function AdminSidebar({ activeSection, onSelectSection, isOpen, onClose, onLogout, userName }) {
  return (
    <>
      {isOpen ? (
        <div
          className="fixed inset-0 z-40 bg-surface/80 lg:hidden"
          aria-hidden="true"
          onClick={onClose}
        />
      ) : null}

      <aside
        id="admin-sidebar"
        aria-label="Admin Sidebar"
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-surface-container border-r border-outline flex flex-col justify-between transform transition-transform duration-surface-enter lg:translate-x-0 lg:static lg:min-h-screen ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col gap-gutter-xl p-gutter-lg">
          <div className="flex items-center justify-between gap-gutter-sm">
            <Link
              to="/"
              className="flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface rounded"
            >
              <span className="w-9 h-9 rounded bg-primary text-on-primary flex items-center justify-center font-headline text-headline-md">
                RK
              </span>
              <span className="flex flex-col">
                <span className="font-headline text-headline-md text-on-surface tracking-wider leading-none">
                  RK FITNESS
                </span>
                <span className="text-label-sm text-primary uppercase leading-none">
                  Admin Console
                </span>
              </span>
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="lg:hidden w-9 h-9 rounded bg-surface-container-high border border-outline text-on-surface hover:border-primary flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                close
              </span>
            </button>
          </div>

          <nav aria-label="Admin Navigation" className="flex flex-col gap-gutter-xs">
            {ADMIN_NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSection(item.id);
                    onClose();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-gutter-sm px-gutter-md py-3 rounded text-label-lg text-left transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                    isActive
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-gutter-lg border-t border-outline flex flex-col gap-gutter-sm">
          {userName ? (
            <div className="px-gutter-sm">
              <p className="text-label-sm uppercase tracking-wider text-on-surface-variant">
                Signed in as
              </p>
              <p className="text-body-md text-on-surface truncate">{userName}</p>
            </div>
          ) : null}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-gutter-sm px-gutter-md py-3 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              logout
            </span>
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}

export default AdminSidebar;
