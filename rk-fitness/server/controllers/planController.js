const mongoose = require('mongoose');
const Plan = require('../models/Plan');

const serializePlan = (plan) => ({
  id: plan._id.toString(),
  name: plan.name,
  durationInMonths: plan.durationInMonths,
  price: plan.price,
  description: plan.description,
  benefits: plan.benefits,
  isActive: plan.isActive,
  isRecommended: plan.isRecommended === true,
});

// Active plans only: retired plans must never be offered for a new purchase.
const listPlans = async (req, res, next) => {
  try {
    const plans = await Plan.find({ isActive: true }).sort({ durationInMonths: 1, price: 1 });
    return res.status(200).json({ success: true, count: plans.length, plans: plans.map(serializePlan) });
  } catch (error) {
    return next(error);
  }
};

const getPlan = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid plan id' });
    }

    // An inactive plan is indistinguishable from a missing one to a public client.
    const plan = await Plan.findOne({ _id: req.params.id, isActive: true });
    if (!plan) return res.status(404).json({ success: false, message: 'Plan not found' });

    return res.status(200).json({ success: true, plan: serializePlan(plan) });
  } catch (error) {
    return next(error);
  }
};

module.exports = { listPlans, getPlan, serializePlan };
