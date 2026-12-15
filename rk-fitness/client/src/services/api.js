import axios from 'axios';

const TOKEN_KEY = 'rkf_token';
const PERSIST_KEY = 'rkf_persist';

const DEV_API_URL = 'http://localhost:5000/api';

// One place that decides the API base URL. A production build must never fall back to
// localhost silently: if VITE_API_URL is missing there, the app fails loudly instead of
// sending real traffic to a machine that is not running. The localhost fallback stays for
// development only. Exported so the three cases can be tested without a real build.
export const resolveApiBaseUrl = (env = import.meta.env) => {
  const configured = env && env.VITE_API_URL;
  if (configured) return configured;
  if (env && env.PROD) {
    throw new Error(
      'VITE_API_URL must be configured for production builds: set it to the deployed backend URL including /api'
    );
  }
  return DEV_API_URL;
};

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  withCredentials: true,
});

// "Remember Me" on -> localStorage (survives browser restart); off -> sessionStorage (this tab only).
export const getStoredToken = () =>
  localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || null;

export const setStoredToken = (token, persist) => {
  clearStoredToken();
  if (!token) return;
  (persist ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  // Which store holds the token, so hydration knows how long it lives.
  localStorage.setItem(PERSIST_KEY, persist ? 'true' : 'false');
};

export const clearStoredToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(PERSIST_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
};

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let unauthorizedHandler = null;

// AuthContext registers here so a rejected/expired token clears state app-wide.
export const setUnauthorizedHandler = (fn) => {
  unauthorizedHandler = fn;
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/register');
    if (status === 401 && !isAuthAttempt && unauthorizedHandler) {
      unauthorizedHandler();
    }
    return Promise.reject(error);
  }
);

export const getApiErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  if (error?.response?.data?.message) return error.response.data.message;
  if (error?.code === 'ERR_NETWORK') return 'Cannot reach the server. Please check your connection.';
  return fallback;
};

export default api;
