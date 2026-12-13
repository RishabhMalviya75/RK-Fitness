const express = require('express');
const { getProfile, updateProfile, validateProfileUpdate } = require('../controllers/userController');
const { protect } = require('../middleware/authMiddleware');
const { validateBody, sanitizeBody } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

router.get('/profile', getProfile);
router.put('/profile', sanitizeBody(['name', 'phone']), validateBody(validateProfileUpdate), updateProfile);

module.exports = router;
