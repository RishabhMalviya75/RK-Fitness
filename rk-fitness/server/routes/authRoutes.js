const express = require('express');
const { register, login, getMe, validateRegister, validateLogin } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { validateBody, sanitizeBody } = require('../middleware/validateMiddleware');
const { authLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post(
  '/register',
  authLimiter,
  sanitizeBody(['name', 'email', 'phone', 'password', 'confirmPassword']),
  validateBody(validateRegister),
  register
);

router.post('/login', authLimiter, sanitizeBody(['email', 'password']), validateBody(validateLogin), login);

router.get('/me', protect, getMe);

module.exports = router;
