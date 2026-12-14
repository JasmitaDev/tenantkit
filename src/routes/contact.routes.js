const router = require('express').Router();
const { z } = require('zod');
const { Op } = require('sequelize');
const { Contact, User } = require('../models');
const { authenticate, authorize, requireFeature, tenantOnly } = require('../middleware/auth');
const { ApiError, asyncHandler } = require('../middleware/error');
const { audit } = require('../services/audit');

// Example tenant-scoped business resource (a mini CRM).
router.use(authenticate, tenantOnly, requireFeature('contacts'));

const contactSchema = z.object({
  name: z.string().min(2),
  email: z.string().email().optional(),
  phone: z.string().max(20).optional(),
  company: z.string().optional(),
  stage: z.enum(['lead', 'prospect', 'customer']).optional(),
});

const find = async (req) => {
  const c = await Contact.findOne({ where: { id: req.params.id, organisationId: req.orgId } });
  if (!c) throw new ApiError(404, 'Contact not found');
  return c;
};

router.get('/', authorize('contacts.read'), asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, parseInt(req.query.limit, 10) || 20);
  const where = { organisationId: req.orgId };
  if (req.query.stage) where.stage = req.query.stage;
  if (req.query.q) {
    const like = { [Op.like]: `%${req.query.q}%` };
    where[Op.or] = [{ name: like }, { email: like }, { company: like }];
  }
  const { rows, count } = await Contact.findAndCountAll({
    where,
    include: [{ model: User, as: 'owner', attributes: ['id', 'name'] }],
    order: [['createdAt', 'DESC']],
    limit,
    offset: (page - 1) * limit,
  });
  res.json({ success: true, contacts: rows, page, pages: Math.ceil(count / limit) || 1, total: count });
}));

router.get('/:id', authorize('contacts.read'), asyncHandler(async (req, res) => {
  res.json({ success: true, contact: await find(req) });
}));

router.post('/', authorize('contacts.write'), asyncHandler(async (req, res) => {
  const data = contactSchema.parse(req.body);
  const contact = await Contact.create({ ...data, organisationId: req.orgId, ownerId: req.user.id });
  audit(req, 'contact.create', 'Contact', contact.id, { name: contact.name });
  res.status(201).json({ success: true, contact });
}));

router.patch('/:id', authorize('contacts.write'), asyncHandler(async (req, res) => {
  const contact = await find(req);
  const data = contactSchema.partial().parse(req.body);
  await contact.update(data);
  audit(req, 'contact.update', 'Contact', contact.id, data);
  res.json({ success: true, contact });
}));

router.delete('/:id', authorize('contacts.delete'), asyncHandler(async (req, res) => {
  const contact = await find(req);
  await contact.destroy();
  audit(req, 'contact.delete', 'Contact', contact.id, { name: contact.name });
  res.json({ success: true });
}));

module.exports = router;
