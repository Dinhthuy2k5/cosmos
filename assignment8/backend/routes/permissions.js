const express = require('express');
const Permission = require('../models/Permission');
const { authenticate, requirePermission } = require('../middleware/auth');
const { detail, fail } = require('../utils/http');

const router = express.Router();
router.use(authenticate);

router.get('/', requirePermission('permissions:read'), async (req, res) => {
  const details = [];
  for (const key of Object.keys(req.query)) {
    if (key !== 'resource') {
      details.push(detail(key, 'UNKNOWN_PARAMETER', `Tham số '${key}' không được hỗ trợ.`));
    }
  }

  const { resource } = req.query;
  if (resource !== undefined && (typeof resource !== 'string' || !resource.trim())) {
    details.push(detail('resource', 'INVALID_VALUE', 'resource phải là chuỗi không rỗng.'));
  }
  if (details.length) {
    return fail(res, 400, 'INVALID_QUERY_PARAMETER', 'Tham số truy vấn không hợp lệ.', details);
  }

  const filter = resource === undefined ? {} : { resource: resource.trim() };
  const permissions = await Permission.find(filter).sort({ resource: 1, code: 1 }).select('code resource action description -_id');
  return res.status(200).json({
    data: permissions,
    meta: { totalItems: permissions.length },
  });
});

module.exports = router;
