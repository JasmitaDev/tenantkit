const router = require('express').Router();
const { z } = require('zod');
const { Role, Permission } = require('../models');
const { authenticate, authorize, requireFeature, tenantOnly } = require('../middleware/auth');
const { ApiError, asyncHandler } = require('../middleware/error');
const { audit } = require('../services/audit');

router.use(authenticate, tenantOnly);

const includePerms = [{ model: Permission, attributes: ['key'], through: { attributes: [] } }];
const shape = (r) => ({ id: r.id, name: r.name, isSystem: r.isSystem, permissions: r.Permissions.map((p) => p.key) });

const loadPermissions = async (keys) => {
  const perms = await Permission.findAll({ where: { key: keys } });
  if (perms.length !== keys.length) throw new ApiError(400, 'Unknown permission key(s)');
  return perms;
};

router.get('/permissions', authorize('roles.read'), asyncHandler(async (req, res) => {
  res.json({ success: true, permissions: await Permission.findAll({ attributes: ['key', 'description'], order: [['key', 'ASC']] }) });
}));

router.get('/', authorize('roles.read'), asyncHandler(async (req, res) => {
  const roles = await Role.findAll({ where: { organisationId: req.orgId }, include: includePerms, order: [['id', 'ASC']] });
  res.json({ success: true, roles: roles.map(shape) });
}));

const roleSchema = z.object({ name: z.string().min(2).max(60), permissions: z.array(z.string()).min(1) });

// Custom roles are a paid-plan feature
router.post('/', authorize('roles.manage'), requireFeature('custom_roles'), asyncHandler(async (req, res) => {
  const data = roleSchema.parse(req.body);
  const perms = await loadPermissions(data.permissions);
  const role = await Role.create({ name: data.name, organisationId: req.orgId });
  await role.setPermissions(perms);
  await role.reload({ include: includePerms });
  audit(req, 'role.create', 'Role', role.id, data);
  res.status(201).json({ success: true, role: shape(role) });
}));

router.put('/:id', authorize('roles.manage'), requireFeature('custom_roles'), asyncHandler(async (req, res) => {
  const data = roleSchema.parse(req.body);
  const role = await Role.findOne({ where: { id: req.params.id, organisationId: req.orgId } });
  if (!role) throw new ApiError(404, 'Role not found');
  if (role.isSystem) throw new ApiError(400, 'System roles cannot be edited');
  await role.update({ name: data.name });
  await role.setPermissions(await loadPermissions(data.permissions));
  await role.reload({ include: includePerms });
  audit(req, 'role.update', 'Role', role.id, data);
  res.json({ success: true, role: shape(role) });
}));

router.delete('/:id', authorize('roles.manage'), asyncHandler(async (req, res) => {
  const role = await Role.findOne({ where: { id: req.params.id, organisationId: req.orgId } });
  if (!role) throw new ApiError(404, 'Role not found');
  if (role.isSystem) throw new ApiError(400, 'System roles cannot be deleted');
  if (await role.countUsers()) throw new ApiError(409, 'Role is assigned to users. Reassign them first.');
  await role.destroy();
  audit(req, 'role.delete', 'Role', role.id, { name: role.name });
  res.json({ success: true });
}));

module.exports = router;
