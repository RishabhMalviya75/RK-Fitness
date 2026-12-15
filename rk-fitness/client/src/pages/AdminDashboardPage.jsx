import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import OverviewSection from '../components/admin/OverviewSection.jsx';
import MembersSection from '../components/admin/MembersSection.jsx';
import MembershipsSection from '../components/admin/MembershipsSection.jsx';
import PaymentsSection from '../components/admin/PaymentsSection.jsx';
import PlansSection from '../components/admin/PlansSection.jsx';
import AdminProfileSection from '../components/admin/AdminProfileSection.jsx';

const SECTION_META = {
  overview: {
    title: 'Club Operations Overview',
    subtitle: 'Live membership, revenue, and transaction summary',
  },
  members: {
    title: 'Members Management',
    subtitle: 'Search and filter registered gym members',
  },
  memberships: {
    title: 'Membership Records',
    subtitle: 'Active terms, scheduled future renewals, pending and expired records',
  },
  payments: {
    title: 'Payments Management',
    subtitle: 'Payment history by provider (Razorpay Test Mode vs simulated Demo), references, and UTC date filtering',
  },
  plans: {
    title: 'Membership Plan Management',
    subtitle: 'Create, update, activate, and deactivate membership plans',
  },
  profile: {
    title: 'Admin Profile',
    subtitle: 'Current authenticated administrator account',
  },
};

function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState('overview');
  const [createPlanTrigger, setCreatePlanTrigger] = useState(0);

  const meta = SECTION_META[activeSection] || SECTION_META.overview;

  const handleLogout = () => {
    logout();
    navigate('/admin/login', { replace: true });
  };

  const handleAddPlanFromHeader = () => {
    setActiveSection('plans');
    setCreatePlanTrigger((count) => count + 1);
  };

  return (
    <AdminLayout
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      title={meta.title}
      subtitle={meta.subtitle}
      onAddPlan={handleAddPlanFromHeader}
      onLogout={handleLogout}
      userName={user?.name}
    >
      {activeSection === 'overview' ? <OverviewSection /> : null}
      {activeSection === 'members' ? <MembersSection /> : null}
      {activeSection === 'memberships' ? <MembershipsSection /> : null}
      {activeSection === 'payments' ? <PaymentsSection /> : null}
      {activeSection === 'plans' ? <PlansSection createTrigger={createPlanTrigger} /> : null}
      {activeSection === 'profile' ? <AdminProfileSection /> : null}
    </AdminLayout>
  );
}

export default AdminDashboardPage;
