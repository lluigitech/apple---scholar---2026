const express = require('express');
const router = express.Router();
const db = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { logAuditEvent } = require('../utils/auditLogger');
const { verifyToken, revokeToken, normalizeRole } = require('../middleware/authMiddleware');
const { failedLoginLimit } = require('../middleware/failedLoginLimit');
const { sendPasswordResetEmail } = require('../utils/notifyHelpers');
const { isValidPassword, PASSWORD_REQUIREMENTS_ERROR } = require('../utils/passwordPolicy');
const authController = require('../controllers/authController');
const accountSetupController = require('../controllers/accountSetupController');

const jwtSecret = process.env.JWT_SECRET;

const requireJwtSecret = (res) => {
    if (jwtSecret) return true;
    console.error('JWT_SECRET is not configured; refusing authentication operations.');
    res.status(503).json({ message: 'Authentication service is not configured' });
    return false;
};

const calculateAge = (birthDate) => {
    if (!birthDate) return null;
    const birth = new Date(`${birthDate}T00:00:00`);
    if (Number.isNaN(birth.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const beforeBirthday = today.getMonth() < birth.getMonth()
        || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
    if (beforeBirthday) age -= 1;
    return age >= 0 && age <= 120 ? age : null;
};

console.log('[authRoutes] module loaded');

router.post('/forgot-password', (req, res) => {
    if (!requireJwtSecret(res)) return;
    const email = String(req.body?.email || '').trim().toLowerCase();
    const response = { message: 'If an account uses that email, a password reset link has been sent.' };
    if (!email) return res.json(response);

    db.query('SELECT id, scholar_id, full_name, email FROM users WHERE LOWER(email) = ? LIMIT 1', [email], (err, users) => {
        if (err || !users.length) return res.json(response);

        const resetToken = jwt.sign({ id: users[0].id, purpose: 'password_reset' }, jwtSecret, { expiresIn: '15m' });
        const portalUrl = `${(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '')}/forgot-password?token=${encodeURIComponent(resetToken)}`;
        sendPasswordResetEmail(users[0], portalUrl, (mailErr) => {
            if (mailErr) console.error('[PASSWORD RESET EMAIL ERROR]', mailErr);
        });
        return res.json(response);
    });
});

router.post('/reset-password', async (req, res) => {
    if (!requireJwtSecret(res)) return;
    const { token, new_password } = req.body || {};
    if (!token) {
        return res.status(400).json({ error: 'A valid reset token is required.' });
    }
    if (!isValidPassword(new_password)) {
        return res.status(400).json({ error: PASSWORD_REQUIREMENTS_ERROR });
    }

    try {
        const decoded = jwt.verify(token, jwtSecret);
        if (decoded.purpose !== 'password_reset') throw new Error('Invalid reset purpose');
        const hashedPassword = await bcrypt.hash(new_password, 10);
        db.query('UPDATE users SET password = ?, must_change_password = 0 WHERE id = ?', [hashedPassword, decoded.id], (err, result) => {
            if (err) return res.status(500).json({ error: 'Unable to reset password.' });
            if (!result.affectedRows) return res.status(400).json({ error: 'Reset link is invalid or expired.' });
            return res.json({ message: 'Password reset successfully.' });
        });
    } catch {
        return res.status(400).json({ error: 'Reset link is invalid or expired.' });
    }
});

// ─── LOGIN ───────────────────────────────────────────────────
router.post('/login', failedLoginLimit({ windowMs: 15 * 60 * 1000, max: 10 }), (req, res) => {
    if (!requireJwtSecret(res)) return;
    const loginId = String(req.body?.loginId || '').trim();
    const email = String(req.body?.email || '').trim();
    const password = req.body?.password;
    if (!loginId || !email || typeof password !== 'string' || !password) {
        return res.status(400).json({ message: 'Login ID, email, and password are required.' });
    }

    const sql = 'SELECT * FROM users WHERE UPPER(scholar_id) = UPPER(?) AND LOWER(email) = LOWER(?) LIMIT 1';

    db.query(sql, [loginId, email], async (err, data) => {
        try {
            if (err) {
                console.error('[LOGIN ERROR] db query failed:', err);
                return res.status(500).json({ error: "Login error in server" });
            }

            if (!Array.isArray(data) || data.length === 0) {
                req.recordFailedLoginAttempt?.();
                return res.status(401).json({ message: 'Invalid Login ID, email, or password' });
            }

            const user = data[0];
            const normalizedRole = normalizeRole(user.role);
            const currentAge = calculateAge(user.birth_date);
            if (currentAge !== null && currentAge !== Number(user.age)) {
                db.query('UPDATE users SET age = ? WHERE id = ?', [currentAge, user.id], (ageError) => {
                    if (ageError) console.warn('[LOGIN] age refresh failed:', ageError.message);
                });
            }

            let match = false;
            if (!user.password) {
                req.recordFailedLoginAttempt?.();
                logAuditEvent({
                    req,
                    userId: user.id,
                    role: normalizedRole,
                    action: 'login',
                    module: 'Authentication',
                    details: `Failed login attempt for account ${user.scholar_id || user.email || user.id}`,
                    result: 'failed',
                }).catch(() => {});
                return res.status(401).json({ message: 'Invalid Login ID, email, or password' });
            }

            if (typeof user.password === 'string' && (user.password.startsWith('$2a$') || user.password.startsWith('$2b$') || user.password.startsWith('$2y$'))) {
                match = await bcrypt.compare(password, user.password);
            } else {
                match = String(password) === String(user.password);
            }

            if (!match) {
                req.recordFailedLoginAttempt?.();
                logAuditEvent({
                    req,
                    userId: user.id,
                    role: normalizedRole,
                    action: 'login',
                    module: 'Authentication',
                    details: `Failed login attempt for account ${user.scholar_id || user.email || user.id}`,
                    result: 'failed',
                }).catch(() => {});
                return res.status(401).json({ message: 'Invalid Login ID, email, or password' });
            }

            if (String(user.status || '').toLowerCase() === 'archived') {
                logAuditEvent({
                    req,
                    userId: user.id,
                    role: normalizedRole,
                    action: 'login',
                    module: 'Authentication',
                    details: `Archived account sign-in blocked for ${user.scholar_id || user.email || user.id}`,
                    result: 'failed',
                }).catch(() => {});
                return res.status(403).json({ message: 'This account has been archived. Contact an administrator for help.' });
            }

            const token = jwt.sign(
                { id: user.id, role: normalizedRole, email: user.email, scholar_id: user.scholar_id, token_use: 'access' },
                jwtSecret,
                { expiresIn: '8h' }
            );
            req.clearFailedLoginAttempts?.();

            // Fire audit logging in the background so login response is not delayed.
            logAuditEvent({
                req,
                userId: user.id,
                role: normalizedRole,
                action: 'login',
                module: 'Authentication',
                details: `User ${user.email} logged in successfully`,
                result: 'success',
            }).catch((auditErr) => {
                console.warn('[LOGIN] audit logging failed, continuing:', auditErr && auditErr.message ? auditErr.message : auditErr);
            });

            return res.json({
                status: "Success",
                token,
                expires_at: jwt.decode(token).exp,
                role: normalizedRole,
                name: user.full_name,
                email: user.email,
                id: user.id,
                scholar_id: user.scholar_id,
                year_level: user.year_level || null,
                must_change_password: Number(user.must_change_password) === 1,
                birth_date: user.birth_date || null,
                age: currentAge ?? user.age ?? null,
            });
        } catch (err) {
            console.error('[LOGIN ERROR] unexpected:', err);
            return res.status(500).json({ error: 'Login error in server' });
        }
    });
});

router.get('/session', verifyToken, (req, res) => {
    return res.json({
        status: 'Success',
        user: {
            id: req.user.id,
            role: req.user.role,
            scholar_id: req.user.scholar_id,
            name: req.user.name,
            email: req.user.email,
            year_level: req.user.year_level,
            must_change_password: req.user.must_change_password,
            expires_at: req.user.exp,
        },
    });
});

router.post('/logout', verifyToken, async (req, res) => {
    try {
        await revokeToken(req);
        await logAuditEvent({
            req,
            action: 'logout',
            module: 'Authentication',
            details: `User ${req.user.email || req.user.id} logged out`,
            result: 'success',
        });
        return res.json({ status: 'Success', message: 'Logged out successfully' });
    } catch (error) {
        console.error('Failed to terminate authenticated session:', error);
        return res.status(500).json({ message: 'Unable to terminate the authenticated session' });
    }
});

// ─── CHANGE PASSWORD ─────────────────────────────────────────
router.post('/change-password', verifyToken, authController.changePassword);
router.get('/account/setup', verifyToken, accountSetupController.getProfile);
router.post('/account/setup', verifyToken, accountSetupController.completeSetup);

module.exports = router;