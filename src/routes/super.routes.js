const router = require('express').Router();
const { z } = require('zod');
const { fn, col } = require('sequelize');
const { Organisation, Plan, User } = require('../models');
const { authenticate, superAdminOnly } = require('../middleware/auth');
const { ApiError, asyncHandler } = require('../middleware/error');

// Platform owner endpoints: manage all tenants.
router.use(authenticate, superAdminOnly);

router.get('/organisations', asyncHandler(async (req, res) => {
  const orgs = await Organisation.findAll({ include: [{ model: Plan, attributes: ['code', 'name', 'maxUsers'] }], order: [['createdAt', 'DESC']] });
  const counts = await User.findAll({
    attributes: ['organisationId', [fn('COUNT', col('id')), 'users']],
    where: { status: 'active' },
    group: ['organisationId'],
    raw: true,
  });
  const byOrg = Object.fromEntries(counts.map((c) => [c.organisationId, Number(c.users)]));
  res.json({ success: true, organisations: orgs.map((o) => ({ ...o.toJSON(), activeUsers: byOrg[o.id] || 0 })) });
}));

router.patch('/organisations/:id', asyncHandler(async (req, res) => {
  const data = z.object({ planCode: z.string(), status: z.enum(['active', 'suspended']) }).partial().parse(req.body);
  const org = await Organisation.findByPk(req.params.id);
  if (!org) throw new ApiError(404, 'Organisation not found');
  if (data.planCode) {
    const plan = await Plan.findOne({ where: { code: data.planCode } });
    if (!plan) throw new ApiError(400, 'Unknown plan');
    org.planId = plan.id;
  }
  if (data.status) org.status = data.status;
  await org.save();
  res.json({ success: true, organisation: org });
}));

router.get('/plans', asyncHandler(async (req, res) => res.json({ success: true, plans: await Plan.findAll() })));

module.exports = router;
