import { afterEach, describe, expect, it, vi } from 'vitest';
import api from './api.js';
import { confirmDemoPayment, failDemoPayment } from './paymentService.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Demo payment service', () => {
  it('confirmation sends only the synthetic order id', async () => {
    const response = {
      data: { success: true, provider: 'DEMO', simulated: true, activated: true },
    };
    const post = vi.spyOn(api, 'post').mockResolvedValueOnce(response);

    await expect(confirmDemoPayment('demo_order_abc123')).resolves.toBe(response.data);
    expect(post).toHaveBeenCalledWith('/payments/demo/confirm', {
      orderId: 'demo_order_abc123',
    });
    expect(Object.keys(post.mock.calls[0][1])).toEqual(['orderId']);
  });

  it('failure simulation sends only the synthetic order id', async () => {
    const response = {
      data: { success: true, provider: 'DEMO', simulated: true, failed: true },
    };
    const post = vi.spyOn(api, 'post').mockResolvedValueOnce(response);

    await expect(failDemoPayment('demo_order_abc123')).resolves.toBe(response.data);
    expect(post).toHaveBeenCalledWith('/payments/demo/fail', {
      orderId: 'demo_order_abc123',
    });
  });

  it('surfaces the server message and status without inventing a result', async () => {
    const rejected = {
      response: {
        status: 409,
        data: { success: false, message: 'This simulated Demo payment failed and cannot be confirmed' },
      },
    };
    vi.spyOn(api, 'post').mockRejectedValueOnce(rejected);

    await expect(confirmDemoPayment('demo_order_abc123')).rejects.toMatchObject({
      message: 'This simulated Demo payment failed and cannot be confirmed',
      status: 409,
    });
  });
});
