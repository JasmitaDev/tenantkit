process.env.DB_DIALECT = 'sqlite';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.SUPER_ADMIN_EMAIL = 'super@test.dev';
process.env.SUPER_ADMIN_PASSWORD = 'super123';

const request = require('supertest');
const app = require('../src/app');
const { sequelize } = require('../src/models');
const { bootstrap } = require('../src/services/bootstrap');

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const signup = (org, email) =>
  request(app).post('/api/auth/signup').send({ organisationName: org, name: 'Owner', email, password: 'password1' });
const login = async (email, password) => (await request(app).post('/api/auth/login').send({ email, password })).body.token;

let acmeToken;
let globexToken;

beforeAll(async () => {
  await bootstrap({ force: true });
  acmeToken = (await signup('Acme Corp', 'owner@acme.dev')).body.token;
  globexToken = (await signup('Globex', 'owner@globex.dev')).body.token;
});

afterAll(() => sequelize.close());

describe('auth & signup', () => {
  test('signup creates org with owner and all permissions', async () => {
    const res = await request(app).get('/api/auth/me').set(auth(acmeToken));
    expect(res.status).toBe(200);
    expect(res.body.organisation.plan.code).toBe('free');
    expect(res.body.roles).toEqual(['Owner']);
    expect(res.body.permissions).toContain('org.manage');
  });

  test('wrong password is rejected', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'owner@acme.dev', password: 'nope' });
    expect(res.status).toBe(401);
  });

  test('duplicate email is rejected', async () => {
    const res = await signup('Other', 'owner@acme.dev');
    expect(res.status).toBe(409);
  });
});

describe('tenant isolation', () => {
  let acmeContactId;

  test('contacts are scoped to the organisation', async () => {
    const created = await request(app).post('/api/contacts').set(auth(acmeToken)).send({ name: 'Wile E', company: 'Desert Inc' });
    expect(created.status).toBe(201);
    acmeContactId = created.body.contact.id;

    const acme = await request(app).get('/api/contacts').set(auth(acmeToken));
    const globex = await request(app).get('/api/contacts').set(auth(globexToken));
    expect(acme.body.total).toBe(1);
    expect(globex.body.total).toBe(0);
  });

  test("another tenant cannot read, edit or delete the record by id", async () => {
    expect((await request(app).get(`/api/contacts/${acmeContactId}`).set(auth(globexToken))).status).toBe(404);
    expect((await request(app).patch(`/api/contacts/${acmeContactId}`).set(auth(globexToken)).send({ name: 'Hacked' })).status).toBe(404);
    expect((await request(app).delete(`/api/contacts/${acmeContactId}`).set(auth(globexToken))).status).toBe(404);
  });

  test('cannot assign a role from another organisation', async () => {
    const globexRoles = (await request(app).get('/api/roles').set(auth(globexToken))).body.roles;
    const res = await request(app).post('/api/users').set(auth(acmeToken))
      .send({ name: 'Spy', email: 'spy@acme.dev', password: 'password1', roleIds: [globexRoles[0].id] });
    expect(res.status).toBe(400);
  });
});

describe('RBAC', () => {
  let memberToken;

  beforeAll(async () => {
    const roles = (await request(app).get('/api/roles').set(auth(acmeToken))).body.roles;
    const member = roles.find((r) => r.name === 'Member');
    const res = await request(app).post('/api/users').set(auth(acmeToken))
      .send({ name: 'Mem', email: 'member@acme.dev', password: 'password1', roleIds: [member.id] });
    expect(res.status).toBe(201);
    memberToken = await login('member@acme.dev', 'password1');
  });

  test('member can create contacts but not delete them', async () => {
    const c = await request(app).post('/api/contacts').set(auth(memberToken)).send({ name: 'Road Runner' });
    expect(c.status).toBe(201);
    const del = await request(app).delete(`/api/contacts/${c.body.contact.id}`).set(auth(memberToken));
    expect(del.status).toBe(403);
  });

  test('member cannot invite users', async () => {
    const res = await request(app).post('/api/users').set(auth(memberToken))
      .send({ name: 'X', email: 'x@acme.dev', password: 'password1', roleIds: [1] });
    expect(res.status).toBe(403);
  });

  test('deactivated user loses access', async () => {
    const users = (await request(app).get('/api/users').set(auth(acmeToken))).body.users;
    const member = users.find((u) => u.email === 'member@acme.dev');
    await request(app).patch(`/api/users/${member.id}`).set(auth(acmeToken)).send({ status: 'inactive' });
    expect((await request(app).get('/api/contacts').set(auth(memberToken))).status).toBe(401);
  });
});

describe('plans & feature gating', () => {
  test('free plan: custom roles and audit log are blocked (402)', async () => {
    const role = await request(app).post('/api/roles').set(auth(acmeToken)).send({ name: 'Sales', permissions: ['contacts.read'] });
    expect(role.status).toBe(402);
    expect((await request(app).get('/api/organisation/audit-logs').set(auth(acmeToken))).status).toBe(402);
  });

  test('free plan: user limit (3) is enforced', async () => {
    const roles = (await request(app).get('/api/roles').set(auth(globexToken))).body.roles;
    const member = roles.find((r) => r.name === 'Member').id;
    const add = (n) => request(app).post('/api/users').set(auth(globexToken))
      .send({ name: `U${n}`, email: `u${n}@globex.dev`, password: 'password1', roleIds: [member] });
    expect((await add(1)).status).toBe(201);
    expect((await add(2)).status).toBe(201);
    expect((await add(3)).status).toBe(402);
  });

  test('super admin upgrades org to pro, unlocking features', async () => {
    const superToken = await login('super@test.dev', 'super123');
    const orgs = (await request(app).get('/api/super/organisations').set(auth(superToken))).body.organisations;
    const acme = orgs.find((o) => o.slug === 'acme-corp');
    const up = await request(app).patch(`/api/super/organisations/${acme.id}`).set(auth(superToken)).send({ planCode: 'pro' });
    expect(up.status).toBe(200);

    const role = await request(app).post('/api/roles').set(auth(acmeToken)).send({ name: 'Sales', permissions: ['contacts.read', 'contacts.write'] });
    expect(role.status).toBe(201);
    await new Promise((r) => setTimeout(r, 50)); // audit writes are async
    const logs = await request(app).get('/api/organisation/audit-logs').set(auth(acmeToken));
    expect(logs.status).toBe(200);
    expect(logs.body.logs.map((l) => l.action)).toContain('role.create');
  });

  test('suspended organisation is locked out; tenant users cannot reach super routes', async () => {
    expect((await request(app).get('/api/super/organisations').set(auth(acmeToken))).status).toBe(403);
    const superToken = await login('super@test.dev', 'super123');
    const orgs = (await request(app).get('/api/super/organisations').set(auth(superToken))).body.organisations;
    const globex = orgs.find((o) => o.slug === 'globex');
    await request(app).patch(`/api/super/organisations/${globex.id}`).set(auth(superToken)).send({ status: 'suspended' });
    expect((await request(app).get('/api/contacts').set(auth(globexToken))).status).toBe(403);
  });
});
