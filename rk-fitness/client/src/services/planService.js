import api, { getApiErrorMessage } from './api.js';

export const getPlans = async () => {
  try {
    const { data } = await api.get('/plans');
    return data.plans || [];
  } catch (error) {
    throw new Error(getApiErrorMessage(error, 'Could not load membership plans.'));
  }
};

export const getPlan = async (id) => {
  try {
    const { data } = await api.get(`/plans/${id}`);
    return data.plan;
  } catch (error) {
    throw new Error(getApiErrorMessage(error, 'Could not load this plan.'));
  }
};
