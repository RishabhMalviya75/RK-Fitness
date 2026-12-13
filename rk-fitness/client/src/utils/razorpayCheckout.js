// Loads the Razorpay Checkout script once, on demand, and opens the modal.
// The script is injected rather than added to index.html so pages that never pay
// do not pull a third-party script or pay its network cost.

export const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
const BRAND_COLOR = '#FF6B00'; // tailwind.config.js -> theme.colors.primary

let loader = null;

export const loadCheckoutScript = () => {
  if (typeof window === 'undefined') return Promise.reject(new Error('Checkout needs a browser'));
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (loader) return loader;

  loader = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${CHECKOUT_SRC}"]`);
    const script = existing || document.createElement('script');
    script.src = CHECKOUT_SRC;
    script.async = true;
    script.addEventListener('load', () => {
      if (window.Razorpay) resolve(window.Razorpay);
      else reject(new Error('Payment window could not be loaded.'));
    });
    script.addEventListener('error', () => {
      reject(new Error('Payment window could not be loaded. Please check your connection.'));
    });
    if (!existing) document.body.appendChild(script);
  });

  // A failed load must be retryable.
  loader.catch(() => {
    loader = null;
  });

  return loader;
};

// Opens Checkout and resolves once the modal is finished, so the caller can clear
// its loading state on success, failure OR dismissal. The result is never a
// "verified" state: the payment must still be confirmed by the server.
export const openCheckout = async ({ order, prefill, onSuccess, onDismiss }) => {
  const Razorpay = await loadCheckoutScript();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const checkout = new Razorpay({
      key: order.keyId,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      name: 'RK FITNESS',
      description: order.planName,
      prefill: prefill || {},
      theme: { color: BRAND_COLOR },
      handler: (response) => {
        finish({ status: 'submitted', payment: response });
        if (onSuccess) onSuccess(response);
      },
      modal: {
        ondismiss: () => {
          finish({ status: 'dismissed' });
          if (onDismiss) onDismiss();
        },
      },
    });

    checkout.on('payment.failed', (response) => {
      finish({ status: 'failed', error: response?.error || {} });
    });

    checkout.open();
  });
};
