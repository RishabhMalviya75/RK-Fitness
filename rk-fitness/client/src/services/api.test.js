import { describe, expect, it } from 'vitest';
import api, { resolveApiBaseUrl } from './api.js';

describe('API base URL resolution', () => {
  it('development without VITE_API_URL uses localhost', () => {
    expect(resolveApiBaseUrl({ PROD: false })).toBe('http://localhost:5000/api');
  });

  it('development with VITE_API_URL uses the configured URL', () => {
    expect(resolveApiBaseUrl({ PROD: false, VITE_API_URL: 'http://127.0.0.1:9000/api' })).toBe(
      'http://127.0.0.1:9000/api'
    );
  });

  it('production with VITE_API_URL uses the configured URL', () => {
    expect(resolveApiBaseUrl({ PROD: true, VITE_API_URL: 'https://backend.example.test/api' })).toBe(
      'https://backend.example.test/api'
    );
  });

  it('production without VITE_API_URL fails clearly instead of using localhost', () => {
    expect(() => resolveApiBaseUrl({ PROD: true })).toThrow(/VITE_API_URL must be configured/);
  });

  it('the live client keeps its Axios configuration in the test environment', () => {
    // Tests run in development mode, so the fallback applies here.
    expect(api.defaults.baseURL).toBe('http://localhost:5000/api');
    expect(api.defaults.withCredentials).toBe(true);
  });
});
