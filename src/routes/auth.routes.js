const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { sequelize, Organisation, Plan, Permission, Role, User } = require('../models');
const { DEFAULT_ROLES } = require('../constants');
const { authenticate } = require('../middleware/auth');
const { ApiError, asyncHandler } = require('../middleware/error');

const sign = (user) =>
  jwt.sign({ sub: user.id, org: user.organisationId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// Self-serve signup: creates organisation (Free plan) + default roles + owner, in one transaction.
router.post('/signup', asyncHandler(async (req, res) => {
  const data = z
    .object({
      organisationName: z.string().min(2).max(120),
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(8),
    })
    .parse(req.body);

  const result = await sequelize.transaction(async (t) => {
    const plan = await Plan.findOne({ where: { code: 'free' }, transaction: t });
    if (!plan) throw new ApiError(500, 'Plans not set up. Run npm run db:setup');

    let slug = slugify(data.organisationName);
    if (await Organisation.findOne({ where: { slug }, transaction: t })) slug = `${slug}-${Date.now().toString(36)}`;
    const org = await Organisation.create({ name: data.organisationName, slug, planId: plan.id }, { transaction: t });

    const perms = await Permission.findAll({ transaction: t });
    const byKey = Object.fromEntries(perms.map((p) => [p.key, p]));
    const roles = {};
    for (const [name, keys] of Object.entries(DEFAULT_ROLES)) {
      roles[name] = await Role.create({ name, isSystem: true, organisationId: org.id }, { transaction: t });
      await roles[name].setPermissions(keys.map((k) => byKey[k]), { transaction: t });
    }

    const user = await User.create(
      { name: data.name, email: data.email, passwordHash: await bcrypt.hash(data.password, 10), organisationId: org.id },
      { transaction: t }
    );
    await user.setRoles([roles.Owner], { transaction: t });
    return { org, user };
  });

  res.status(201).json({
    success: true,
    token: sign(result.user),
    organisation: { id: result.org.id, name: result.org.name, slug: result.org.slug },
  });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = z.object({ email: z.string().email(), password: z.string() }).parse(req.body);
  const user = await User.scope('withPassword').findOne({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new ApiError(401, 'Invalid email or password');
  if (user.status !== 'active') throw new ApiError(403, 'Account is inactive');
  await user.update({ lastLoginAt: new Date() });
  res.json({ success: true, token: sign(user) });
}));

router.get('/me', authenticate, (req, res) => {
  res.json({
    success: true,
    user: { id: req.user.id, name: req.user.name, email: req.user.email, isSuperAdmin: req.user.isSuperAdmin },
    organisation: req.org && {
      id: req.org.id, name: req.org.name, slug: req.org.slug,
      plan: { code: req.org.Plan.code, maxUsers: req.org.Plan.maxUsers, features: req.org.Plan.features },
    },
    roles: req.user.Roles.map((r) => r.name),
    permissions: [...req.permissions].sort(),
  });
});

module.exports = router;
