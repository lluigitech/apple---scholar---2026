const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

const routePath = require.resolve('../routes/exportroutes');
const originalLoad = Module._load;
const passThrough = (req, res, next) => next();
const roleAuditCalls = [];
const exportController = {
  exportExcel: passThrough,
  exportPDF: passThrough,
  exportGoogleSheets: passThrough,
  getDonorScholarReport: passThrough,
  previewReport: passThrough,
};

Module._load = function (request, parent, isMain) {
  if (parent?.filename === routePath && request === '../controllers/exportcontroller') {
    return exportController;
  }
  if (parent?.filename === routePath && request === '../middleware/authMiddleware') {
    return {
      verifyToken: passThrough,
      requireRole(roles, audit) {
        const middleware = (req, res, next) => next();
        middleware.audit = audit;
        roleAuditCalls.push({ roles, audit });
        return middleware;
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

let router;
try {
  router = require('../routes/exportroutes');
} finally {
  Module._load = originalLoad;
}

const auditFor = (path) => {
  const route = router.stack
    .map((layer) => layer.route)
    .find((candidate) => candidate?.path === path);
  assert.ok(route, `Expected route ${path} to be registered`);
  return route.stack.map((layer) => layer.handle.audit).find(Boolean);
};

const previewAuditFor = (type) => {
  roleAuditCalls.length = 0;
  const route = router.stack
    .map((layer) => layer.route)
    .find((candidate) => candidate?.path === '/preview');
  assert.ok(route, 'Expected report preview route to be registered');
  route.stack[1].handle({ query: { type } }, {}, () => {});
  return roleAuditCalls[0]?.audit;
};

test('report preview endpoints are audited as views, not downloads', () => {
  assert.deepEqual(previewAuditFor('audit'), {
    action: 'VIEW_REPORT',
    resourceType: 'audit_log',
  });
  assert.deepEqual(previewAuditFor('compliance'), {
    action: 'VIEW_REPORT',
    resourceType: 'scholar_report',
  });
  assert.deepEqual(auditFor('/donor-report/:scholarId'), {
    action: 'VIEW_REPORT',
    resourceType: 'donor_report',
  });
});

test('file export endpoints remain audited as downloads', () => {
  assert.equal(auditFor('/excel').action, 'DOWNLOAD_REPORT');
  assert.equal(auditFor('/pdf').action, 'DOWNLOAD_REPORT');
});
