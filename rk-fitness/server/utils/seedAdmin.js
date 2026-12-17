const bcrypt = require('bcryptjs');
const User = require('../models/User');

const BCRYPT_COST = 12;

// Provisioning is create-only. An existing account is reported, never modified - and only
// after proving it really is an administrator, so a member account that happens to own the
// configured email can never be mistaken for a successful admin provision.
const describeExisting = (existing, email) => {
  if (existing.role !== 'admin') {
    throw new Error(
      `The account for ${email} exists but is not an administrator; refusing to modify it`
    );
  }
  return { email, created: false };
};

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
  if (existing) return describeExisting(existing, normalizedEmail);

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  try {
    await User.create({
      name: process.env.ADMIN_NAME || 'RK Fitness Admin',
      email: normalizedEmail,
      phone: process.env.ADMIN_PHONE || '+910000000000',
      passwordHash,
      role: 'admin',
    });
  } catch (error) {
    // A concurrent provisioning run won the insert (unique email index). Verify what it
    // created instead of failing on the duplicate key or overwriting it.
    if (error && error.code === 11000) {
      const winner = await User.findOne({ email: normalizedEmail });
      if (winner) return describeExisting(winner, normalizedEmail);
    }
    throw error;
  }

  return { email: normalizedEmail, created: true };
};

module.exports = { seedAdmin };
