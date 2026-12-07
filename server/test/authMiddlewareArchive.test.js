const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

process.env.JWT_SECRET = 'test-secret-not-for-production';
const middlewarePath = require.resolve('../middleware/authMiddleware');
let userStatus = 'active';
let userRole = 'admin';
let mustChangePassword = 0;
let revokedTokenIds = new Set();
const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
  if (parent?.filename === middlewarePath && request === 'jsonwebtoken') {
    return {
      verify: (token, secret, callback) => token === 'expired-token'
        ? callback(new Error('expired'))
        : callback(null, {
          id: 8,
          role: 'admin',
          exp: 2_000_000_000,
          ...(token === 'reset-token' ? { purpose: 'password_reset' } : {}),
        }),
    };
  }
  if (parent?.filename === middlewarePath && request === '../config/db') {
    return {
      query(sql, values, callback) {
        if (typeof values === 'function') {
          callback = values;
          values = [];
        }
        if (/CREATE TABLE IF NOT EXISTS auth_token_revocations/.test(sql)) {
          queueMicrotask(() => callback(null));
        } else if (/SELECT token_id FROM auth_token_revocations/.test(sql)) {
          queueMicrotask(() => callback(null, revokedTokenIds.has(values[0]) ? [{ token_id: values[0] }] : []));
        } else if (/SELECT id, role, scholar_id, status, must_change_password/.test(sql)) {
          queueMicrotask(() => callback(null, [{
            id: 8,
            role: userRole,
            scholar_id: 'ADM-2026-0001',
            status: userStatus,
            must_change_password: mustChangePassword,
            full_name: 'Admin User',
            email: 'admin@example.test',
            year_level: null,
          }]));
        } else if (/DELETE FROM auth_token_revocations/.test(sql)) {
          queueMicrotask(() => callback(null, { affectedRows: 0 }));
        } else if (/INSERT INTO auth_token_revocations/.test(sql)) {
          revokedTokenIds.add(values[0]);
          queueMicrotask(() => callback(null, { affectedRows: 1 }));
        } else {
          throw new Error(`Unexpected authentication query: ${sql}`);
        }
      },
    };
  }
  if (parent?.filename === middlewarePath && request === './privacyAccess') {
    return { logPrivacyAccess: async () => {} };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { verifyToken, revokeToken } = require('../middleware/authMiddleware');
Module._load = originalLoad;

const invoke = (token = 'test-token') => new Promise((resolve) => {
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = {
    statusCode: 200,
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      resolve({ statusCode: this.statusCode, payload, req });
    },
  };
  verifyToken(req, res, () => resolve({ statusCode: 200, req }));
});

test('archived account tokens are rejected by authentication middleware', async () => {
  userStatus = 'archived';
  const response = await invoke();

  assert.equal(response.statusCode, 401);
  assert.match(response.payload.message, /account has been archived/i);
});

test('active account tokens continue to authenticate', async () => {
  userStatus = 'active';
  userRole = 'admin';
  mustChangePassword = 0;
  const response = await invoke();

  assert.equal(response.statusCode, 200);
  assert.equal(response.req.user.role, 'admin');
  assert.equal(response.req.user.scholar_id, 'ADM-2026-0001');
  assert.equal(response.req.user.must_change_password, false);
  assert.equal(response.req.user.email, 'admin@example.test');
});

test('a string zero does not require account setup', async () => {
  userStatus = 'active';
  mustChangePassword = '0';
  const response = await invoke();

  assert.equal(response.statusCode, 200);
  assert.equal(response.req.user.must_change_password, false);
});

test('database role replaces the role claim in an existing token', async () => {
  userStatus = 'active';
  userRole = 'scholar';
  const response = await invoke();

  assert.equal(response.statusCode, 200);
  assert.equal(response.req.user.role, 'scholar');
});

test('expired tokens are rejected', async () => {
  const response = await invoke('expired-token');

  assert.equal(response.statusCode, 401);
  assert.match(response.payload.message, /invalid or expired/i);
});

test('password reset tokens cannot authenticate protected routes', async () => {
  const response = await invoke('reset-token');

  assert.equal(response.statusCode, 401);
  assert.match(response.payload.message, /invalid or expired/i);
});

test('revoked tokens are rejected by authentication middleware', async () => {
  userStatus = 'active';
  userRole = 'admin';
  const authenticated = await invoke();
  await revokeToken(authenticated.req);
  assert.ok([...revokedTokenIds].every((id) => id !== 'test-token'));

  const response = await invoke();
  assert.equal(response.statusCode, 401);
  assert.match(response.payload.message, /logged out/i);
});
