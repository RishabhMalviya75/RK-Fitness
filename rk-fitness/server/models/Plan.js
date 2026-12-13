const mongoose = require('mongoose');

const planSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Plan name is required'], trim: true },
    durationInMonths: {
      type: Number,
      required: [true, 'Duration is required'],
      min: [1, 'Duration must be at least 1 month'],
    },
    price: { type: Number, required: [true, 'Price is required'], min: [0, 'Price cannot be negative'] },
    description: { type: String, required: [true, 'Description is required'], trim: true },
    benefits: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    isRecommended: { type: Boolean, default: false },
  },
  { timestamps: true }
);

planSchema.index({ name: 1 }, { unique: true });
planSchema.index({ isActive: 1, durationInMonths: 1 });

module.exports = mongoose.model('Plan', planSchema);
