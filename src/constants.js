// Single source of truth for permissions, default roles and plans.
const PERMISSIONS = {
  'users.read': 'View users',
  'users.create': 'Invite users',
  'users.update': 'Edit users and their roles',
  'roles.read': 'View roles',
  'roles.manage': 'Create, edit and delete roles',
  'contacts.read': 'View contacts',
  'contacts.write': 'Create and edit contacts',
  'contacts.delete': 'Delete contacts',
  'audit.read': 'View audit log',
  'org.manage': 'Edit organisation settings',
};

const ALL = Object.keys(PERMISSIONS);

const DEFAULT_ROLES = {
  Owner: ALL,
  Admin: ALL.filter((p) => p !== 'org.manage'),
  Member: ['users.read', 'contacts.read', 'contacts.write'],
};

const PLANS = [
  { code: 'free', name: 'Free', priceMonthly: 0, maxUsers: 3, features: ['contacts'] },
  { code: 'pro', name: 'Pro', priceMonthly: 999, maxUsers: 25, features: ['contacts', 'audit', 'custom_roles'] },
  { code: 'enterprise', name: 'Enterprise', priceMonthly: 4999, maxUsers: 1000, features: ['contacts', 'audit', 'custom_roles'] },
];

module.exports = { PERMISSIONS, DEFAULT_ROLES, PLANS };
