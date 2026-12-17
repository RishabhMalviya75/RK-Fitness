// Stage 7.3.2 + 7.3.3 Admin Dashboard tests. Services are mocked; no network or DB is used.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const getAdminDashboard = vi.fn();
const getAdminUsers = vi.fn();
const getAdminMemberships = vi.fn();
const getAdminPayments = vi.fn();
const getAdminPlans = vi.fn();
const createAdminPlan = vi.fn();
const updateAdminPlan = vi.fn();
const updateAdminPlanStatus = vi.fn();
const logout = vi.fn();

let currentUser;
let authInitializing = false;

vi.mock('../services/adminService.js', () => ({
  getAdminDashboard: (...args) => getAdminDashboard(...args),
  getAdminUsers: (...args) => getAdminUsers(...args),
  getAdminMemberships: (...args) => getAdminMemberships(...args),
  getAdminPayments: (...args) => getAdminPayments(...args),
  getAdminPlans: (...args) => getAdminPlans(...args),
  createAdminPlan: (...args) => createAdminPlan(...args),
  updateAdminPlan: (...args) => updateAdminPlan(...args),
  updateAdminPlanStatus: (...args) => updateAdminPlanStatus(...args),
}));

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: currentUser,
    initializing: authInitializing,
    logout,
  }),
}));

const { default: AdminDashboardPage } = await import('./AdminDashboardPage.jsx');
const { default: AdminRoute } = await import('../components/common/AdminRoute.jsx');

const ADMIN_USER = {
  id: 'admin-1',
  name: 'RK Admin',
  email: 'admin@rkfitness.test',
  role: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const MEMBER_USER = {
  id: 'user-1',
  name: 'Rohan Kulkarni',
  email: 'rohan@example.test',
  role: 'user',
};

const DASHBOARD_FIXTURE = {
  success: true,
  metrics: {
    totalMembers: 42,
    activeMembers: 28,
    pendingMemberships: 3,
    expiredMemberships: 11,
    capturedPayments: 35,
    grossCapturedRevenue: 1482500,
    currency: 'INR',
  },
  revenueTrend: [
    { month: '2026-07', label: 'Jul 2026', amount: 100000, currency: 'INR' },
    { month: '2026-08', label: 'Aug 2026', amount: 0, currency: 'INR' },
    { month: '2026-09', label: 'Sep 2026', amount: 250000, currency: 'INR' },
    { month: '2026-10', label: 'Oct 2026', amount: 300000, currency: 'INR' },
    { month: '2026-11', label: 'Nov 2026', amount: 350000, currency: 'INR' },
    { month: '2026-12', label: 'Dec 2026', amount: 482500, currency: 'INR' },
  ],
  planDistribution: [
    { planId: 'plan-1', name: 'Yearly', durationInMonths: 12, activeMembers: 20 },
    { planId: 'plan-2', name: 'Monthly', durationInMonths: 1, activeMembers: 8 },
  ],
  recentRegistrations: [
    {
      id: 'u-1',
      name: 'Devika Sharma',
      createdAt: '2026-12-10T00:00:00.000Z',
      membership: { status: 'Active', planName: 'Yearly' },
    },
  ],
  recentTransactions: [
    {
      id: 'tx-1',
      memberName: 'Devika Sharma',
      planName: 'Yearly',
      amount: 899900,
      currency: 'INR',
      status: 'Captured',
      reference: 'pay_tx1',
      createdAt: '2026-12-10T00:00:00.000Z',
    },
  ],
};

function MemberDashboardScreen() {
  const location = useLocation();
  return (
    <>
      <div>Member Dashboard Screen</div>
      {location.state?.notice ? <p>{location.state.notice}</p> : null}
    </>
  );
}

function renderAdmin(initialEntry = '/admin') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminDashboardPage />
            </AdminRoute>
          }
        />
        <Route path="/admin/login" element={<div>Admin Login Screen</div>} />
        <Route path="/dashboard" element={<MemberDashboardScreen />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  currentUser = ADMIN_USER;
  authInitializing = false;
  getAdminDashboard.mockResolvedValue(DASHBOARD_FIXTURE);
  getAdminUsers.mockResolvedValue({
    success: true,
    users: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  });
  getAdminMemberships.mockResolvedValue({
    success: true,
    memberships: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  });
  getAdminPayments.mockResolvedValue({
    success: true,
    payments: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  });
  getAdminPlans.mockResolvedValue([]);
});

describe('Authentication and RBAC', () => {
  test('unauthenticated user is redirected from /admin to /admin/login', () => {
    currentUser = null;
    renderAdmin('/admin');
    expect(screen.getByText('Admin Login Screen')).toBeTruthy();
  });

  test('non-admin user is redirected from /admin to /dashboard with an access notice', () => {
    currentUser = MEMBER_USER;
    renderAdmin('/admin');
    expect(screen.getByText('Member Dashboard Screen')).toBeTruthy();
    expect(screen.getByText('Admin access is required for that page.')).toBeTruthy();
  });

  test('admin logout clears session and navigates to /admin/login', async () => {
    const user = userEvent.setup();
    renderAdmin('/admin');
    await screen.findByText('42');

    await user.click(screen.getByRole('button', { name: /logout/i }));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Admin Login Screen')).toBeTruthy();
  });

  test('surfaces 403 error if backend rejects admin API request', async () => {
    const err = new Error('Forbidden: insufficient permissions');
    err.status = 403;
    getAdminDashboard.mockRejectedValueOnce(err);
    renderAdmin('/admin');
    expect(await screen.findByText('Forbidden: insufficient permissions')).toBeTruthy();
  });

  test('surfaces backend 401 rejection without crashing the admin shell', async () => {
    const err = new Error('Not authorized, token failed');
    err.status = 401;
    getAdminDashboard.mockRejectedValueOnce(err);
    renderAdmin('/admin');
    expect(await screen.findByText('Not authorized, token failed')).toBeTruthy();
    expect(screen.getByRole('button', { name: /logout/i })).toBeTruthy();
  });
});

describe('Dashboard Overview', () => {
  test('shows loading state then renders metrics, formatted revenue, charts and recent activity', async () => {
    let resolveDash;
    getAdminDashboard.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDash = resolve;
      })
    );

    renderAdmin('/admin');
    expect(screen.getByText('Loading dashboard metrics...')).toBeTruthy();

    resolveDash(DASHBOARD_FIXTURE);
    expect(await screen.findByText('42')).toBeTruthy();
    expect(screen.getByText('28')).toBeTruthy();
    expect(screen.getByText('₹14,825')).toBeTruthy();
    expect(screen.getByText('Jul 2026 – Dec 2026 (UTC)')).toBeTruthy();
    expect(screen.getAllByText('Devika Sharma').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('₹8,999')).toBeTruthy();
  });

  test('separates simulated Demo metrics from Razorpay and labels recent transactions', async () => {
    getAdminDashboard.mockResolvedValueOnce({
      ...DASHBOARD_FIXTURE,
      metrics: {
        ...DASHBOARD_FIXTURE.metrics,
        capturedPayments: 35,
        grossCapturedRevenue: 1482500,
        simulatedCapturedPayments: 5,
        simulatedGrossCapturedRevenue: 250000,
      },
      recentTransactions: [
        {
          id: 'tx-demo',
          memberName: 'Demo Member',
          planName: 'Monthly',
          amount: 50000,
          currency: 'INR',
          status: 'Captured',
          reference: 'demo_pay_abc123',
          provider: 'DEMO',
          simulated: true,
          createdAt: '2026-12-11T00:00:00.000Z',
        },
        {
          id: 'tx-razorpay',
          memberName: 'Razorpay Member',
          planName: 'Yearly',
          amount: 899900,
          currency: 'INR',
          status: 'Captured',
          reference: 'pay_test_abc123',
          provider: 'RAZORPAY',
          simulated: false,
          createdAt: '2026-12-10T00:00:00.000Z',
        },
      ],
    });

    renderAdmin('/admin');
    const breakdown = await screen.findByRole('region', {
      name: 'Payment Provider Breakdown',
    });
    expect(within(breakdown).getByText('Razorpay Non-Simulated Captured')).toBeTruthy();
    expect(within(breakdown).getByText('Simulated Demo Captured')).toBeTruthy();
    expect(within(breakdown).getByText('30')).toBeTruthy();
    expect(within(breakdown).getAllByText('5').length).toBeGreaterThanOrEqual(1);
    expect(within(breakdown).getByText('₹12,325')).toBeTruthy();
    expect(within(breakdown).getByText('₹2,500')).toBeTruthy();
    expect(within(breakdown).getByText(/never represent real money/i)).toBeTruthy();

    expect(screen.getByText('Demo (Simulated)')).toBeTruthy();
    expect(screen.getByText('Razorpay')).toBeTruthy();
    expect(screen.getByText(/demo_pay_abc123/)).toBeTruthy();
  });

  test('renders empty chart states when trend and distribution are zero/empty', async () => {
    getAdminDashboard.mockResolvedValueOnce({
      ...DASHBOARD_FIXTURE,
      metrics: { ...DASHBOARD_FIXTURE.metrics, activeMembers: 0, grossCapturedRevenue: 0 },
      revenueTrend: [{ month: '2026-12', label: 'Dec 2026', amount: 0, currency: 'INR' }],
      planDistribution: [],
    });

    renderAdmin('/admin');
    expect(
      await screen.findByText('No captured revenue recorded in this 6-month UTC window yet.')
    ).toBeTruthy();
    expect(
      screen.getByText('No active memberships to distribute across plans yet.')
    ).toBeTruthy();
  });

  test('renders error state with retry on dashboard API failure', async () => {
    const user = userEvent.setup();
    getAdminDashboard.mockRejectedValueOnce(new Error('Network down'));

    renderAdmin('/admin');
    expect(await screen.findByText('Network down')).toBeTruthy();

    getAdminDashboard.mockResolvedValueOnce(DASHBOARD_FIXTURE);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('42')).toBeTruthy();
  });
});

describe('Members Management', () => {
  test('supports search, status filtering, pagination and scheduled renewal indicator', async () => {
    const user = userEvent.setup();
    getAdminUsers.mockResolvedValue({
      success: true,
      users: [
        {
          id: 'u-1',
          name: 'Rohan Kulkarni',
          email: 'rohan@example.test',
          phone: '+919999900001',
          createdAt: '2026-10-01T00:00:00.000Z',
          membershipStatus: 'active',
          hasScheduledRenewal: true,
        },
      ],
      pagination: { page: 1, limit: 20, total: 25, totalPages: 2 },
    });

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /members$/i }));

    expect(await screen.findByText('Rohan Kulkarni')).toBeTruthy();
    expect(screen.getByText('+ Scheduled renewal')).toBeTruthy();

    await user.selectOptions(
      screen.getByLabelText('Filter members by membership status'),
      'scheduled'
    );
    await waitFor(() =>
      expect(getAdminUsers).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'scheduled', page: 1 })
      )
    );

    await user.type(screen.getByLabelText('Search members by name, email or phone'), 'Rohan');
    await waitFor(
      () =>
        expect(getAdminUsers).toHaveBeenCalledWith(
          expect.objectContaining({ search: 'Rohan', page: 1 })
        ),
      { timeout: 1500 }
    );

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(getAdminUsers).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }))
    );
  });

  test('renders empty and error states for members', async () => {
    const user = userEvent.setup();
    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /members$/i }));
    expect(await screen.findByText('No members found')).toBeTruthy();

    getAdminUsers.mockRejectedValueOnce(new Error('Failed loading members'));
    await user.selectOptions(
      screen.getByLabelText('Filter members by membership status'),
      'active'
    );
    expect(await screen.findByText('Failed loading members')).toBeTruthy();
  });
});

describe('Memberships Management', () => {
  test('distinguishes Active and Scheduled Renewal, supports filtering and pagination', async () => {
    const user = userEvent.setup();
    getAdminMemberships.mockResolvedValue({
      success: true,
      memberships: [
        {
          id: 'm-1',
          member: { id: 'u-1', name: 'Ananya Verma', email: 'ananya@example.test' },
          plan: { id: 'p-1', name: 'Yearly', durationInMonths: 12 },
          startDate: '2026-12-01T00:00:00.000Z',
          endDate: '2027-12-01T00:00:00.000Z',
          status: 'Active',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: 'm-2',
          member: { id: 'u-1', name: 'Ananya Verma', email: 'ananya@example.test' },
          plan: { id: 'p-2', name: 'Monthly', durationInMonths: 1 },
          startDate: '2027-12-01T00:00:00.000Z',
          endDate: '2028-01-01T00:00:00.000Z',
          status: 'Scheduled',
          createdAt: '2026-12-10T00:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 20, total: 22, totalPages: 2 },
    });

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /memberships/i }));

    expect(await screen.findByText('Yearly (12 Months)')).toBeTruthy();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Active')).toBeTruthy();
    expect(within(table).getByText('Scheduled Renewal')).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Filter memberships by status'), 'Scheduled');
    await waitFor(() =>
      expect(getAdminMemberships).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'Scheduled' })
      )
    );

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(getAdminMemberships).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }))
    );
  });

  test('shows empty state when no memberships match', async () => {
    const user = userEvent.setup();
    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /memberships/i }));
    expect(await screen.findByText('No memberships found')).toBeTruthy();
  });
});

describe('Payments Management', () => {
  test('supports status, date filters, search, pagination, currency formatting and missing reference', async () => {
    const user = userEvent.setup();
    getAdminPayments.mockResolvedValue({
      success: true,
      payments: [
        {
          id: 'pay-1',
          member: { id: 'u-1', name: 'Devika Sharma', email: 'devika@example.test' },
          plan: { id: 'p-1', name: 'Yearly', durationInMonths: 12 },
          membershipId: 'm-1',
          amount: 899900,
          currency: 'INR',
          status: 'Captured',
          reference: 'pay_live123',
          createdAt: '2026-12-05T00:00:00.000Z',
        },
        {
          id: 'pay-2',
          member: { id: 'u-2', name: 'Nikhil Rao', email: 'nikhil@example.test' },
          plan: { id: 'p-2', name: 'Monthly', durationInMonths: 1 },
          membershipId: 'm-2',
          amount: 999,
          currency: 'USD',
          status: 'Failed',
          reference: null,
          createdAt: '2026-12-06T00:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 20, total: 30, totalPages: 2 },
    });

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /payments/i }));

    expect(await screen.findByText('pay_live123')).toBeTruthy();
    expect(screen.getByText('₹8,999')).toBeTruthy();
    expect(screen.getByText('USD 999')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Filter payments by status'), 'Captured');
    await waitFor(() =>
      expect(getAdminPayments).toHaveBeenCalledWith(expect.objectContaining({ status: 'Captured' }))
    );

    await user.type(screen.getByLabelText('From (UTC)'), '2026-12-01');
    await user.type(screen.getByLabelText('To (UTC)'), '2026-12-31');
    await waitFor(() =>
      expect(getAdminPayments).toHaveBeenCalledWith(
        expect.objectContaining({ from: '2026-12-01', to: '2026-12-31' })
      )
    );

    await user.type(screen.getByLabelText('Search payments by member or reference'), 'pay_live123');
    await waitFor(
      () =>
        expect(getAdminPayments).toHaveBeenCalledWith(
          expect.objectContaining({ search: 'pay_live123' })
        ),
      { timeout: 1500 }
    );

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(getAdminPayments).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }))
    );
  });

  test('labels Demo and Razorpay rows in the payments table', async () => {
    const user = userEvent.setup();
    getAdminPayments.mockResolvedValue({
      success: true,
      payments: [
        {
          id: 'pay-demo',
          member: { id: 'u-demo', name: 'Demo Member', email: 'demo@example.test' },
          plan: { id: 'p-demo', name: 'Monthly', durationInMonths: 1 },
          membershipId: 'm-demo',
          amount: 99900,
          currency: 'INR',
          status: 'Captured',
          reference: 'demo_pay_abc123',
          provider: 'DEMO',
          simulated: true,
          createdAt: '2026-12-05T00:00:00.000Z',
        },
        {
          id: 'pay-razorpay',
          member: { id: 'u-razor', name: 'Razorpay Member', email: 'razor@example.test' },
          plan: { id: 'p-razor', name: 'Yearly', durationInMonths: 12 },
          membershipId: 'm-razor',
          amount: 899900,
          currency: 'INR',
          status: 'Captured',
          reference: 'pay_test_abc123',
          provider: 'RAZORPAY',
          simulated: false,
          createdAt: '2026-12-04T00:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /payments/i }));

    expect(await screen.findByText('demo_pay_abc123')).toBeTruthy();
    expect(screen.getByText('pay_test_abc123')).toBeTruthy();
    expect(screen.getByText('Demo (Simulated)')).toBeTruthy();
    expect(screen.getByText('Razorpay')).toBeTruthy();
  });

  test('renders payment API errors with a retry action', async () => {
    const user = userEvent.setup();
    getAdminPayments.mockRejectedValueOnce(new Error('Payments unavailable'));
    getAdminPayments.mockResolvedValueOnce({
      success: true,
      payments: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /payments/i }));
    expect(await screen.findByText('Payments unavailable')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No payments found')).toBeTruthy();
  });

  test('an invalid date range keeps its validation error when older requests settle later', async () => {
    const user = userEvent.setup();
    const pendingRejects = [];
    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /payments/i }));
    expect(await screen.findByText('No payments found')).toBeTruthy();

    getAdminPayments.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          pendingRejects.push(reject);
        })
    );

    await user.type(screen.getByLabelText('From (UTC)'), '2026-12-01');
    expect(await screen.findByText('Loading payment records...')).toBeTruthy();
    expect(pendingRejects.length).toBeGreaterThan(0);

    await user.type(screen.getByLabelText('To (UTC)'), '2026-11-01');
    expect(await screen.findByText('Start date cannot be later than end date.')).toBeTruthy();

    await act(async () => {
      pendingRejects.forEach((reject) => reject(new Error('Stale payments request failed')));
    });

    expect(screen.getByText('Start date cannot be later than end date.')).toBeTruthy();
    expect(screen.queryByText('Stale payments request failed')).toBeNull();
  });
});

describe('Plans Management', () => {
  const PLANS_FIXTURE = [
    {
      id: 'plan-1',
      name: 'Monthly',
      durationInMonths: 1,
      price: 999,
      description: 'Monthly gym access',
      benefits: ['Floor access'],
      isActive: true,
      isRecommended: false,
    },
    {
      id: 'plan-2',
      name: 'Retired Plan',
      durationInMonths: 3,
      price: 2499,
      description: 'Old quarterly plan',
      benefits: [],
      isActive: false,
      isRecommended: true,
    },
  ];

  test('lists active and inactive plans, creates, edits, deactivates and activates plans', async () => {
    const user = userEvent.setup();
    getAdminPlans.mockResolvedValue(PLANS_FIXTURE);
    createAdminPlan.mockResolvedValue({
      id: 'plan-3',
      name: 'Quarterly',
      durationInMonths: 3,
      price: 2499,
      description: 'Three months',
      benefits: ['Cardio'],
      isActive: true,
      isRecommended: false,
    });
    updateAdminPlan.mockResolvedValue({ ...PLANS_FIXTURE[0], price: 1199 });
    updateAdminPlanStatus.mockResolvedValue({ ...PLANS_FIXTURE[0], isActive: false });

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /^plans$/i }));

    expect(await screen.findByText('Monthly')).toBeTruthy();
    expect(screen.getByText('Retired Plan')).toBeTruthy();
    expect(screen.getByText('Recommended')).toBeTruthy();

    // Create plan.
    await user.click(screen.getByRole('button', { name: /create plan/i }));
    const createDialog = screen.getByRole('dialog');
    await user.type(within(createDialog).getByLabelText('Plan Name'), 'Quarterly');
    await user.type(within(createDialog).getByLabelText('Price (INR)'), '2499');
    await user.type(within(createDialog).getByLabelText('Duration (Months)'), '3');
    await user.type(within(createDialog).getByLabelText('Description'), 'Three months');
    await user.type(
      within(createDialog).getByLabelText('Benefits (one per line, max 20)'),
      'Cardio'
    );
    await user.click(within(createDialog).getByRole('button', { name: 'Create Plan' }));

    await waitFor(() =>
      expect(createAdminPlan).toHaveBeenCalledWith({
        name: 'Quarterly',
        price: 2499,
        durationInMonths: 3,
        description: 'Three months',
        benefits: ['Cardio'],
        isRecommended: false,
        isActive: true,
      })
    );
    expect(await screen.findByText('Plan "Quarterly" created.')).toBeTruthy();

    // Edit plan.
    const editButtons = screen.getAllByRole('button', { name: 'Edit Plan' });
    await user.click(editButtons[0]);
    const editDialog = screen.getByRole('dialog');
    // Status changes are only allowed through the confirmed activate/deactivate
    // actions, never as a side effect of editing plan content.
    expect(within(editDialog).getByLabelText('Active').disabled).toBe(true);
    const priceInput = within(editDialog).getByLabelText('Price (INR)');
    await user.clear(priceInput);
    await user.type(priceInput, '1199');
    await user.click(within(editDialog).getByRole('button', { name: 'Save Changes' }));
    await waitFor(() =>
      expect(updateAdminPlan).toHaveBeenCalledWith(
        'plan-1',
        expect.objectContaining({ price: 1199, isActive: true })
      )
    );

    // Deactivate with confirmation.
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    const confirmDialog = screen.getByRole('dialog');
    expect(within(confirmDialog).getByText('Deactivate Membership Plan')).toBeTruthy();
    await user.click(within(confirmDialog).getByRole('button', { name: 'Deactivate Plan' }));
    await waitFor(() => expect(updateAdminPlanStatus).toHaveBeenCalledWith('plan-1', false));

    // Activate inactive plan directly.
    await user.click(screen.getByRole('button', { name: 'Activate' }));
    await waitFor(() => expect(updateAdminPlanStatus).toHaveBeenCalledWith('plan-2', true));
  });

  test('shows plan list loading and error states with retry', async () => {
    const user = userEvent.setup();
    let resolvePlans;
    getAdminPlans.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePlans = resolve;
      })
    );

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /^plans$/i }));
    expect(screen.getByText('Loading membership plans...')).toBeTruthy();

    resolvePlans([]);
    expect(await screen.findByText('No membership plans')).toBeTruthy();

    getAdminPlans.mockRejectedValueOnce(new Error('Plan list unavailable'));
    getAdminPlans.mockResolvedValueOnce(PLANS_FIXTURE);
    // Remount the section so the failed request is the first one it makes.
    await user.click(screen.getByRole('button', { name: /overview/i }));
    await user.click(screen.getByRole('button', { name: /^plans$/i }));
    expect(await screen.findByText('Plan list unavailable')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Monthly')).toBeTruthy();
  });

  test('focuses the first form field, closes on Escape, and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    getAdminPlans.mockResolvedValue(PLANS_FIXTURE);

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /^plans$/i }));
    const addButton = await screen.findByRole('button', { name: 'Add Plan' });
    await user.click(addButton);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Plan Name')).toBe(document.activeElement);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(addButton);
  });

  test('validates form inputs, preserves values on API error, and blocks duplicate submissions', async () => {
    const user = userEvent.setup();
    getAdminPlans.mockResolvedValue([]);

    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /^plans$/i }));
    await user.click(await screen.findByRole('button', { name: /create plan/i }));

    const dialog = screen.getByRole('dialog');

    // Client validation failure.
    await user.type(within(dialog).getByLabelText('Plan Name'), 'A');
    await user.click(within(dialog).getByRole('button', { name: 'Create Plan' }));
    expect(
      within(dialog).getByText('Plan name must be between 2 and 80 characters.')
    ).toBeTruthy();
    expect(createAdminPlan).not.toHaveBeenCalled();

    // Fix fields and simulate API 409 + in-flight duplicate guard.
    let rejectCreate;
    createAdminPlan.mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectCreate = reject;
      })
    );
    await user.type(within(dialog).getByLabelText('Plan Name'), 'lpha Plan');
    await user.type(within(dialog).getByLabelText('Price (INR)'), '999');
    await user.type(within(dialog).getByLabelText('Duration (Months)'), '1');
    await user.type(within(dialog).getByLabelText('Description'), 'Valid description');

    await user.click(within(dialog).getByRole('button', { name: 'Create Plan' }));
    await user.click(within(dialog).getByRole('button', { name: 'Saving...' }));
    expect(createAdminPlan).toHaveBeenCalledTimes(1);

    rejectCreate(new Error('Plan name already exists'));
    expect(await within(dialog).findByText('Plan name already exists')).toBeTruthy();
    expect(within(dialog).getByLabelText('Plan Name').value).toBe('Alpha Plan');
  });
});

describe('Admin Profile', () => {
  test('renders existing authenticated admin fields without inventing missing ones', async () => {
    const user = userEvent.setup();
    renderAdmin('/admin');
    await user.click(screen.getByRole('button', { name: /admin profile/i }));

    expect(await screen.findByText('Administrator Account')).toBeTruthy();
    expect(screen.getByText('admin@rkfitness.test')).toBeTruthy();
    expect(screen.getByText('admin')).toBeTruthy();
    expect(screen.queryByText('Phone')).toBeNull();
  });
});
