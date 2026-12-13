const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const {
  getDashboard,
  listUsers,
  listMemberships,
  listPayments,
  listPlans,
  createPlan,
  updatePlan,
  updatePlanStatus,
} = require('../controllers/adminController');

const router = express.Router();

// Backend RBAC is the security boundary; frontend route guards are UX only.
router.use(protect, authorize('admin'));

router.get('/dashboard', getDashboard);
router.get('/users', listUsers);
router.get('/memberships', listMemberships);
router.get('/payments', listPayments);
router.get('/plans', listPlans);
router.post('/plans', createPlan);
router.put('/plans/:id', updatePlan);
router.patch('/plans/:id/status', updatePlanStatus);

module.exports = router;
