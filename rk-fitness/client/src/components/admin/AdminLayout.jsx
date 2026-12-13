import { useEffect, useState } from 'react';
import AdminSidebar from './AdminSidebar.jsx';
import AdminHeader from './AdminHeader.jsx';

function AdminLayout({
  activeSection,
  onSelectSection,
  title,
  subtitle,
  onAddPlan,
  onLogout,
  userName,
  children,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen]);

  return (
    <div className="min-h-screen bg-surface text-on-surface flex">
      <AdminSidebar
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onLogout={onLogout}
        userName={userName}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <AdminHeader
          title={title}
          subtitle={subtitle}
          isSidebarOpen={sidebarOpen}
          onOpenSidebar={() => setSidebarOpen(true)}
          onAddPlan={onAddPlan}
        />

        <main className="flex-1 p-gutter-md md:p-gutter-xl flex flex-col gap-gutter-xl max-w-7xl w-full">
          {children}
        </main>
      </div>
    </div>
  );
}

export default AdminLayout;
