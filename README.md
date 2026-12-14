# TenantKit — Multi-Tenant SaaS Backend (Node.js + MySQL)

A production-style backend starter for B2B SaaS products: many organisations share one database, each sees only its own data, access is controlled by role-based permissions, and subscription plans limit users and unlock features.

![CI](https://img.shields.io/badge/tests-13%20passing-brightgreen) ![Node](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white) ![Express](https://img.shields.io/badge/Express-000?logo=express) ![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white) ![Sequelize](https://img.shields.io/badge/Sequelize-52B0E7?logo=sequelize&logoColor=white)

## Features

- **Self-serve signup** — creates the organisation, default roles (Owner / Admin / Member) and the owner account in **one DB transaction**
- **Tenant isolation** — every tenant table has `organisation_id`; the tenant is taken from the authenticated user's DB row, never from client input, and every query filters on it
- **RBAC** — fine-grained permissions (`users.create`, `contacts.delete`, …) grouped into roles; `authorize()` middleware per route
- **Custom roles** per organisation (paid-plan feature); system roles are protected
- **Subscription plans** — Free / Pro / Enterprise with max-user limits and feature flags (`requireFeature('audit')` returns `402` when not in plan)
- **Audit log** of user, role, contact and org changes
- **Super-admin (platform) API** — list tenants with usage, change plans, suspend organisations
- **Sample business module** — Contacts (mini CRM) with search, stage filter and pagination
- **Tested** — 13 Jest + Supertest integration tests covering isolation, RBAC, plan limits and suspension; run on in-memory SQLite in CI (GitHub Actions)

## Architecture

```mermaid
erDiagram
    PLAN ||--o{ ORGANISATION : subscribes
    ORGANISATION ||--o{ USER : has
    ORGANISATION ||--o{ ROLE : defines
    ORGANISATION ||--o{ CONTACT : owns
    ORGANISATION ||--o{ AUDIT_LOG : records
    USER }o--o{ ROLE : user_roles
    ROLE }o--o{ PERMISSION : role_permissions
    USER ||--o{ CONTACT : "owner of"
```

Request flow:

```
JWT ─► authenticate (user + org + plan + permissions) ─► tenantOnly ─► requireFeature(plan) ─► authorize(permission) ─► handler (WHERE organisation_id = req.orgId)
```

**Why shared-database multi-tenancy?** One schema is simple to migrate and cheap to run for many small tenants. The trade-off is that isolation lives in application code, so it is centralised in middleware and covered by tests that try cross-tenant reads, writes and role assignment.

## Tech stack

Node.js 18+, Express 4, Sequelize 6, MySQL 8, JWT, bcryptjs, Zod, Helmet, Jest, Supertest.

## Getting started

```bash
cp .env.example .env              # set DB_* and JWT_SECRET
mysql -u root -e "CREATE DATABASE tenantkit"
npm install
npm run db:setup                  # tables + plans + permissions + super admin
npm run dev                       # http://localhost:5002
npm test                          # runs on in-memory SQLite, no MySQL needed
```

Quick try with curl:

```bash
curl -X POST localhost:5002/api/auth/signup -H "Content-Type: application/json" \
  -d '{"organisationName":"Acme Corp","name":"Asha","email":"asha@acme.dev","password":"password1"}'
# use the returned token:
curl localhost:5002/api/auth/me -H "Authorization: Bearer <token>"
```

## API reference

| Method | Endpoint | Permission / guard |
|---|---|---|
| POST | `/api/auth/signup` | Public — create organisation + owner |
| POST | `/api/auth/login` | Public |
| GET | `/api/auth/me` | Authenticated — user, org, plan, roles, permissions |
| GET | `/api/organisation` | Tenant user — org, plan, usage |
| PATCH | `/api/organisation` | `org.manage` |
| GET | `/api/organisation/plans` | Tenant user |
| GET | `/api/organisation/audit-logs` | `audit.read` + plan feature `audit` |
| GET | `/api/users?q=&status=` | `users.read` |
| POST | `/api/users` | `users.create` + plan user limit |
| PATCH | `/api/users/:id` | `users.update` (name, status, roles) |
| GET | `/api/roles` | `roles.read` |
| GET | `/api/roles/permissions` | `roles.read` |
| POST / PUT | `/api/roles`, `/api/roles/:id` | `roles.manage` + plan feature `custom_roles` |
| DELETE | `/api/roles/:id` | `roles.manage` (not system roles, not if assigned) |
| GET | `/api/contacts?q=&stage=&page=&limit=` | `contacts.read` |
| GET | `/api/contacts/:id` | `contacts.read` |
| POST / PATCH | `/api/contacts`, `/api/contacts/:id` | `contacts.write` |
| DELETE | `/api/contacts/:id` | `contacts.delete` |
| GET | `/api/super/organisations` | Super admin |
| PATCH | `/api/super/organisations/:id` | Super admin — `{ planCode, status }` |
| GET | `/api/super/plans` | Super admin |

Status codes: `401` not logged in · `403` missing permission or suspended org · `402` plan limit / feature not in plan · `404` not found or belongs to another tenant · `409` conflict.

## Project structure

```
src/
├── config/database.js     # MySQL (SQLite for tests)
├── constants.js           # permissions, default roles, plans
├── models/index.js        # Sequelize models + associations
├── middleware/            # authenticate, authorize, requireFeature, errors
├── routes/                # auth, organisation, users, roles, contacts, super
├── services/              # bootstrap (seed), audit
└── scripts/setup.js
tests/api.test.js
```

## What I'd add next

- Sequelize migrations instead of `sync()`
- Refresh tokens and email invitations
- Per-tenant rate limiting and Redis caching of permissions
- Swagger / OpenAPI docs

## License

MIT
