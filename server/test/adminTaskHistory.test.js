const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

const dbPath = require.resolve('../config/db');
let querySql;
const fakeDb = {
  query(sql, callback) {
    querySql = sql;
    callback(null, []);
  },
};
const fakeDbModule = new Module(dbPath, module);
fakeDbModule.filename = dbPath;
fakeDbModule.loaded = true;
fakeDbModule.exports = fakeDb;
require.cache[dbPath] = fakeDbModule;

const taskController = require('../controllers/taskController');
delete require.cache[dbPath];

const invoke = (query) => new Promise((resolve) => {
  taskController.getAllTasks(
    { user: { id: 1, role: 'admin' }, query },
    { json: resolve, status() { return this; } },
  );
});

test('only administrator analytics can request inactive task history', async () => {
  await invoke({});
  assert.match(querySql, /WHERE t\.is_active = 1/);

  await invoke({ include_inactive: '1' });
  assert.doesNotMatch(querySql, /WHERE t\.is_active = 1/);
});
