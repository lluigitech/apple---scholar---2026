const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const routes = fs.readFileSync(
  path.join(__dirname, '..', 'routes', 'dutyRoutes.js'),
  'utf8'
);

test('only admins can create duties', () => {
  assert.match(routes, /const dutyCreators = \[verifyToken, requireRole\(\['admin'\]\)\]/);
  assert.match(routes, /router\.post\('\/', dutyCreators, dutyController\.createDuty\)/);
});

test('only admins and officers can list duties through the staff duty endpoint', () => {
  assert.match(routes, /const dutyReaders = \[verifyToken, requireRole\(\['admin', 'officer'\]\)\]/);
  assert.match(routes, /router\.get\('\/', dutyReaders, dutyController\.getAllDuties\)/);
});
