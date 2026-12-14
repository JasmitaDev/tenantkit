const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { Op } = require('sequelize');
const { User, Role } = require('../models');
const { authenticate, authorize, tenantOnly } = require('../middleware/auth');
const { ApiError, asyncHandler } = require('../middleware/error');
const { audit } = require('../services/audit');

router.use(authenticate, tenantOnly);

// Every lookup is filtered by organisationId = req.orgId (tenant isolation).
const findUser = async (req) => {
  const user = await User.findOne({ where: { id: req.params.id, organisationId: req.orgId }, include: Role });
  if (!user) throw new ApiError(404, 'User not found');
  return user;
};

const resolveRoles = async (req, roleIds) => {
  const roles = await Role.findAll({ where: { id: roleIds, organisationId: req.orgId } });
  if (roles.length !== roleIds.length) throw new ApiError(400, 'One or more roles are invalid');
  if (roles.some((r) => r.name === 'Owner') && !req.permissions.has('org.manage')) {
    throw new ApiError(403, 'Only an owner can grant the Owner role');
  }
  return roles;
};

router.get('/', authorize('users.read'), asyncHandler(async (req, res) => {
  const where = { organisationId: req.orgId };
  if (req.query.q) where[Op.or] = [{ name: { [Op.like]: `%${req.query.q}%` } }, { email: { [Op.like]: `%${req.query.q}%` } }];
  if (req.query.status) where.status = req.query.status;
  const users = await User.findAll({
    where,
    include: [{ model: Role, attributes: ['id', 'name'], through: { attributes: [] } }],
    order: [['createdAt', 'DESC']],
  });
  res.json({ success: true, users });
}));

router.post('/', authorize('users.create'), asyncHandler(async (req, res) => {
  const data = z
    .object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(8),
      roleIds: z.array(z.number().int()).min(1),
    })
    .parse(req.body);

  // Plan limit
  const count = await User.count({ where: { organisationId: req.orgId, status: 'active' } });
  if (count >= req.org.Plan.maxUsers) {
    throw new ApiError(402, `Your ${req.org.Plan.name} plan allows ${req.org.Plan.maxUsers} active users. Upgrade to add more.`);
  }

  const roles = await resolveRoles(req, data.roleIds);
  const user = await User.create({
    name: data.name,
    email: data.email,
    passwordHash: await bcrypt.hash(data.password, 10),
    organisationId: req.orgId,
  });
  await user.setRoles(roles);
  audit(req, 'user.create', 'User', user.id, { email: user.email, roles: roles.map((r) => r.name) });
  res.status(201).json({ success: true, user: { id: user.id, name: user.name, email: user.email, roles: roles.map((r) => r.name) } });
}));

router.patch('/:id', authorize('users.update'), asyncHandler(async (req, res) => {
  const data = z
    .object({ name: z.string().min(2), status: z.enum(['active', 'inactive']), roleIds: z.array(z.number().int()).min(1) })
    .partial()
    .parse(req.body);
  const user = await findUser(req);

  if (user.id === req.user.id && data.status === 'inactive') throw new ApiError(400, 'You cannot deactivate yourself');
  const isOwner = user.Roles.some((r) => r.name === 'Owner');
  if (isOwner && !req.permissions.has('org.manage')) throw new ApiError(403, 'Only an owner can modify another owner');

  if (data.status === 'active' && user.status !== 'active') {
    const count = await User.count({ where: { organisationId: req.orgId, status: 'active' } });
    if (count >= req.org.Plan.maxUsers) throw new ApiError(402, 'Active user limit reached for your plan');
  }

  await user.update({ name: data.name ?? user.name, status: data.status ?? user.status });
  if (data.roleIds) await user.setRoles(await resolveRoles(req, data.roleIds));
  audit(req, 'user.update', 'User', user.id, data);
  await user.reload({ include: [{ model: Role, attributes: ['id', 'name'], through: { attributes: [] } }] });
  res.json({ success: true, user });
}));

module.exports = router;
