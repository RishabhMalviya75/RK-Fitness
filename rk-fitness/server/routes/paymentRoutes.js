const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { createOrder, verifyPayment, getMyPayments } = require('../controllers/paymentController');

const router = express.Router();

// Every payment endpoint is user-scoped and requires a verified token.
router.use(protect);

router.get('/history', getMyPayments);
router.post('/create-order', createOrder);
router.post('/verify', verifyPayment);

module.exports = router;
