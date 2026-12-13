const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const {
  purchaseMembership,
  getMyMembership,
  getHistory,
} = require('../controllers/membershipController');

const router = express.Router();

// Every membership endpoint is user-scoped and requires a verified token.
router.use(protect);

router.post('/purchase', purchaseMembership);
router.get('/my-membership', getMyMembership);
router.get('/history', getHistory);

module.exports = router;
