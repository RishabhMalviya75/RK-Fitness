import { test, expect } from '@playwright/test';

// Authenticated journeys without a real account or payment credential:
// the token is seeded the way AuthContext stores it and only the user/me,
// membership and payment-history API calls are stubbed.

const MEMBER = {
  user: {
    id: 'e2e-member',
    name: 'E2E Member',
    email: 'e2e.member@example.com',
    phone: '+919999999999',
    role: 'member',
  },
};

const ADMIN = {
  user: {
    id: 'e2e-admin',
    name: 'E2E Admin',
    email: 'e2e.admin@example.com',
    phone: '+919999999998',
    role: 'admin',
  },
};

async function seedToken(page, role) {
  await page.addInitScript(() => {
    localStorage.setItem('rkf_token', 'e2e-fake-token');
    localStorage.setItem('rkf_persist', 'true');
  });
  // AuthContext hydrates the session with GET /api/auth/me (authService.js:7).
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: role === 'admin' ? ADMIN : MEMBER }));
}

const EMPTY_MEMBERSHIP = {
  success: true,
  membership: null,
  current: null,
  scheduled: [],
  pending: null,
  expired: null,
  totalRemainingDays: 0,
};

async function stubDashboardApi(page) {
  await page.route('**/api/memberships/my-membership**', (route) => route.fulfill({ json: EMPTY_MEMBERSHIP }));
  await page.route('**/api/memberships/history**', (route) =>
    route.fulfill({ json: { success: true, memberships: [] } })
  );
  await page.route('**/api/payments/history**', (route) =>
    route.fulfill({ json: { success: true, payments: [], count: 0 } })
  );
}

test.describe('Member dashboard', () => {
  test('hydrates the session, shows the member name and empty state', async ({ page }) => {
    await seedToken(page, 'member');
    await stubDashboardApi(page);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: /Welcome, E2E Member/i })).toBeVisible();
    await expect(page.getByText(/No Membership|do not have an active membership/i).first()).toBeVisible();
  });

  test('a non-admin member is redirected away from /admin', async ({ page }) => {
    await seedToken(page, 'member');
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('logout clears the token and returns to /login', async ({ page }, testInfo) => {
    await seedToken(page, 'member');
    await stubDashboardApi(page);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: /Welcome, E2E Member/i })).toBeVisible();
    // On phones the header Logout lives inside the collapsed menu.
    if (testInfo.project.name.includes('mobile')) {
      await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
      await page.getByRole('navigation', { name: 'Mobile Navigation' }).getByRole('button', { name: /^Logout$/ }).click();
    } else {
      await page.locator('header').getByRole('button', { name: /^Logout$/ }).click();
    }
    await expect(page).toHaveURL(/\/login$/);
    const token = await page.evaluate(() => localStorage.getItem('rkf_token'));
    expect(token).toBeNull();
  });
});

test.describe('Admin dashboard', () => {
  test('an admin reaches /admin', async ({ page }) => {
    await seedToken(page, 'admin');
    await page.route('**/api/admin/**', (route) => {
      const url = route.request().url();
      if (url.includes('/users')) return route.fulfill({ json: { success: true, users: [], count: 0, totalPages: 1, page: 1 } });
      if (url.includes('/memberships')) return route.fulfill({ json: { success: true, memberships: [], count: 0, totalPages: 1, page: 1 } });
      if (url.includes('/payments')) return route.fulfill({ json: { success: true, payments: [], count: 0, totalPages: 1, page: 1 } });
      if (url.includes('/dashboard') || url.includes('/stats')) return route.fulfill({ json: { success: true, stats: {} } });
      return route.fulfill({ json: { success: true } });
    });
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText(/E2E Admin|Admin/i).first()).toBeVisible();
  });
});

test.describe('Membership plans (authenticated)', () => {
  test('an authenticated member sees the plan list without being sent to login', async ({ page }) => {
    await seedToken(page, 'member');
    await page.route('**/api/payments/pending**', (route) => route.fulfill({ json: { success: true, pending: null } }));
    await page.goto('/plans');
    await expect(page).toHaveURL(/\/plans$/);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Choose Plan/i }).first()).toBeVisible();
  });
});
