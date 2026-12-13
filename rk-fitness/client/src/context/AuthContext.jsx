import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../services/api.js';
import { fetchMeRequest, loginRequest, registerRequest } from '../services/authService.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);

  const logout = useCallback(() => {
    clearStoredToken();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => logout());
  }, [logout]);

  // Rehydrate from the stored token on every load, so a refresh keeps the session.
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      if (!getStoredToken()) {
        if (!cancelled) setInitializing(false);
        return;
      }
      try {
        const data = await fetchMeRequest();
        if (!cancelled) setUser(data.user);
      } catch {
        if (!cancelled) clearStoredToken();
      } finally {
        if (!cancelled) setInitializing(false);
      }
    };
    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async ({ email, password, rememberMe = false }) => {
    const data = await loginRequest({ email, password });
    setStoredToken(data.token, rememberMe);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await registerRequest(payload);
    setStoredToken(data.token, true);
    setUser(data.user);
    return data.user;
  }, []);

  // Additive state sync only: re-fetch the existing authenticated user after a
  // profile update. Token storage, login, registration, logout, hydration and the
  // 401 interceptor remain unchanged.
  const refreshUser = useCallback(async () => {
    const data = await fetchMeRequest();
    setUser(data.user);
    return data.user;
  }, []);

  const value = useMemo(
    () => ({
      user,
      initializing,
      login,
      register,
      logout,
      refreshUser,
      isAuthenticated: !!user,
    }),
    [user, initializing, login, register, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside an AuthProvider');
  return ctx;
}

export default AuthContext;
