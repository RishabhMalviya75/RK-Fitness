const bcrypt = require('bcryptjs');
const User = require('../models/User');

const seedAdmin = async () => {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set to seed an admin account');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters');
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    return { email: normalizedEmail, created: false };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({
    name: process.env.ADMIN_NAME || 'RK Fitness Admin',
    email: normalizedEmail,
    phone: process.env.ADMIN_PHONE || '+910000000000',
    passwordHash,
    role: 'admin',
  });

  return { email: normalizedEmail, created: true };
};

module.exports = { seedAdmin };
