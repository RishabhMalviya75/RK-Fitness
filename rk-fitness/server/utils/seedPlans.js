const DEFAULT_PLANS = [
  {
    name: 'Monthly',
    durationInMonths: 1,
    price: 999,
    description: 'Flexible month-to-month access',
    benefits: [
      'Full gym floor, strength & cardio zones',
      'Locker room & shower amenities',
      'Initial movement & equipment orientation',
      'Digital member portal access',
    ],
  },
  {
    name: 'Half Yearly',
    durationInMonths: 6,
    price: 4999,
    description: 'Consistent 6-month transformation',
    benefits: [
      'All Monthly plan benefits included',
      '2 guided personal training sessions',
      'Unlimited group conditioning classes',
      '15-day membership freeze option',
    ],
  },
  {
    name: 'Yearly',
    durationInMonths: 12,
    price: 8999,
    description: 'Best value annual membership',
    isRecommended: true,
    benefits: [
      'Unlimited 12-month all-zone club access',
      '4 personal training sessions & custom split',
      'Quarterly InBody composition & strength audit',
      'Dedicated locker & 30-day freeze privilege',
      '2 guest passes per month',
    ],
  },
];

const seedPlans = async (Plan) => {
  const results = [];

  for (const plan of DEFAULT_PLANS) {
    const { name, ...fields } = plan;

    // $set (not $setOnInsert) so an existing row is brought in line with the
    // defaults instead of silently keeping drifted prices, durations or flags.
    const result = await Plan.updateOne(
      { name },
      { $set: { ...fields, isRecommended: fields.isRecommended === true, isActive: true } },
      { upsert: true, runValidators: true }
    );

    results.push({
      name,
      inserted: result.upsertedCount === 1,
      matched: result.matchedCount,
      modified: result.modifiedCount,
    });
  }

  return results;
};

module.exports = { seedPlans, DEFAULT_PLANS };

if (require.main === module) {
  const mongoose = require('mongoose');
  require('dotenv').config();
  const { connectDB, disconnectDB } = require('../config/db');
  const Plan = require('../models/Plan');

  connectDB()
    .then(() => seedPlans(Plan))
    .then((results) => {
      results.forEach(({ name, inserted, matched, modified }) =>
        console.log(
          inserted
            ? `inserted: ${name}`
            : `updated (matched ${matched}, modified ${modified}): ${name}`
        )
      );
    })
    .catch((error) => {
      console.error('Plan seed failed:', error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectDB();
      mongoose.connection.close();
    });
}
