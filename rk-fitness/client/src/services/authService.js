import api, { getApiErrorMessage } from './api.js';

export const registerRequest = (payload) => api.post('/auth/register', payload).then((r) => r.data);

export const loginRequest = (payload) => api.post('/auth/login', payload).then((r) => r.data);

export const fetchMeRequest = () => api.get('/auth/me').then((r) => r.data);

export const fetchProfileRequest = () => api.get('/users/profile').then((r) => r.data);

// Resolves to the updated user object, not the full { success, user } envelope.
export const updateProfileRequest = async (payload) => {
  try {
    const { data } = await api.put('/users/profile', payload);
    return data.user;
  } catch (error) {
    const wrapped = new Error(getApiErrorMessage(error, 'Could not update your profile.'));
    wrapped.status = error.response?.status;
    throw wrapped;
  }
};
