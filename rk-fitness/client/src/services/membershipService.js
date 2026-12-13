import api, { getApiErrorMessage } from './api.js';

export const purchaseMembership = async (planId) => {
  try {
    const { data } = await api.post('/memberships/purchase', { planId });
    return data.membership;
  } catch (error) {
    throw new Error(getApiErrorMessage(error, 'Could not start this purchase.'));
  }
};

export const getMyMembership = async () => {
  try {
    const { data } = await api.get('/memberships/my-membership');
    return data.membership;
  } catch (error) {
    throw new Error(getApiErrorMessage(error, 'Could not load your membership.'));
  }
};

export const getMembershipHistory = async () => {
  try {
    const { data } = await api.get('/memberships/history');
    return data.memberships || [];
  } catch (error) {
    throw new Error(getApiErrorMessage(error, 'Could not load your membership history.'));
  }
};
