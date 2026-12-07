const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const db = require('../config/db');
const { logPrivacyAccess } = require('./privacyAccess');

const normalizeRole = (role) => {
    if (typeof role !== 'string') return role;
    const normalized = role.toLowerCase().trim();
    return normalized === 'staff' ? 'officer' : normalized;
};
const jwtSecret = process.env.JWT_SECRET;
let revocationTablePromise;

const ensureRevocationTable = () => {
    if (!revocationTablePromise) {
        revocationTablePromise = new Promise((resolve, reject) => {
            db.query(`
                CREATE TABLE IF NOT EXISTS auth_token_revocations (
                    token_id CHAR(64) NOT NULL PRIMARY KEY,
                    expires_at BIGINT UNSIGNED NOT NULL,
                    INDEX idx_auth_token_revocations_expiry (expires_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            `, (error) => error ? reject(error) : resolve());
        }).catch((error) => {
            revocationTablePromise = null;
            throw error;
        });
    }
    return revocationTablePromise;
};

const query = (sql, values) => new Promise((resolve, reject) => {
    db.query(sql, values, (error, rows) => error ? reject(error) : resolve(rows));
});

const tokenId = (token) => crypto.createHash('sha256').update(token).digest('hex');

const verifyToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

    if (!token) return res.status(401).json({ message: 'No token provided' });
    if (!jwtSecret) {
        console.error('JWT_SECRET is not configured; refusing to authenticate requests.');
        return res.status(503).json({ message: 'Authentication service is not configured' });
    }
    res.setHeader('Cache-Control', 'no-store, private');

    jwt.verify(token, jwtSecret, (err, decoded) => {
        if (
            err ||
            !decoded ||
            typeof decoded !== 'object' ||
            !decoded.id ||
            !Number.isFinite(decoded.exp) ||
            decoded.purpose !== undefined ||
            (decoded.token_use !== undefined && decoded.token_use !== 'access')
        ) {
            return res.status(401).json({ message: 'Invalid or expired token' });
        }

        ensureRevocationTable()
            .then(() => query(
                'SELECT token_id FROM auth_token_revocations WHERE token_id = ? AND expires_at > UNIX_TIMESTAMP() LIMIT 1',
                [tokenId(token)]
            ))
            .then((revokedRows) => {
                if (revokedRows.length) {
                    res.status(401).json({ message: 'Session has been logged out' });
                    return null;
                }
                return query(
                    'SELECT id, role, scholar_id, status, must_change_password, full_name, email, year_level FROM users WHERE id = ? LIMIT 1',
                    [decoded.id]
                );
            })
            .then((rows) => {
                if (rows === null) return;
                if (!rows.length) {
                    res.status(401).json({ message: 'Authenticated user no longer exists' });
                    return;
                }
                if (String(rows[0].status || '').toLowerCase() === 'archived') {
                    res.status(401).json({ message: 'This account has been archived.' });
                    return;
                }

                req.authToken = token;
                req.authTokenExpiresAt = decoded.exp;
                req.user = {
                    ...decoded,
                    id: rows[0].id,
                    role: normalizeRole(rows[0].role),
                    scholar_id: rows[0].scholar_id,
                    must_change_password: Number(rows[0].must_change_password) === 1,
                    name: rows[0].full_name,
                    email: rows[0].email,
                    year_level: rows[0].year_level,
                };
                next();
            })
            .catch((userError) => {
                console.error('Failed to verify authenticated session:', userError);
                res.status(500).json({ message: 'Unable to verify authenticated session' });
            });
    });
};

const revokeToken = async (req) => {
    if (!req.authToken || !Number.isFinite(req.authTokenExpiresAt)) {
        throw new Error('A verified token is required to revoke a session');
    }
    await ensureRevocationTable();
    await query('DELETE FROM auth_token_revocations WHERE expires_at <= UNIX_TIMESTAMP()', []);
    await query(
        'INSERT INTO auth_token_revocations (token_id, expires_at) VALUES (?, ?)',
        [tokenId(req.authToken), req.authTokenExpiresAt]
    );
};

const requireRole = (roles, audit) => async (req, res, next) => {
    const allowedRoles = roles.map(normalizeRole);
    const allowed = Boolean(req.user && allowedRoles.includes(req.user.role));
    const auditAccess = async (status) => {
        if (!audit || (status === 'allowed' && audit.logAllowed === false)) return;
        await logPrivacyAccess(req, {
            action: status === 'denied' ? 'DENIED_ACCESS' : audit.action,
            resourceType: audit.resourceType,
            resourceId: audit.getResourceId
                ? audit.getResourceId(req)
                : req.params?.id || req.params?.scholar_id || req.params?.scholarId || null,
            status,
        });
    };

    try {
        await auditAccess(allowed ? 'allowed' : 'denied');
    } catch (auditError) {
        console.error('Failed to log protected access:', auditError);
        return res.status(500).json({ message: 'Unable to verify and log protected access' });
    }

    if (!allowed) {
        return res.status(403).json({ message: 'Access denied: insufficient role' });
    }
    next();
};

module.exports = { verifyToken, requireRole, revokeToken, normalizeRole };