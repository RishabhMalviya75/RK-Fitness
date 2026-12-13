import { afterEach, describe, expect, it, vi } from 'vitest';
import api from './api.js';
import { getAdminDashboard } from './adminService.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('adminService cancellation handling', () => {
  it('propagates an aborted request unchanged so the UI can ignore it', async () => {
    const canceled = Object.assign(new Error('canceled'), {
      name: 'CanceledError',
      code: 'ERR_CANCELED',
    });
    vi.spyOn(api, 'get').mockRejectedValueOnce(canceled);

    await expect(
      getAdminDashboard({ signal: new AbortController().signal })
    ).rejects.toBe(canceled);
  });

  it('wraps genuine dashboard failures with the admin fallback message', async () => {
    vi.spyOn(api, 'get').mockRejectedValueOnce(new Error('boom'));

    await expect(getAdminDashboard()).rejects.toThrow(
      'Could not load admin dashboard metrics.'
    );
  });
});
