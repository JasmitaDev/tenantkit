// Creates tables and seeds plans, permissions and the super admin.
// Usage: npm run db:setup          (keeps data)
//        npm run db:setup -- --reset (drops and recreates all tables)
require('dotenv').config();
const { bootstrap } = require('../services/bootstrap');
const { sequelize } = require('../models');

(async () => {
  const force = process.argv.includes('--reset');
  await bootstrap({ force });
  console.log(`Database ready${force ? ' (reset)' : ''}. Super admin: ${process.env.SUPER_ADMIN_EMAIL}`);
  await sequelize.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
