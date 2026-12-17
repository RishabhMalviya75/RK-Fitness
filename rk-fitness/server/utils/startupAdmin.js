// Optional admin provisioning during server startup. Render (and local `npm start`) execute
// the startup block in server.js; Vercel imports the app and never runs it.
//
// Keeping this decision separate from the Mongo connection means a missing or partial admin
// configuration can never stop or fail the HTTP server. The explicit CLI
// (`npm run seed:admin`) remains the primary provisioning path.
const { seedAdmin } = require('./seedAdmin');

const maybeSeedAdmin = async ({ env = process.env, seed = seedAdmin, log = console } = {}) => {
  const hasEmail = Boolean(env.ADMIN_EMAIL);
  const hasPassword = Boolean(env.ADMIN_PASSWORD);

  if (!hasEmail && !hasPassword) {
    log.log('Admin seeding skipped: ADMIN_EMAIL and ADMIN_PASSWORD are not set');
    return { status: 'skipped' };
  }
  if (!hasEmail || !hasPassword) {
    // Never echo the value that is present: names only.
    log.warn('Admin seeding skipped: set both ADMIN_EMAIL and ADMIN_PASSWORD, or neither');
    return { status: 'incomplete' };
  }

  const result = await seed();
  if (result.created) log.log('Admin account seeded');
  return { status: result.created ? 'created' : 'exists', ...result };
};

module.exports = { maybeSeedAdmin };
