// Stage 4.1: the Checkout callback must reach POST /api/payments/verify and must never claim
// activation that the server did not confirm. The API service is mocked: no real payment.
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const createOrder = vi.fn();
const verifyPayment = vi.fn();
const getPendingCheckout = vi.fn();
const cancelPendingCheckout = vi.fn();
const openCheckout = vi.fn();

vi.mock('../services/paymentService.js', () => ({
  createOrder: (...args) => createOrder(...args),
  verifyPayment: (...args) => verifyPayment(...args),
  getPendingCheckout: (...args) => getPendingCheckout(...args),
  cancelPendingCheckout: (...args) => cancelPendingCheckout(...args),
}));
vi.mock('../utils/razorpayCheckout.js', () => ({
  openCheckout: (...args) => openCheckout(...args),
  loadCheckoutScript: () => Promise.resolve({}),
}));
vi.mock('../services/planService.js', () => ({
  getPlans: () => Promise.resolve([{ id: 'plan1', name: 'Monthly', durationInMonths: 1, price: 999 }]),
}));
vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { name: 'T', email: 't@example.test', phone: '+919999999991' } }),
}));
vi.mock('../components/common/Navbar.jsx', () => ({ default: () => null }));
vi.mock('../components/common/Footer.jsx', () => ({ default: () => null }));
vi.mock('../components/common/PlanCard.jsx', () => ({
  default: ({ plan, ctaLabel, onSelect }) => (
    <button type="button" onClick={onSelect ? () => onSelect(plan) : undefined} disabled={!onSelect}>
      {plan.name} {ctaLabel}
    </button>
  ),
}));
vi.mock('../components/common/Button.jsx', () => ({
  default: ({ children, onClick }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

const { default: MembershipPlansPage } = await import('./MembershipPlansPage.jsx');

const ORDER = { id: 'order_1', amount: 99900, currency: 'INR', keyId: 'rzp_test_x', planName: 'Monthly', membershipId: 'm1' };
const CHECKOUT_OK = {
  razorpay_order_id: 'order_1',
  razorpay_payment_id: 'pay_1',
  razorpay_signature: 'sig_1',
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <MembershipPlansPage />
    </MemoryRouter>
  );

const clickChoosePlan = async () => {
  const user = userEvent.setup();
  const button = await screen.findByRole('button', { name: /Monthly Choose Plan/i });
  await user.click(button);
};

beforeEach(() => {
  cleanup();
  createOrder.mockReset();
  verifyPayment.mockReset();
  getPendingCheckout.mockReset();
  cancelPendingCheckout.mockReset();
  openCheckout.mockReset();
  createOrder.mockResolvedValue(ORDER);
  getPendingCheckout.mockResolvedValue(null);
});

const activeResponse = (activated = true) => ({
  success: true,
  activated,
  payment: { id: 'p1', status: 'Captured', razorpayPaymentId: 'pay_1', amount: 99900, currency: 'INR' },
  membership: { id: 'm1', status: 'Active', startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' },
});

describe('Checkout -> /api/payments/verify', () => {
  test('a verified activation shows the activation message', async () => {
    openCheckout.mockResolvedValue({ status: 'submitted', payment: CHECKOUT_OK });
    verifyPayment.mockResolvedValue(activeResponse(true));
    renderPage();
    await clickChoosePlan();

    expect(await screen.findByText(/Payment confirmed\. Your Monthly membership is now active\./i)).toBeTruthy();
    expect(screen.getByText(/Membership Active/i)).toBeTruthy();
  });

  test('only the three ids are sent to verify', async () => {
    openCheckout.mockResolvedValue({ status: 'submitted', payment: CHECKOUT_OK });
    verifyPayment.mockResolvedValue(activeResponse(true));
    renderPage();
    await clickChoosePlan();

    await waitFor(() => expect(verifyPayment).toHaveBeenCalledTimes(1));
    const arg = verifyPayment.mock.calls[0][0];
    expect(arg).toEqual({
      razorpayOrderId: 'order_1',
      razorpayPaymentId: 'pay_1',
      razorpaySignature: 'sig_1',
    });
    expect(Object.keys(arg).sort()).toEqual(['razorpayOrderId', 'razorpayPaymentId', 'razorpaySignature']);
  });

  test('an invalid signature response never claims activation', async () => {
    openCheckout.mockResolvedValue({ status: 'submitted', payment: CHECKOUT_OK });
    const error = new Error('Payment signature could not be verified.');
    error.status = 400;
    verifyPayment.mockRejectedValue(error);
    renderPage();
    await clickChoosePlan();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/membership is now active/i)).toBeNull();
    expect(screen.queryByText(/Membership Active/i)).toBeNull();
    expect(screen.getByText(/Do not pay again/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retry confirmation/i })).toBeTruthy();
  });

  test('an uncaptured payment response never claims activation', async () => {
    openCheckout.mockResolvedValue({ status: 'submitted', payment: CHECKOUT_OK });
    const error = new Error('The payment is authorized but not captured yet.');
    error.status = 409;
    verifyPayment.mockRejectedValue(error);
    renderPage();
    await clickChoosePlan();

    expect(await screen.findByText(/not captured yet/i)).toBeTruthy();
    expect(screen.queryByText(/membership is now active/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Retry confirmation/i })).toBeTruthy();
  });

  test('a network failure keeps the payment details for retry', async () => {
    openCheckout.mockResolvedValue({ status: 'submitted', payment: CHECKOUT_OK });
    verifyPayment.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    renderPage();
    await clickChoosePlan();

    expect(await screen.findByText(/could not confirm the payment with our server/i)).toBeTruthy();
    expect(screen.queryByText(/membership is now active/i)).toBeNull();
    expect(verifyPayment).toHaveBeenCalledTimes(1);
    // A new Checkout was NOT opened: retrying must not start a second payment.
    expect(openCheckout).toHaveBeenCalledTimes(1);

    verifyPayment.mockResolvedValueOnce(activeResponse(true));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Retry confirmation/i }));

    expect(await screen.findByText(/membership is now active/i)).toBeTruthy();
    expect(verifyPayment).toHaveBeenCalledTimes(2);
    // The retry reuses the same payment ids.
    expect(verifyPayment.mock.calls[1][0]).toEqual(verifyPayment.mock.calls[0][0]);
    expect(openCheckout).toHaveBeenCalledTimes(1);
  });

  test('repeated verification is prevented while one is in flight', async () => {
    openCheckout.mockResolvedValue({ status: 'submitted', payment: CHECKOUT_OK });
    let release;
    verifyPayment.mockImplementation(
      () => new Promise((resolve) => { release = () => resolve(activeResponse(true)); })
    );
    renderPage();
    await clickChoosePlan();

    await waitFor(() => expect(verifyPayment).toHaveBeenCalledTimes(1));
    const user = userEvent.setup();
    const retry = screen.queryByRole('button', { name: /Retry confirmation/i });
    if (retry) await user.click(retry);
    // Repeated clicks on Choose Plan while the confirmation is running.
    await user.click(screen.getByRole('button', { name: /Monthly/i }));
    expect(verifyPayment).toHaveBeenCalledTimes(1);

    release();
    expect(await screen.findByText(/membership is now active/i)).toBeTruthy();
    expect(verifyPayment).toHaveBeenCalledTimes(1);
  });

  test('a dismissed Checkout verifies nothing and activates nothing', async () => {
    openCheckout.mockResolvedValue({ status: 'dismissed' });
    renderPage();
    await clickChoosePlan();

    expect(await screen.findByText(/Checkout was closed before payment/i)).toBeTruthy();
    expect(verifyPayment).not.toHaveBeenCalled();
    expect(screen.queryByText(/membership is now active/i)).toBeNull();
  });

  test('a failed Checkout verifies nothing and activates nothing', async () => {
    openCheckout.mockResolvedValue({ status: 'failed', error: { description: 'card declined' } });
    renderPage();
    await clickChoosePlan();

    expect(await screen.findByText(/Payment failed: card declined/i)).toBeTruthy();
    expect(verifyPayment).not.toHaveBeenCalled();
    expect(screen.queryByText(/membership is now active/i)).toBeNull();
  });

  test('a 200 that is not Active shows no false activation message', async () => {
    openCheckout.mockResolvedValue({ status: 'submitted', payment: CHECKOUT_OK });
    verifyPayment.mockResolvedValue({
      success: true,
      activated: false,
      payment: { id: 'p1', status: 'Captured' },
      membership: { id: 'm1', status: 'Pending' },
    });
    renderPage();
    await clickChoosePlan();

    expect(await screen.findByText(/not active yet/i)).toBeTruthy();
    expect(screen.queryByText(/membership is now active/i)).toBeNull();
    expect(screen.queryByText(/Membership Active/i)).toBeNull();
    expect(screen.getByText(/Do not pay again/i)).toBeTruthy();
  });
});

describe('Pending checkout resume and cancellation', () => {
  const PENDING = {
    membershipId: 'm1',
    status: 'Pending',
    createdAt: '2026-01-01T00:00:00.000Z',
    expiresAt: '2099-01-01T00:30:00.000Z',
    plan: { id: 'plan1', name: 'Monthly', durationInMonths: 1 },
    paymentStatus: 'Created',
    canResume: true,
    order: ORDER,
  };

  test('resume reopens the same order and never creates a second payment', async () => {
    getPendingCheckout.mockResolvedValue(PENDING);
    openCheckout.mockResolvedValue({ status: 'submitted', payment: CHECKOUT_OK });
    verifyPayment.mockResolvedValue(activeResponse(true));
    renderPage();

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Complete payment/i }));

    await waitFor(() => expect(verifyPayment).toHaveBeenCalledTimes(1));
    expect(createOrder).not.toHaveBeenCalled();
    expect(openCheckout).toHaveBeenCalledTimes(1);
    expect(openCheckout.mock.calls[0][0].order).toEqual(ORDER);
    expect(await screen.findByText(/membership is now active/i)).toBeTruthy();
    expect(screen.queryByText(/Payment Pending/i)).toBeNull();
  });

  test('cancelling a pending checkout clears the banner and keeps the user on the page', async () => {
    getPendingCheckout.mockResolvedValue(PENDING);
    cancelPendingCheckout.mockResolvedValue({ success: true, cancelled: true });
    renderPage();

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Cancel pending purchase/i }));

    await waitFor(() => expect(cancelPendingCheckout).toHaveBeenCalledWith('m1'));
    expect(await screen.findByText(/Pending checkout cancelled/i)).toBeTruthy();
    expect(screen.queryByText(/Payment Pending/i)).toBeNull();
    expect(verifyPayment).not.toHaveBeenCalled();
  });

  test('an expired checkout is reported without claiming a payment was never made', async () => {
    getPendingCheckout.mockResolvedValue(PENDING);
    cancelPendingCheckout.mockRejectedValue(
      Object.assign(new Error('expired'), { status: 410, code: 'PENDING_PURCHASE_EXPIRED' })
    );
    renderPage();

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Cancel pending purchase/i }));

    expect(
      await screen.findByText(/If you completed a payment, it will still be confirmed automatically/i)
    ).toBeTruthy();
    expect(screen.queryByText(/Payment Pending/i)).toBeNull();
  });
});
