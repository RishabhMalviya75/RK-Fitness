import api, { getApiErrorMessage } from './api.js';

const wrapAdminError = (error, fallback) => {
  // Preserve cancellation so callers can ignore aborted requests instead of
  // surfacing them as a real dashboard/list failure.
  if (error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError') {
    return error;
  }
  const wrapped = new Error(getApiErrorMessage(error, fallback));
  wrapped.status = error.response?.status;
  return wrapped;
};

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
  );

export const getAdminDashboard = async (options = {}) => {
  try {
    const { data } = await api.get('/admin/dashboard', { signal: options.signal });
    return data;
  } catch (error) {
    throw wrapAdminError(error, 'Could not load admin dashboard metrics.');
  }
};

export const getAdminUsers = async (params = {}, options = {}) => {
  try {
    const { data } = await api.get('/admin/users', {
      params: cleanParams(params),
      signal: options.signal,
    });
    return data;
  } catch (error) {
    throw wrapAdminError(error, 'Could not load members.');
  }
};

export const getAdminMemberships = async (params = {}, options = {}) => {
  try {
    const { data } = await api.get('/admin/memberships', {
      params: cleanParams(params),
      signal: options.signal,
    });
    return data;
  } catch (error) {
    throw wrapAdminError(error, 'Could not load memberships.');
  }
};

export const getAdminPayments = async (params = {}, options = {}) => {
  try {
    const { data } = await api.get('/admin/payments', {
      params: cleanParams(params),
      signal: options.signal,
    });
    return data;
  } catch (error) {
    throw wrapAdminError(error, 'Could not load payments.');
  }
};

export const getAdminPlans = async (options = {}) => {
  try {
    const { data } = await api.get('/admin/plans', { signal: options.signal });
    return data.plans || [];
  } catch (error) {
    throw wrapAdminError(error, 'Could not load membership plans.');
  }
};

export const createAdminPlan = async (payload) => {
  try {
    const { data } = await api.post('/admin/plans', payload);
    return data.plan;
  } catch (error) {
    throw wrapAdminError(error, 'Could not create plan.');
  }
};

export const updateAdminPlan = async (id, payload) => {
  try {
    const { data } = await api.put(`/admin/plans/${id}`, payload);
    return data.plan;
  } catch (error) {
    throw wrapAdminError(error, 'Could not update plan.');
  }
};

export const updateAdminPlanStatus = async (id, isActive) => {
  try {
    const { data } = await api.patch(`/admin/plans/${id}/status`, { isActive });
    return data.plan;
  } catch (error) {
    throw wrapAdminError(error, 'Could not update plan status.');
  }
};
