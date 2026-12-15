// One-time administrator provisioning for a real deployment database (e.g. Atlas).
// Run explicitly from rk-fitness/server: npm run seed:admin
// Vercel never executes this: serverless startup does not seed admins, so ADMIN_PASSWORD
// does not belong in the Vercel environment.
const dotenv = require('dotenv');

dotenv.config();

const { connectDB, disconnectDB } = require('../config/db');
const { seedAdmin } = require('../utils/seedAdmin');

const REQUIRED = ['MONGO_URI', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'];

(async () => {
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    console.error(`Admin provisioning failed: missing required environment variables: ${missing.join(', ')}`);
    process.exitCode = 1;
    return;
  }

  try {
    await connectDB();
    const result = await seedAdmin();
    console.log(
      result.created
        ? `Admin account created for ${result.email}`
        : `Admin account already exists for ${result.email}; nothing was changed`
    );
  } catch (error) {
    // seedAdmin and Mongo errors never embed the password, a hash or the connection string.
    console.error(`Admin provisioning failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    // Always release the connection, even when provisioning failed.
    await disconnectDB().catch(() => {});
  }
})();
