const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const opts = { underscored: true };

// ---- Global (platform-level) tables ----
const Plan = sequelize.define('Plan', {
  code: { type: DataTypes.STRING(30), unique: true, allowNull: false },
  name: { type: DataTypes.STRING(60), allowNull: false },
  priceMonthly: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
  maxUsers: { type: DataTypes.INTEGER, allowNull: false },
  features: { type: DataTypes.JSON, allowNull: false, defaultValue: [] }, // e.g. ["contacts","audit"]
}, opts);

const Permission = sequelize.define('Permission', {
  key: { type: DataTypes.STRING(60), unique: true, allowNull: false }, // e.g. "users.create"
  description: DataTypes.STRING,
}, opts);

// ---- Tenant ----
const Organisation = sequelize.define('Organisation', {
  name: { type: DataTypes.STRING(120), allowNull: false },
  slug: { type: DataTypes.STRING(80), unique: true, allowNull: false },
  status: { type: DataTypes.ENUM('active', 'suspended'), defaultValue: 'active' },
}, opts);

// ---- Tenant-scoped tables: every row carries organisation_id ----
const User = sequelize.define('User', {
  name: { type: DataTypes.STRING(100), allowNull: false },
  email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
  passwordHash: { type: DataTypes.STRING, allowNull: false },
  isSuperAdmin: { type: DataTypes.BOOLEAN, defaultValue: false },
  status: { type: DataTypes.ENUM('active', 'inactive'), defaultValue: 'active' },
  lastLoginAt: DataTypes.DATE,
}, {
  ...opts,
  defaultScope: { attributes: { exclude: ['passwordHash'] } },
  scopes: { withPassword: { attributes: { include: ['passwordHash'] } } },
});

const Role = sequelize.define('Role', {
  name: { type: DataTypes.STRING(60), allowNull: false },
  isSystem: { type: DataTypes.BOOLEAN, defaultValue: false }, // Owner/Admin/Member can't be deleted
}, { ...opts, indexes: [{ unique: true, fields: ['organisation_id', 'name'] }] });

const Contact = sequelize.define('Contact', {
  name: { type: DataTypes.STRING(120), allowNull: false },
  email: DataTypes.STRING(150),
  phone: DataTypes.STRING(20),
  company: DataTypes.STRING(120),
  stage: { type: DataTypes.ENUM('lead', 'prospect', 'customer'), defaultValue: 'lead' },
}, { ...opts, indexes: [{ fields: ['organisation_id', 'stage'] }] });

const AuditLog = sequelize.define('AuditLog', {
  action: { type: DataTypes.STRING(60), allowNull: false }, // e.g. "user.create"
  entity: DataTypes.STRING(40),
  entityId: DataTypes.INTEGER,
  meta: DataTypes.JSON,
}, { ...opts, updatedAt: false, indexes: [{ fields: ['organisation_id', 'created_at'] }] });

// ---- Associations ----
Plan.hasMany(Organisation, { foreignKey: 'planId' });
Organisation.belongsTo(Plan, { foreignKey: 'planId' });

for (const M of [User, Role, Contact, AuditLog]) {
  Organisation.hasMany(M, { foreignKey: 'organisationId' });
  M.belongsTo(Organisation, { foreignKey: 'organisationId' }); // null only for the platform super admin
}

Role.belongsToMany(Permission, { through: 'role_permissions' });
Permission.belongsToMany(Role, { through: 'role_permissions' });
User.belongsToMany(Role, { through: 'user_roles' });
Role.belongsToMany(User, { through: 'user_roles' });

Contact.belongsTo(User, { as: 'owner', foreignKey: 'ownerId' });
AuditLog.belongsTo(User, { as: 'actor', foreignKey: 'actorId' });

module.exports = { sequelize, Plan, Permission, Organisation, User, Role, Contact, AuditLog };
