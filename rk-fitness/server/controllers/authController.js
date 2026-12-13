const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { generateToken } = require('../utils/generateToken');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const validateRegister = (body) => {
  const errors = [];
  const value = {
    name: typeof body.name === 'string' ? body.name.trim() : '',
    email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
    phone: typeof body.phone === 'string' ? body.phone.trim() : '',
    password: typeof body.password === 'string' ? body.password : '',
    confirmPassword: typeof body.confirmPassword === 'string' ? body.confirmPassword : '',
  };

  if (value.name.length < 2) errors.push('Name must be at least 2 characters');
  if (!EMAIL_PATTERN.test(value.email)) errors.push('Email is invalid');
  if (!/^[+]?[0-9][0-9\s-]{7,14}$/.test(value.phone)) errors.push('Phone number is invalid');
  if (value.password.length < 8) errors.push('Password must be at least 8 characters');
  if (value.password !== value.confirmPassword) errors.push('Passwords do not match');

  const out = { name: value.name, email: value.email, phone: value.phone, password: value.password };
  return { value: out, errors };
};

const validateLogin = (body) => {
  const errors = [];
  const value = {
    email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
    password: typeof body.password === 'string' ? body.password : '',
  };

  if (!value.email || !value.password) errors.push('Email and password are required');
  return { value, errors };
};

const publicUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  createdAt: user.createdAt,
});

// POST /api/auth/register
const register = async (req, res, next) => {
  try {
    const { name, email, phone, password } = req.body;

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email is already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    // `role` is never taken from the request body.
    const user = await User.create({ name, email, phone, passwordHash, role: 'user' });

    return res.status(201).json({ success: true, token: generateToken(user), user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
};

// POST /api/auth/login
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    return res.json({ success: true, token: generateToken(user), user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
};

// GET /api/auth/me
const getMe = async (req, res) => res.json({ success: true, user: publicUser(req.user) });

module.exports = { register, login, getMe, validateRegister, validateLogin, publicUser, EMAIL_PATTERN };
