const { AuditLog } = require('../models');

// Fire-and-forget audit entry; never blocks or fails the request.
function audit(req, action, entity, entityId, meta) {
  if (!req.orgId) return;
  AuditLog.create({ organisationId: req.orgId, actorId: req.user.id, action, entity, entityId, meta }).catch((e) =>
    console.error('audit failed', e.message)
  );
}

module.exports = { audit };
