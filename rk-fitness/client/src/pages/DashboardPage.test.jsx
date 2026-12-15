// Stage 7.2 dashboard tests. All API services are mocked; no network or database is used.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const getMyMembership = vi.fn();
const getMembershipHistory = vi.fn();
const getPaymentHistory = vi.fn();
const updateProfileRequest = vi.fn();
const refreshUser = vi.fn();
const logout = vi.fn();

let currentUser;

vi.mock('../services/membershipService.js', () => ({
  getMyMembership: (...args) => getMyMembership(...args),
  getMembershipHistory: (...args) => getMembershipHistory(...args),
}));
vi.mock('../services/paymentService.js', () => ({
  getPaymentHistory: (...args) => getPaymentHistory(...args),
}));
vi.mock('../services/authService.js', () => ({
  updateProfileRequest: (...args) => updateProfileRequest(...args),
}));
vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: currentUser, refreshUser, logout }),
}));
vi.mock('../components/common/Footer.jsx', () => ({ default: () => null }));

const { default: DashboardPage } = await import('./DashboardPage.jsx');

const BASE_USER = {
  id: 'user-1',
  name: 'Rohan Kulkarni',
  email: 'rohan@example.test',
  phone: '+919999999991',
  role: 'user',
  createdAt: '2025-01-15T00:00:00.000Z',
};

const YEARLY_PLAN = { id: 'plan-1', name: 'Yearly', durationInMonths: 12, price: 8999 };

const ACTIVE_MEMBERSHIP = {
  id: 'membership-active',
  status: 'Active',
  startDate: '2026-01-15T00:00:00.000Z',
  endDate: '2027-01-14T00:00:00.000Z',
  plan: YEARLY_PLAN,
  remainingDays: 248,
  createdAt: '2026-01-15T00:00:00.000Z',
};

const PENDING_MEMBERSHIP = {
  id: 'membership-pending',
  status: 'Pending',
  startDate: null,
  endDate: null,
  plan: YEARLY_PLAN,
  remainingDays: 0,
  createdAt: '2026-02-01T00:00:00.000Z',
};

const EXPIRED_MEMBERSHIP = {
  id: 'membership-expired',
  status: 'Expired',
  startDate: '2024-01-01T00:00:00.000Z',
  endDate: '2025-01-01T00:00:00.000Z',
  plan: { id: 'plan-monthly', name: 'Monthly', durationInMonths: 1, price: 999 },
  remainingDays: 0,
  createdAt: '2024-01-01T00:00:00.000Z',
};

const SCHEDULED_MEMBERSHIP = {
  id: 'membership-scheduled',
  status: 'Active',
  state: 'scheduled',
  startDate: '2027-01-15T00:00:00.000Z',
  endDate: '2028-01-14T00:00:00.000Z',
  plan: YEARLY_PLAN,
  remainingDays: 366,
  createdAt: '2026-12-01T00:00:00.000Z',
};

const overviewFor = (membership, extra = {}) => ({
  membership,
  current: membership && membership.status === 'Active' ? membership : null,
  scheduled: [],
  pending: membership && membership.status === 'Pending' ? membership : null,
  expired: membership && membership.status === 'Expired' ? membership : null,
  totalRemainingDays: membership?.remainingDays || 0,
  ...extra,
});

const PAYMENT = {
  id: 'payment-1',
  amount: 899900,
  currency: 'INR',
  status: 'Captured',
  createdAt: '2026-01-15T00:00:00.000Z',
  plan: { id: 'plan-1', name: 'Yearly', durationInMonths: 12 },
  membershipId: 'membership-active',
  reference: 'pay_test_123',
};

const renderDashboard = (initialEntries = ['/dashboard']) =>
  render(
    <MemoryRouter initialEntries={initialEntries}>
      <DashboardPage />
    </MemoryRouter>
  );

const sectionFor = (headingName) =>
  screen.getByRole('heading', { name: headingName }).closest('section');

beforeEach(() => {
  cleanup();
  currentUser = BASE_USER;

  getMyMembership.mockReset().mockResolvedValue(overviewFor(ACTIVE_MEMBERSHIP));
  getMembershipHistory.mockReset().mockResolvedValue([ACTIVE_MEMBERSHIP]);
  getPaymentHistory.mockReset().mockResolvedValue([PAYMENT]);
  updateProfileRequest.mockReset();
  refreshUser.mockReset().mockResolvedValue(BASE_USER);
  logout.mockReset();
});

describe('dashboard shell', () => {
  test('renders all five sections, greeting and the existing logout control', async () => {
    renderDashboard();

    expect(await screen.findByText(/Welcome, Rohan Kulkarni/i)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'My Membership' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Membership History' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Payment History' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Member Profile' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Account Settings' })).toBeTruthy();

    await userEvent.setup().click(screen.getByRole('button', { name: /Logout/i }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  test('shows a redirect notice from route state and lets the member dismiss it', async () => {
    const notice = 'Admin access is required for that page.';
    renderDashboard([{ pathname: '/dashboard', state: { notice } }]);

    expect((await screen.findByRole('status')).textContent).toContain(notice);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText(notice)).toBeNull();
  });

  test('does not show a route notice when none was provided', async () => {
    renderDashboard();
    expect(await screen.findByText(/Welcome, Rohan Kulkarni/i)).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('shows independent loading states for both history sections', async () => {
    let resolveMemberships;
    let resolvePayments;
    getMembershipHistory.mockReturnValue(
      new Promise((resolve) => {
        resolveMemberships = resolve;
      })
    );
    getPaymentHistory.mockReturnValue(
      new Promise((resolve) => {
        resolvePayments = resolve;
      })
    );

    renderDashboard();

    expect(screen.getByText('Loading membership history...')).toBeTruthy();
    expect(screen.getByText('Loading payment history...')).toBeTruthy();

    resolveMemberships([]);
    resolvePayments([]);

    expect(await screen.findByText(/No membership history yet/i)).toBeTruthy();
    expect(await screen.findByText(/No payments yet/i)).toBeTruthy();
  });
});

describe('membership summary states', () => {
  test('active membership shows plan, dates, days and a Renew Membership link', async () => {
    renderDashboard();
    const section = sectionFor('My Membership');

    expect(await within(section).findByText('Yearly')).toBeTruthy();
    expect(within(section).getByText('Active')).toBeTruthy();
    expect(within(section).getByText('15 Jan 2026')).toBeTruthy();
    expect(within(section).getByText('14 Jan 2027')).toBeTruthy();
    expect(within(section).getByText('248')).toBeTruthy();

    const renew = within(section).getByRole('link', { name: /Renew Membership/i });
    expect(renew.getAttribute('href')).toBe('/plans');
  });

  test('pending membership shows the awaiting-payment message and Browse Plans', async () => {
    getMyMembership.mockResolvedValue(overviewFor(PENDING_MEMBERSHIP));
    renderDashboard();
    const section = sectionFor('My Membership');

    expect(await within(section).findByText(/awaiting payment/i)).toBeTruthy();
    expect(within(section).queryByRole('link', { name: /Renew Membership/i })).toBeNull();
    expect(
      within(section).getByRole('link', { name: /Browse Plans/i }).getAttribute('href')
    ).toBe('/plans');
  });

  test('expired membership shows dates and a Renew Membership link', async () => {
    getMyMembership.mockResolvedValue(overviewFor(EXPIRED_MEMBERSHIP));
    renderDashboard();
    const section = sectionFor('My Membership');

    expect(await within(section).findByText('Monthly')).toBeTruthy();
    expect(within(section).getByText('Expired')).toBeTruthy();
    expect(within(section).getByText('1 Jan 2024')).toBeTruthy();
    expect(within(section).getByText('1 Jan 2025')).toBeTruthy();
    expect(
      within(section).getByRole('link', { name: /Renew Membership/i }).getAttribute('href')
    ).toBe('/plans');
  });

  test('no-membership state offers a plan choice', async () => {
    getMyMembership.mockResolvedValue(overviewFor(null));
    renderDashboard();
    const section = sectionFor('My Membership');

    expect(await within(section).findByText(/No Membership/i)).toBeTruthy();
    expect(
      within(section).getByRole('link', { name: /Choose a Plan/i }).getAttribute('href')
    ).toBe('/plans');
  });

  test('a scheduled renewal is shown separately from the current term', async () => {
    getMyMembership.mockResolvedValue(
      overviewFor(ACTIVE_MEMBERSHIP, {
        scheduled: [SCHEDULED_MEMBERSHIP],
        totalRemainingDays: 614,
      })
    );
    renderDashboard();
    const section = sectionFor('My Membership');

    expect(await within(section).findByText('Active')).toBeTruthy();
    expect(within(section).getByText('15 Jan 2026')).toBeTruthy();
    expect(within(section).getByText('14 Jan 2027')).toBeTruthy();
    expect(within(section).getByText('248')).toBeTruthy();

    expect(within(section).getByText('Scheduled Renewal')).toBeTruthy();
    expect(within(section).getByText('Scheduled')).toBeTruthy();
    expect(within(section).getByText('15 Jan 2027')).toBeTruthy();
    expect(within(section).getByText('14 Jan 2028')).toBeTruthy();
    expect(within(section).getAllByText('Yearly')).toHaveLength(2);
  });

  test('a scheduled-only membership is never presented as current', async () => {
    getMyMembership.mockResolvedValue(
      overviewFor(null, { scheduled: [SCHEDULED_MEMBERSHIP], totalRemainingDays: 366 })
    );
    renderDashboard();
    const section = sectionFor('My Membership');

    expect(await within(section).findByText('Scheduled Renewal')).toBeTruthy();
    expect(within(section).queryByText(/No Membership/i)).toBeNull();
    expect(within(section).queryByText('Active')).toBeNull();
    expect(
      within(section).getByRole('link', { name: /Renew Membership/i }).getAttribute('href')
    ).toBe('/plans');
  });

  test('an unpaid renewal is surfaced alongside the current term', async () => {
    getMyMembership.mockResolvedValue(
      overviewFor(ACTIVE_MEMBERSHIP, { pending: PENDING_MEMBERSHIP })
    );
    renderDashboard();
    const section = sectionFor('My Membership');

    expect(await within(section).findByText(/unpaid renewal checkout/i)).toBeTruthy();
    expect(
      within(section)
        .getByRole('link', { name: /Review Pending Purchase/i })
        .getAttribute('href')
    ).toBe('/plans');
  });
});

describe('membership history', () => {
  test('renders plan, status and dates', async () => {
    renderDashboard();
    const section = sectionFor('Membership History');

    expect(await within(section).findByText('Yearly (12 Months)')).toBeTruthy();
    expect(within(section).getByText('Active')).toBeTruthy();
    expect(within(section).getAllByText('15 Jan 2026')).toHaveLength(2);
    expect(within(section).getByText('14 Jan 2027')).toBeTruthy();
    expect(within(section).getByText('248')).toBeTruthy();
  });

  test('labels a future paid term as Scheduled in history', async () => {
    getMembershipHistory.mockResolvedValue([SCHEDULED_MEMBERSHIP]);
    renderDashboard();
    const section = sectionFor('Membership History');

    expect(await within(section).findByText('Scheduled')).toBeTruthy();
    expect(within(section).queryByText('Active')).toBeNull();
    expect(within(section).getByText('15 Jan 2027')).toBeTruthy();
    expect(within(section).getByText('14 Jan 2028')).toBeTruthy();
  });

  test('labels a closed unpaid checkout separately from an expired term', async () => {
    getMembershipHistory.mockResolvedValue([
      { ...EXPIRED_MEMBERSHIP, state: 'closed', startDate: null, endDate: null },
    ]);
    renderDashboard();
    const section = sectionFor('Membership History');

    expect(await within(section).findByText('Closed')).toBeTruthy();
    expect(within(section).queryByText('Expired')).toBeNull();
  });

  test('shows a safe empty state', async () => {
    getMembershipHistory.mockResolvedValue([]);
    renderDashboard();
    const section = sectionFor('Membership History');

    expect(await within(section).findByText(/No membership history yet/i)).toBeTruthy();
  });

  test('shows an error and retries the request', async () => {
    getMembershipHistory.mockRejectedValueOnce(new Error('Membership history failed'));
    renderDashboard();
    const section = sectionFor('Membership History');

    expect(await within(section).findByText('Membership history failed')).toBeTruthy();

    getMembershipHistory.mockResolvedValueOnce([ACTIVE_MEMBERSHIP]);
    await userEvent
      .setup()
      .click(within(section).getByRole('button', { name: /Retry/i }));

    expect(await within(section).findByText('Yearly (12 Months)')).toBeTruthy();
    expect(getMembershipHistory).toHaveBeenCalledTimes(2);
  });

  test('handles a deleted plan safely', async () => {
    getMembershipHistory.mockResolvedValue([{ ...ACTIVE_MEMBERSHIP, plan: null }]);
    renderDashboard();
    const section = sectionFor('Membership History');

    expect(await within(section).findByText('Plan unavailable')).toBeTruthy();
  });
});

describe('payment history', () => {
  test('renders the payment reference, plan, INR amount and exact status', async () => {
    renderDashboard();
    const section = sectionFor('Payment History');

    expect(await within(section).findByText('pay_test_123')).toBeTruthy();
    expect(within(section).getByText('15 Jan 2026')).toBeTruthy();
    expect(within(section).getByText('Yearly (12 Months)')).toBeTruthy();
    expect(within(section).getByText('₹8,999')).toBeTruthy();
    expect(within(section).getByText('Captured')).toBeTruthy();
    expect(within(section).queryByText(/Invoice/i)).toBeNull();
  });

  test('never displays a non-INR amount as INR', async () => {
    getPaymentHistory.mockResolvedValue([
      { ...PAYMENT, amount: 12345, currency: 'USD', status: 'Pending' },
    ]);
    renderDashboard();
    const section = sectionFor('Payment History');

    expect(await within(section).findByText('USD 12,345')).toBeTruthy();
    expect(within(section).queryByText(/₹/)).toBeNull();
  });

  test('handles a missing plan and missing reference safely', async () => {
    getPaymentHistory.mockResolvedValue([{ ...PAYMENT, plan: null, reference: null }]);
    renderDashboard();
    const section = sectionFor('Payment History');

    expect(await within(section).findByText('Plan unavailable')).toBeTruthy();
    expect(within(section).getAllByText('—').length).toBeGreaterThan(0);
  });

  test('labels simulated Demo payments distinctly from Razorpay rows', async () => {
    getPaymentHistory.mockResolvedValue([
      {
        ...PAYMENT,
        id: 'payment-demo',
        reference: 'demo_pay_abc123',
        provider: 'DEMO',
        simulated: true,
      },
      {
        ...PAYMENT,
        id: 'payment-razorpay',
        reference: 'pay_test_456',
        provider: 'RAZORPAY',
        simulated: false,
      },
    ]);
    renderDashboard();
    const section = sectionFor('Payment History');

    expect(await within(section).findByText('demo_pay_abc123')).toBeTruthy();
    expect(within(section).getByText('Demo (Simulated)')).toBeTruthy();
    expect(within(section).getByText('Razorpay')).toBeTruthy();
    expect(within(section).getByText(/no real money was charged/i)).toBeTruthy();
    expect(within(section).getByText('pay_test_456')).toBeTruthy();
  });

  test('preserves every backend payment status', async () => {
    const statuses = ['Created', 'Pending', 'Captured', 'Failed', 'Refunded'];
    getPaymentHistory.mockResolvedValue(
      statuses.map((status, index) => ({
        ...PAYMENT,
        id: `payment-${index}`,
        reference: `pay_${index}`,
        status,
      }))
    );

    renderDashboard();
    const section = sectionFor('Payment History');

    for (const status of statuses) {
      expect(await within(section).findByText(status)).toBeTruthy();
    }
  });

  test('does not render unapproved backend fields', async () => {
    getPaymentHistory.mockResolvedValue([
      {
        ...PAYMENT,
        userId: 'secret-user-id',
        razorpayOrderId: 'secret-order-id',
        confirmedVia: 'secret-provenance',
        __v: 99,
      },
    ]);

    renderDashboard();
    const section = sectionFor('Payment History');
    await within(section).findByText('pay_test_123');

    const rendered = within(section).getByRole('table').textContent;
    expect(rendered.includes('secret-user-id')).toBe(false);
    expect(rendered.includes('secret-order-id')).toBe(false);
    expect(rendered.includes('secret-provenance')).toBe(false);
    expect(rendered.includes('__v')).toBe(false);
    expect(rendered.includes('razorpayOrderId')).toBe(false);
  });

  test('shows a safe empty state', async () => {
    getPaymentHistory.mockResolvedValue([]);
    renderDashboard();
    const section = sectionFor('Payment History');

    expect(await within(section).findByText(/No payments yet/i)).toBeTruthy();
  });

  test('shows an error and retries the request', async () => {
    getPaymentHistory.mockRejectedValueOnce(new Error('Payment history failed'));
    renderDashboard();
    const section = sectionFor('Payment History');

    expect(await within(section).findByText('Payment history failed')).toBeTruthy();

    getPaymentHistory.mockResolvedValueOnce([PAYMENT]);
    await userEvent
      .setup()
      .click(within(section).getByRole('button', { name: /Retry/i }));

    expect(await within(section).findByText('pay_test_123')).toBeTruthy();
    expect(getPaymentHistory).toHaveBeenCalledTimes(2);
  });
});

describe('member profile', () => {
  test('shows verified user information', () => {
    renderDashboard();
    const section = sectionFor('Member Profile');

    expect(within(section).getByText('Rohan Kulkarni')).toBeTruthy();
    expect(within(section).getByText('rohan@example.test')).toBeTruthy();
    expect(within(section).getByText('+919999999991')).toBeTruthy();
    expect(within(section).getByText('15 Jan 2025')).toBeTruthy();
  });
});

describe('account settings', () => {
  test('validates name and phone before calling the API', async () => {
    renderDashboard();
    const user = userEvent.setup();

    const nameInput = await screen.findByDisplayValue('Rohan Kulkarni');
    await user.clear(nameInput);
    await user.type(nameInput, 'A');

    const phoneInput = screen.getByLabelText('Phone Number');
    await user.clear(phoneInput);
    await user.type(phoneInput, 'bad');

    await user.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(screen.getByText('Name must be at least 2 characters.')).toBeTruthy();
    expect(screen.getByText('Enter a valid phone number.')).toBeTruthy();
    expect(updateProfileRequest).not.toHaveBeenCalled();
  });

  test('updates the profile, greeting and auth context after a successful save', async () => {
    const updatedUser = {
      ...BASE_USER,
      name: 'New Athlete',
      phone: '+919111111111',
    };
    updateProfileRequest.mockResolvedValue(updatedUser);
    refreshUser.mockResolvedValue(updatedUser);

    renderDashboard();
    const user = userEvent.setup();

    const nameInput = await screen.findByDisplayValue('Rohan Kulkarni');
    await user.clear(nameInput);
    await user.type(nameInput, 'New Athlete');

    const phoneInput = screen.getByLabelText('Phone Number');
    await user.clear(phoneInput);
    await user.type(phoneInput, '+919111111111');

    await user.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() =>
      expect(updateProfileRequest).toHaveBeenCalledWith({
        name: 'New Athlete',
        phone: '+919111111111',
      })
    );
    expect(await screen.findByText('Profile updated successfully.')).toBeTruthy();
    expect(await screen.findByText(/Welcome, New Athlete/i)).toBeTruthy();

    const profileSection = sectionFor('Member Profile');
    expect(within(profileSection).getByText('New Athlete')).toBeTruthy();
    expect(within(profileSection).getByText('+919111111111')).toBeTruthy();
    expect(refreshUser).toHaveBeenCalledTimes(1);
  });

  test('shows the server error and keeps the saved profile unchanged', async () => {
    updateProfileRequest.mockRejectedValue(new Error('Phone number is invalid'));

    renderDashboard();
    const user = userEvent.setup();

    await screen.findByDisplayValue('Rohan Kulkarni');
    await user.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(await screen.findByText('Phone number is invalid')).toBeTruthy();
    expect(screen.queryByText('Profile updated successfully.')).toBeNull();
    expect(screen.getByText(/Welcome, Rohan Kulkarni/i)).toBeTruthy();
    expect(refreshUser).not.toHaveBeenCalled();
  });
});
