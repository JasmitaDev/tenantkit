const router = require('express').Router();
const { z } = require('zod');
const { AuditLog, User, Plan } = require('../models');
const { authenticate, authorize, requireFeature, tenantOnly } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/error');
const { audit } = require('../services/audit');

router.use(authenticate, tenantOnly);

// Current organisation, plan and usage
router.get('/', asyncHandler(async (req, res) => {
  const activeUsers = await User.count({ where: { organisationId: req.orgId, status: 'active' } });
  res.json({
    success: true,
    organisation: { id: req.org.id, name: req.org.name, slug: req.org.slug, status: req.org.status },
    plan: req.org.Plan,
    usage: { activeUsers, maxUsers: req.org.Plan.maxUsers },
  });
}));

router.patch('/', authorize('org.manage'), asyncHandler(async (req, res) => {
  const { name } = z.object({ name: z.string().min(2).max(120) }).parse(req.body);
  await req.org.update({ name });
  audit(req, 'org.update', 'Organisation', req.org.id, { name });
  res.json({ success: true, organisation: { id: req.org.id, name: req.org.name } });
}));

router.get('/plans', asyncHandler(async (req, res) => {
  res.json({ success: true, plans: await Plan.findAll({ order: [['priceMonthly', 'ASC']] }) });
}));

router.get('/audit-logs', authorize('audit.read'), requireFeature('audit'), asyncHandler(async (req, res) => {
  const where = { organisationId: req.orgId };
  if (req.query.action) where.action = req.query.action;
  const logs = await AuditLog.findAll({
    where,
    include: [{ model: User, as: 'actor', attributes: ['id', 'name', 'email'] }],
    order: [['createdAt', 'DESC']],
    limit: Math.min(200, parseInt(req.query.limit, 10) || 50),
  });
  res.json({ success: true, logs });
}));

module.exports = router;
