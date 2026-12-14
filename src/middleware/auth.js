const jwt = require('jsonwebtoken');
const { User, Role, Permission, Organisation, Plan } = require('../models');
const { ApiError, asyncHandler } = require('./error');

/**
 * authenticate: verifies JWT, loads the user, their organisation (+ plan) and the
 * flattened permission set. Sets req.user, req.orgId, req.org, req.permissions.
 * The organisation always comes from the database row of the user, never from
 * a header or body, so one tenant can't read another tenant's data.
 */
const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Token missing');

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new ApiError(401, 'Token invalid or expired');
  }

  const user = await User.findByPk(payload.sub, {
    include: [
      { model: Role, include: [{ model: Permission, through: { attributes: [] } }], through: { attributes: [] } },
      { model: Organisation, include: [Plan] },
    ],
  });
  if (!user || user.status !== 'active') throw new ApiError(401, 'User inactive or not found');

  if (!user.isSuperAdmin) {
    if (!user.Organisation) throw new ApiError(403, 'User has no organisation');
    if (user.Organisation.status !== 'active') throw new ApiError(403, 'Organisation is suspended');
  }

  req.user = user;
  req.org = user.Organisation || null;
  req.orgId = user.organisationId || null;
  req.permissions = new Set(user.Roles.flatMap((r) => r.Permissions.map((p) => p.key)));
  next();
});

// authorize('users.create', ...) - user needs ALL listed permissions
const authorize = (...perms) => (req, res, next) => {
  const missing = perms.filter((p) => !req.permissions.has(p));
  if (missing.length) return next(new ApiError(403, `Missing permission: ${missing.join(', ')}`));
  next();
};

// requireFeature('audit') - organisation's plan must include the feature
const requireFeature = (feature) => (req, res, next) => {
  const features = req.org?.Plan?.features || [];
  if (!features.includes(feature)) {
    return next(new ApiError(402, `Your plan does not include "${feature}". Upgrade to use it.`));
  }
  next();
};

const superAdminOnly = (req, res, next) =>
  req.user?.isSuperAdmin ? next() : next(new ApiError(403, 'Super admin only'));

// Tenant routes are for organisation users, not the platform admin
const tenantOnly = (req, res, next) => (req.orgId ? next() : next(new ApiError(403, 'Organisation users only')));

module.exports = { authenticate, authorize, requireFeature, superAdminOnly, tenantOnly };
