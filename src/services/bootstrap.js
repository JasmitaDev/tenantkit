const bcrypt = require('bcryptjs');
const { sequelize, Plan, Permission, User } = require('../models');
const { PERMISSIONS, PLANS } = require('../constants');

// Creates tables and upserts platform data (plans, permissions, super admin). Safe to run repeatedly.
async function bootstrap({ force = false } = {}) {
  await sequelize.sync({ force });

  for (const p of PLANS) {
    const [plan] = await Plan.findOrCreate({ where: { code: p.code }, defaults: p });
    await plan.update(p);
  }
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await Permission.findOrCreate({ where: { key }, defaults: { description } });
  }

  const email = process.env.SUPER_ADMIN_EMAIL;
  if (email && !(await User.findOne({ where: { email } }))) {
    await User.create({
      name: 'Platform Admin',
      email,
      passwordHash: await bcrypt.hash(process.env.SUPER_ADMIN_PASSWORD || 'super123', 10),
      isSuperAdmin: true,
    });
  }
}

module.exports = { bootstrap };
