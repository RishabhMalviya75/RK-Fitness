const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const {
  createOrder,
  verifyPayment,
  getMyPayments,
  getPendingCheckout,
  cancelPendingCheckout,
} = require('../controllers/paymentController');

const router = express.Router();

// Every payment endpoint is user-scoped and requires a verified token.
router.use(protect);

router.get('/history', getMyPayments);
router.get('/pending', getPendingCheckout);
router.post('/create-order', createOrder);
router.post('/cancel', cancelPendingCheckout);
router.post('/verify', verifyPayment);

module.exports = router;
