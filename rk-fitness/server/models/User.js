const mongoose = require('mongoose');

const PHONE_PATTERN = /^[+]?[0-9][0-9\s-]{7,14}$/;

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true },
    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Email is invalid'],
    },
    phone: {
      type: String,
      required: [true, 'Phone is required'],
      trim: true,
      match: [PHONE_PATTERN, 'Phone number is invalid'],
    },
    passwordHash: { type: String, required: [true, 'Password hash is required'], select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    membershipActivationVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

userSchema.index({ email: 1 }, { unique: true });

module.exports = mongoose.model('User', userSchema);
