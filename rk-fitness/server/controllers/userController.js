const User = require('../models/User');
const { publicUser } = require('./authController');

const PHONE_PATTERN = /^[+]?[0-9][0-9\s-]{7,14}$/;

const validateProfileUpdate = (body) => {
  const errors = [];
  const value = {};

  if (body.name !== undefined) {
    value.name = typeof body.name === 'string' ? body.name.trim() : '';
    if (value.name.length < 2) errors.push('Name must be at least 2 characters');
  }
  if (body.phone !== undefined) {
    value.phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    if (!PHONE_PATTERN.test(value.phone)) errors.push('Phone number is invalid');
  }
  if (Object.keys(value).length === 0) errors.push('Nothing to update');

  return { value, errors };
};

// GET /api/users/profile
const getProfile = async (req, res) => res.json({ success: true, user: publicUser(req.user) });

// PUT /api/users/profile — only name and phone are updatable.
const updateProfile = async (req, res, next) => {
  try {
    const { name, phone } = req.body;
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (name !== undefined) user.name = name;
    if (phone !== undefined) user.phone = phone;
    await user.save();

    return res.json({ success: true, user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
};

module.exports = { getProfile, updateProfile, validateProfileUpdate };
