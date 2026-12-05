const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

const dbPath = require.resolve('../config/db');
let querySql;
const fakeDb = {
  query(sql, callback) {
    querySql = sql;
    callback(null, [
      { scholar_id: 'S1', submitted_at: '2026-12-01T00:00:00.000Z' },
      { scholar_id: 'S2', submitted_at: '2026-12-02T00:00:00.000Z' },
    ]);
  },
};
const fakeDbModule = new Module(dbPath, module);
fakeDbModule.filename = dbPath;
fakeDbModule.loaded = true;
fakeDbModule.exports = fakeDb;
require.cache[dbPath] = fakeDbModule;

const adminController = require('../controllers/adminController');
delete require.cache[dbPath];

test('analytics grade submissions returns only fields needed to mark requirements submitted', async () => {
  let responseBody;
  await new Promise((resolve) => {
    adminController.getAnalyticsGradeSubmissions({}, {
      status() { return this; },
      json(body) {
        responseBody = body;
        resolve();
      },
    });
  });

  assert.match(querySql, /FROM grades/);
  assert.deepEqual(responseBody, [
    { scholar_id: 'S1', submission_type: 'grades', submitted_at: '2026-12-01T00:00:00.000Z' },
    { scholar_id: 'S2', submission_type: 'grades', submitted_at: '2026-12-02T00:00:00.000Z' },
  ]);
});
