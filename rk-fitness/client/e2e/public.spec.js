import { test, expect } from '@playwright/test';

// Public journeys run against the real Vite dev server and the real local API
// (http://localhost:5000/api). If the API is not running the plans list is
// mocked per-test so this spec still exercises the UI only where stated.

test.describe('Home page (live API not required)', () => {
  test('renders hero, sections and primary nav', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name.includes('mobile');
    await page.goto('/');
    await expect(page).toHaveTitle(/RK FITNESS/i);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    // Desktop shows the inline nav; the phone layout hides it behind the menu toggle.
    if (isMobile) {
      await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
      await expect(page.getByRole('navigation', { name: 'Mobile Navigation' })).toBeVisible();
    } else {
      await expect(page.getByRole('navigation', { name: 'Primary Navigation' })).toBeVisible();
    }
    const nav = page.getByRole('navigation', { name: isMobile ? 'Mobile Navigation' : 'Primary Navigation' });
    for (const label of ['About', 'Facilities', 'Membership', 'Trainers', 'Contact']) {
      await expect(nav.getByRole('link', { name: label })).toBeVisible();
    }
    const join = page.getByRole('link', { name: /Join Now/i }).first();
    await expect(join).toBeVisible();
    await join.click();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('unknown route shows the not-found page', async ({ page }) => {
    await page.goto('/does-not-exist');
    await expect(page.getByText(/404|not found|Page not found/i).first()).toBeVisible();
  });

  test('header is usable on a phone viewport', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.includes('mobile'), 'mobile project only');
    await page.goto('/');
    const toggle = page.getByRole('button', { name: 'Toggle navigation menu' });
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.getByRole('navigation', { name: 'Mobile Navigation' })).toBeVisible();
    await toggle.click();
    await expect(page.getByRole('navigation', { name: 'Mobile Navigation' })).toBeHidden();
  });
});

test.describe('Plans page', () => {
  test('lists live plans from the API', async ({ page }) => {
    const res = await page.request.get('http://localhost:5000/api/plans');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.plans.length).toBeGreaterThan(0);

    await page.goto('/plans');
    const planName = body.plans[0].name;
    await expect(page.getByText(planName, { exact: true }).first()).toBeVisible();
  });

  test('unauthenticated "Choose plan" sends the visitor to login', async ({ page }) => {
    await page.goto('/plans');
    const choose = page.getByRole('button', { name: /Choose|Get Started|Select|Join|Subscribe/i }).first();
    await choose.click();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('Member registration and login validation', () => {
  test('register form rejects invalid input before any network call', async ({ page }) => {
    await page.goto('/register');
    await page.locator('#reg-name').fill('A');
    await page.locator('#reg-email').fill('not-an-email');
    await page.locator('#reg-phone').fill('123');
    await page.locator('#reg-password').fill('short');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByText('Please enter your full name.')).toBeVisible();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText(/10-digit phone number/)).toBeVisible();
    await expect(page.getByText(/at least 8 characters/)).toBeVisible();
  });

  test('login form rejects an invalid email', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill('nope');
    await page.getByRole('button', { name: 'Login', exact: true }).click();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Please enter your password.')).toBeVisible();
  });

  test('admin login page is reachable', async ({ page }) => {
    await page.goto('/admin/login');
    await expect(page.getByRole('heading', { name: /Admin Login/i })).toBeVisible();
    await expect(page.getByLabel('Email Address')).toBeVisible();
  });
});

test.describe('Route guards (unauthenticated)', () => {
  test('/dashboard redirects to /login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('/admin redirects to /admin/login', async ({ page }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login$/);
  });
});
