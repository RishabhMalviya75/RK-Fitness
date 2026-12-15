import api, { getApiErrorMessage } from './api.js';

// Sends only the three ids Checkout returned. Amount, currency, plan and user are read from
// the server's own records; a client-supplied price is never trusted.
export const verifyPayment = async ({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
  try {
    const { data } = await api.post('/payments/verify', {
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature,
    });
    return data;
  } catch (error) {
    const wrapped = new Error(
      getApiErrorMessage(error, 'Payment confirmation could not be completed. Please contact support.')
    );
    wrapped.status = error.response?.status;
    throw wrapped;
  }
};

// Sends only the plan id: the server prices the order from MongoDB and refuses
// to take a live payment (503) unless it is configured for Razorpay Test Mode.
export const createOrder = async (planId) => {
  try {
    const { data } = await api.post('/payments/create-order', { planId });
    return data.order;
  } catch (error) {
    throw new Error(getApiErrorMessage(error, 'Could not start the payment. Please try again.'));
  }
};

// The caller's own unpaid checkout, if it is still inside the server's 30-minute window.
// The order details are returned so Razorpay Checkout can be reopened without a new order.
export const getPendingCheckout = async () => {
  try {
    const { data } = await api.get('/payments/pending');
    return data.pending || null;
  } catch (error) {
    throw new Error(getApiErrorMessage(error, 'Could not load your pending checkout.'));
  }
};

// Owner-only cancellation of an unpaid checkout. The Payment audit row is preserved by
// the server; this only closes the checkout intent.
export const cancelPendingCheckout = async (membershipId) => {
  try {
    const { data } = await api.post('/payments/cancel', membershipId ? { membershipId } : {});
    return data;
  } catch (error) {
    const wrapped = new Error(getApiErrorMessage(error, 'Could not cancel the pending checkout.'));
    wrapped.status = error.response?.status;
    wrapped.code = error.response?.data?.code;
    throw wrapped;
  }
};

// User-scoped and read-only. The server already caps this at 50, newest first.
export const getPaymentHistory = async () => {
  try {
    const { data } = await api.get('/payments/history');
    return data.payments || [];
  } catch (error) {
    throw new Error(getApiErrorMessage(error, 'Could not load your payment history.'));
  }
};
