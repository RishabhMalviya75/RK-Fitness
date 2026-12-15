const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const {
  createOrder,
  verifyPayment,
  getMyPayments,
  getPendingCheckout,
  cancelPendingCheckout,
  confirmDemoCheckout,
  failDemoCheckout,
} = require('../controllers/paymentController');

const router = express.Router();

// Every payment endpoint is user-scoped and requires a verified token.
router.use(protect);

router.get('/history', getMyPayments);
router.get('/pending', getPendingCheckout);
router.post('/create-order', createOrder);
router.post('/cancel', cancelPendingCheckout);
router.post('/verify', verifyPayment);
router.post('/demo/confirm', confirmDemoCheckout);
router.post('/demo/fail', failDemoCheckout);

module.exports = router;
