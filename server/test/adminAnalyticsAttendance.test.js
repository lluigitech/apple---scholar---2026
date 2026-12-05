const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

const dbPath = require.resolve('../config/db');
let capturedQuery;
const fakeDb = {
  query(sql, values, callback) {
    if (typeof values === 'function') callback = values;
    capturedQuery = sql;
    callback(null, []);
  },
};
const fakeDbModule = new Module(dbPath, module);
fakeDbModule.filename = dbPath;
fakeDbModule.loaded = true;
fakeDbModule.exports = fakeDb;
require.cache[dbPath] = fakeDbModule;

const staffController = require('../controllers/staffController');
delete require.cache[dbPath];

const invokeAttendanceReport = (query) => new Promise((resolve) => {
  const res = {
    status() { return this; },
    json(body) { resolve(body); },
  };
  staffController.reportDutyAttendance({ query, user: { id: 1, role: 'admin' } }, res);
});

test('admin analytics can exclude attendance for cancelled duties without changing default reports', async () => {
  const originalConsoleLog = console.log;
  console.log = () => {};
  try {
    await invokeAttendanceReport({});
    assert.doesNotMatch(capturedQuery, /d\.status.*cancelled/);

    await invokeAttendanceReport({ exclude_cancelled: 'true' });
    assert.match(capturedQuery, /COALESCE\(LOWER\(d\.status\), 'upcoming'\) <> 'cancelled'/);
  } finally {
    console.log = originalConsoleLog;
  }
});
