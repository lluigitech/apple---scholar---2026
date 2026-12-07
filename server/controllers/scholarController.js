const db = require('../config/db');
const ExcelJS = require('exceljs');
const { logAuditEvent } = require('../utils/auditLogger');
const {
    calculateComplianceScore,
    getOverdueComplianceTaskCounts,
    getComplianceRiskTier,
    getAcademicTier,
    normalizeAcademicGrade,
} = require('../utils/complianceLogger');
const { checkOutDutyAttendance } = require('../services/dutyAttendanceService');

const calculateAge = (birthDate) => {
    if (!birthDate) return null;
    const birth = new Date(`${birthDate}T00:00:00`);
    if (Number.isNaN(birth.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age -= 1;
    return age >= 0 && age <= 120 ? age : null;
};

const ALL_LEVELS = [
    'grade_7', 'grade_8', 'grade_9', 'grade_10',
    'grade_11', 'grade_12',
    'college_1', 'college_2', 'college_3', 'college_4', 'college_5',
];

const YEAR_LEVEL_ALIASES = {
    'grade 7': 'grade_7',
    'grade7': 'grade_7',
    'g7': 'grade_7',
    'grade 8': 'grade_8',
    'grade8': 'grade_8',
    'grade 9': 'grade_9',
    'grade9': 'grade_9',
    'grade 10': 'grade_10',
    'grade10': 'grade_10',
    'grade 11': 'grade_11',
    'grade11': 'grade_11',
    'grade 12': 'grade_12',
    'grade12': 'grade_12',
    '1st year college': 'college_1',
    '1st year': 'college_1',
    'college 1': 'college_1',
    'college_1': 'college_1',
    '2nd year college': 'college_2',
    '2nd year': 'college_2',
    'college 2': 'college_2',
    'college_2': 'college_2',
    '3rd year college': 'college_3',
    '3rd year': 'college_3',
    'college 3': 'college_3',
    'college_3': 'college_3',
    '4th year college': 'college_4',
    '4th year': 'college_4',
    'college 4': 'college_4',
    'college_4': 'college_4',
    '5th year college': 'college_5',
    '5th year': 'college_5',
    'college 5': 'college_5',
    'college_5': 'college_5',
};

const normalizeYearLevel = (value) => {
    if (value === null || typeof value === 'undefined') return null;
    const normalized = String(value).trim().toLowerCase().replace(/_/g, ' ');
    if (!normalized) return null;
    if (YEAR_LEVEL_ALIASES[normalized]) return YEAR_LEVEL_ALIASES[normalized];
    if (ALL_LEVELS.includes(normalized.replace(/\s+/g, '_'))) return normalized.replace(/\s+/g, '_');
    return null;
};

// ─── GET SCHOLAR PROFILE ─────────────────────────────────────
exports.getProfile = (req, res) => {
    if (Number(req.user?.id) !== Number(req.params.id)) {
        return res.status(403).json({ error: 'You can only view your own profile.' });
    }
    const sql = `
        SELECT id, scholar_id, full_name, email, role, year_level, birth_date, age, course, track_strand, school, phone, address, status, created_at
        FROM users WHERE id = ?
    `;
    db.query(sql, [req.params.id], (err, data) => {
        if (err) return res.status(500).json({ error: 'Error loading scholar profile' });
        if (!data.length) return res.status(404).json({ error: 'Scholar not found' });
        res.json(data[0]);
    });
};

// ─── UPDATE SCHOLAR PROFILE ───────────────────────────────────
exports.updateProfile = (req, res) => {
    const requestedId = req.params.id;
    const tokenUserId = req.user?.id;

    if (!tokenUserId || Number(tokenUserId) !== Number(requestedId)) {
        return res.status(403).json({ error: 'You can only update your own profile.' });
    }

    const allowedFields = ['full_name', 'email', 'year_level', 'birth_date', 'age', 'phone', 'address', 'course', 'track_strand', 'school'];
    const updates = {};

    allowedFields.forEach((field) => {
        if (!(field in req.body) || typeof req.body[field] === 'undefined') return;

        let value = req.body[field];

        if (value === null || value === '') {
            value = field === 'age' ? null : '';
        }

        if (field === 'age') {
            const ageNum = Number(value);
            if (value === null || value === '' || value === undefined || Number.isNaN(ageNum)) {
                value = null;
            } else {
                value = Math.max(0, Math.min(120, ageNum));
            }
        }

        if (field === 'birth_date') {
            if (value === null || value === '') {
                value = null;
            } else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
                return res.status(400).json({ error: 'Birth date must use the YYYY-MM-DD format.' });
            }
        }

        if (field === 'year_level' && typeof value === 'string') {
            value = value.trim();
            if (!value) value = null;
        }

        if (field === 'full_name' && typeof value === 'string') value = value.trim();
        if (field === 'email' && typeof value === 'string') value = value.trim();
        if (field === 'phone' && typeof value === 'string') value = value.trim();
        if (field === 'address' && typeof value === 'string') value = value.trim();
        if (field === 'course' && typeof value === 'string') value = value.trim();
        if (field === 'track_strand' && typeof value === 'string') value = value.trim();
        if (field === 'school' && typeof value === 'string') value = value.trim();

        updates[field] = value;
    });

    if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'No valid profile fields provided.' });
    }

    if (Object.prototype.hasOwnProperty.call(updates, 'email')) {
        const email = updates.email;
        if (typeof email !== 'string' || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ error: 'Enter a valid email address.' });
        }
        updates.email = email.toLowerCase();
    }

    const normalizedYearLevel = updates.year_level ? normalizeYearLevel(updates.year_level) : null;
    if (updates.year_level && !normalizedYearLevel) {
        return res.status(400).json({ error: 'Invalid year level.' });
    }
    if (normalizedYearLevel) {
        updates.year_level = normalizedYearLevel;
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'birth_date')) {
        updates.age = calculateAge(updates.birth_date);
    }

    const sql = `UPDATE users SET ${Object.keys(updates).map((field) => `${field} = ?`).join(', ')} WHERE id = ?`;
    const params = [...Object.values(updates), requestedId];

    db.query(sql, params, (err) => {
        if (err) {
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ error: 'That email address is already in use.' });
            }
            console.error('Failed to update scholar profile. Database error code:', err.code || 'unknown');
            return res.status(500).json({ error: 'Error updating profile.' });
        }

        const fetchSql = `
            SELECT id, scholar_id, full_name, email, role, year_level, birth_date, age, course, track_strand, school, phone, address, status, created_at
            FROM users WHERE id = ?
        `;

        db.query(fetchSql, [requestedId], (err2, data) => {
            if (err2) return res.status(500).json({ error: 'Error fetching updated profile.' });
            if (!data.length) return res.status(404).json({ error: 'Scholar not found after update.' });
            res.json(data[0]);
        });
    });
};

// ─── GET ANNOUNCEMENTS ────────────────────────────────────────
const resolveNotificationSource = (type = '') => {
    const t = String(type).toLowerCase();
    if (t.includes('duty')) return 'duty';
    if (t.includes('submission') || t.includes('review') || t.includes('letter')) return 'submission';
    if (t.includes('task') || t.includes('deadline') || t.includes('reminder')) return 'task';
    if (t.includes('compliance')) return 'checklist';
    return 'announcement';
};

const resolveNotificationType = (type = '', status = '') => {
    const t = String(type).toLowerCase();

    if (t.includes('deadline') || t.includes('reminder')) return 'reminder';
    if (t.includes('absent') || t.includes('below_minimum') || t.includes('flag')) return 'critical';
    if (t.includes('approval') || t.includes('approved')) return 'approved';
    if (t.includes('rejected') || t.includes('returned')) return 'rejected';
    if (t.includes('duty')) return 'important';
    if (t.includes('submission')) return 'pending';
    if (t.includes('compliance')) return 'important';
    return 'info';
};

const formatScholarNotification = (type = '', detail = '') => {
    const normalizedType = String(type).toLowerCase();
    const detailText = String(detail || '');
    const dutyTitle = detailText.match(/duty\s+["“]([^"”]+)["”]/i)?.[1];
    const dueDate = detailText.match(/due:(\d{4}-\d{2}-\d{2})/)?.[1];
    const reminderStage = detailText.match(/stage:([a-z-]+)/i)?.[1];

    if (normalizedType.includes('overdue')) {
        return {
            title: 'Overdue requirement',
            message: 'A scholarship requirement is overdue. Please review your checklist and submit any outstanding work.',
        };
    }
    if (normalizedType.includes('attendance_absent')) {
        return {
            title: 'Duty attendance update',
            message: dutyTitle
                ? `You were marked absent for ${dutyTitle}. Please contact your staff member if this is incorrect.`
                : 'You were marked absent for a scheduled duty. Please contact your staff member if this is incorrect.',
        };
    }
    if (normalizedType.includes('attendance_late')) {
        return {
            title: 'Late check-in recorded',
            message: dutyTitle
                ? `Your check-in for ${dutyTitle} was recorded as late.`
                : 'Your duty check-in was recorded as late.',
        };
    }
    if (normalizedType.includes('attendance_makeup')) {
        return {
            title: 'Makeup duty recorded',
            message: dutyTitle
                ? `Your attendance for ${dutyTitle} was recorded.`
                : 'Your makeup duty attendance was recorded.',
        };
    }
    if (normalizedType.includes('deadline') || normalizedType.includes('reminder')) {
        const formattedDate = dueDate
            ? new Date(`${dueDate}T00:00:00`).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
            : null;
        const message = reminderStage === 'due-today'
            ? 'A scholarship requirement is due today.'
            : reminderStage === 'due-3-days'
                ? 'A scholarship requirement is due in 3 days.'
                : 'You have a scholarship requirement deadline to review.';
        return {
            title: 'Requirement deadline reminder',
            message: formattedDate ? `${message} Due date: ${formattedDate}.` : message,
        };
    }
    if (normalizedType.includes('compliance_below_minimum') || normalizedType.includes('compliance_near_minimum')) {
        return {
            title: normalizedType.includes('below_minimum') ? 'Compliance below minimum' : 'Compliance needs attention',
            message: detailText || 'Please review your current compliance status.',
        };
    }
    if (normalizedType.includes('compliance')) {
        return {
            title: 'Compliance update',
            message: 'A compliance update was recorded. Please review your compliance status for details.',
        };
    }
    if (normalizedType.includes('submission') || normalizedType.includes('review')) {
        return {
            title: 'Submission update',
            message: 'There is an update about one of your submissions. Please review your submission history.',
        };
    }
    if (normalizedType.includes('duty')) {
        return {
            title: 'Duty update',
            message: 'There is a new update about your duty participation.',
        };
    }
    return {
        title: 'Scholarship update',
        message: 'There is a new update in your Scholar Portal.',
    };
};

exports.getScholarNotifications = (req, res) => {
    const scholar_id = req.user?.scholar_id;
    if (!scholar_id) return res.status(401).json({ error: 'Scholar identity is missing from the authentication token.' });

    const sql = `
        SELECT id, scholar_id, recipient, channel, type, status, detail, is_read, read_at, created_at
        FROM notification_logs
        WHERE scholar_id = ? AND channel = 'system' AND status = 'generated'
        ORDER BY created_at DESC
    `;

    db.query(sql, [scholar_id], (err, rows) => {
        if (err) {
            console.error('Error fetching scholar notifications:', err);
            return res.status(500).json({ error: 'Error fetching notification feed.' });
        }

        const seenEvents = new Set();
        const results = rows.reduce((notifications, row) => {
            const eventKey = `${row.type || ''}:${row.detail || ''}`;
            if (seenEvents.has(eventKey)) return notifications;
            seenEvents.add(eventKey);
            notifications.push({
                id: row.id,
                source: resolveNotificationSource(row.type),
                type: resolveNotificationType(row.type, row.status),
                ...formatScholarNotification(row.type, row.detail),
                date: row.created_at,
                read: Number(row.is_read) === 1,
                created_at: row.created_at,
            });
            return notifications;
        }, []);

        return res.json(results);
    });
};

exports.markAllNotificationsRead = (req, res) => {
    const scholar_id = req.user?.scholar_id;
    if (!scholar_id) return res.status(401).json({ error: 'Scholar identity is missing from the authentication token.' });

    const sql = `
        UPDATE notification_logs
        SET is_read = 1, read_at = CURRENT_TIMESTAMP
        WHERE scholar_id = ? AND channel = 'system' AND status = 'generated' AND COALESCE(is_read, 0) = 0
    `;

    db.query(sql, [scholar_id], (err, result) => {
        if (err) {
            console.error('Error marking scholar notifications read:', err);
            return res.status(500).json({ error: 'Unable to mark notifications as read.' });
        }

        return res.json({ ok: true, updated: result.affectedRows || 0 });
    });
};

exports.markNotificationRead = (req, res) => {
    const scholar_id = req.user?.scholar_id;
    if (!scholar_id) return res.status(401).json({ error: 'Scholar identity is missing from the authentication token.' });

    const notificationId = Number(req.params.id);
    if (!notificationId) return res.status(400).json({ error: 'Notification id is required.' });

    const sql = `
        UPDATE notification_logs
        SET is_read = 1, read_at = CURRENT_TIMESTAMP
        WHERE id = ? AND scholar_id = ? AND channel = 'system' AND status = 'generated'
    `;

    db.query(sql, [notificationId, scholar_id], (err, result) => {
        if (err) {
            console.error('Error marking scholar notification read:', err);
            return res.status(500).json({ error: 'Unable to mark the notification as read.' });
        }

        return res.json({ ok: true, updated: result.affectedRows || 0 });
    });
};

exports.getAnnouncements = (req, res) => {
    const scholarUserId = req.user?.id;
    if (!scholarUserId) {
        return res.status(401).json({ error: 'Authenticated scholar account is required.' });
    }

    const sql = `
        SELECT a.id, a.title, a.content, a.priority, a.target_roles, a.target_levels,
               a.created_by, a.created_by_role, a.created_at,
               u.full_name AS created_by_name,
               scholar.year_level AS scholar_year_level
        FROM announcements a
        JOIN users scholar
          ON scholar.id = ?
         AND scholar.role = 'scholar'
         AND a.created_at > scholar.created_at
        LEFT JOIN users u ON u.id = a.created_by
        ORDER BY a.created_at DESC
    `;

    db.query(sql, [scholarUserId], (err, data) => {
        if (err) return res.status(500).json({ error: 'Error fetching announcements' });

        const results = data
            .map(({ scholar_year_level, ...row }) => ({
                ...row,
                target_roles: typeof row.target_roles === 'string'
                    ? JSON.parse(row.target_roles || '[]')
                    : (row.target_roles || []),
                target_levels: typeof row.target_levels === 'string'
                    ? JSON.parse(row.target_levels || '[]')
                    : (row.target_levels || []),
                created_by_role: String(row.created_by_role || '').trim().toLowerCase() === 'staff'
                    ? 'officer'
                    : String(row.created_by_role || '').trim().toLowerCase(),
                created_by_name: row.created_by_name || (row.created_by ? 'Unknown' : 'System'),
                scholar_year_level,
            }))
            .filter(row => {
                if (row.target_roles.length > 0
                    && !row.target_roles.some(role => String(role).toLowerCase() === 'scholar')) return false;
                const levels = row.target_levels;
                if (!levels.length || ALL_LEVELS.every(level => levels.includes(level))) return true;
                const accountLevel = normalizeYearLevel(row.scholar_year_level);
                return levels.some(level => normalizeYearLevel(level) === accountLevel);
            })
            .map(({ scholar_year_level, ...row }) => row);

        res.json(results);
    });
};

// ─── SCHOLAR COMPLIANCE STATUS ─────────────────────────────────
exports.getComplianceStatus = (req, res) => {
    const scholar_id = req.user?.scholar_id;
    if (!scholar_id) {
        return res.status(403).json({ error: 'Scholar identity missing from token.' });
    }

    const settingsSql = `
        SELECT id, min_compliance, allowed_missed,
            missed_submission_deduction, late_duty_deduction,
            absent_duty_deduction, late_submission_deduction,
            negative_letter_deduction, quality_drop_deduction,
            good_maintenance_bonus,
            missed_submission_grace_count,
            recovery_enabled, early_submission_bonus,
            consecutive_early_bonus, perfect_attendance_bonus, monthly_recovery_cap
        FROM compliance_settings WHERE id = 1 LIMIT 1
    `;

    const scholarSql = `
        SELECT u.year_level, u.created_at, g.units, g.grade, g.grade_scale,
               g.grading_system_type, g.normalized_grade
        FROM users u
        LEFT JOIN grades g ON g.scholar_id = u.scholar_id
        WHERE u.scholar_id = ?
    `;

    db.query(settingsSql, (settingsErr, settingsRows) => {
        if (settingsErr) {
            console.error('getComplianceStatus settings error:', settingsErr);
            return res.status(500).json({ error: 'Error loading compliance settings.' });
        }

        const settings = (settingsRows && settingsRows[0]) ? settingsRows[0] : null;

        db.query(
            `
                SELECT
                    COUNT(*) AS total_submissions,
                    SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
                    SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
                    SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
                    AVG(quality_score) AS avg_quality,
                    SUM(CASE WHEN service_hours IS NOT NULL THEN service_hours ELSE 0 END) AS total_service_hours,
                    MAX(submitted_at) AS last_submission,
                    SUM(CASE WHEN submission_type = 'letter' AND submitted_at <= DATE_SUB(LAST_DAY(submitted_at), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS early_submissions,
                    GROUP_CONCAT(DISTINCT CASE
                        WHEN submission_type = 'letter' AND submitted_at <= DATE_SUB(LAST_DAY(submitted_at), INTERVAL 7 DAY)
                        THEN DATE_FORMAT(submitted_at, '%Y-%m')
                    END ORDER BY DATE_FORMAT(submitted_at, '%Y-%m') SEPARATOR ',') AS early_submission_months,
                    SUM(CASE WHEN sentiment_label LIKE '%Negative%' THEN 1 ELSE 0 END) AS negative_letters
                FROM submissions
                WHERE scholar_id = ?
            `,
            [scholar_id],
            (subErr, subRows) => {
                if (subErr) {
                    console.error('getComplianceStatus submissions error:', subErr);
                    return res.status(500).json({ error: 'Error loading submission metrics.' });
                }

                db.query(
                    `
                        SELECT
                            COUNT(*) AS total_duties,
                            SUM(CASE WHEN da.status = 'present' THEN 1 ELSE 0 END) AS present,
                            SUM(CASE WHEN da.status = 'late' THEN 1 ELSE 0 END) AS late,
                            SUM(CASE WHEN da.status = 'absent' THEN 1 ELSE 0 END) AS absent,
                            GROUP_CONCAT(DISTINCT DATE_FORMAT(COALESCE(d.duty_date, da.marked_at), '%Y-%m') ORDER BY DATE_FORMAT(COALESCE(d.duty_date, da.marked_at), '%Y-%m') SEPARATOR ',') AS duty_months,
                            GROUP_CONCAT(DISTINCT CASE WHEN COALESCE(da.status, '') <> 'present' THEN DATE_FORMAT(COALESCE(d.duty_date, da.marked_at), '%Y-%m') END ORDER BY DATE_FORMAT(COALESCE(d.duty_date, da.marked_at), '%Y-%m') SEPARATOR ',') AS imperfect_duty_months
                        FROM duty_attendance da
                        LEFT JOIN duties d ON d.id = da.duty_id
                        WHERE da.scholar_id = ?
                          AND (COALESCE(da.is_makeup, 0) = 0 OR da.check_out_at IS NOT NULL)
                    `,
                    [scholar_id],
                    (attErr, attRows) => {
                        if (attErr) {
                            console.error('getComplianceStatus attendance error:', attErr);
                            return res.status(500).json({ error: 'Error loading attendance metrics.' });
                        }

                        db.query(scholarSql, [scholar_id], (gradeErr, gradeRows) => {
                            if (gradeErr) {
                                console.error('getComplianceStatus grades error:', gradeErr);
                                return res.status(500).json({ error: 'Error loading academic grades.' });
                            }

                            const sub = subRows && subRows[0] ? subRows[0] : null;
                            const att = attRows && attRows[0] ? attRows[0] : null;
                            const today = new Date();
                            getOverdueComplianceTaskCounts(
                                [{
                                    scholar_id,
                                    year_level: gradeRows[0]?.year_level,
                                    created_at: gradeRows[0]?.created_at,
                                }],
                                today,
                                (taskErr, overdueTasksByScholar) => {
                                    if (taskErr) {
                                        console.error('getComplianceStatus task penalties error:', taskErr);
                                        return res.status(500).json({ error: 'Error loading overdue compliance tasks.' });
                                    }
                                    const score = calculateComplianceScore({
                                        sub,
                                        att,
                                        settings,
                                        overdueTaskCount: overdueTasksByScholar[scholar_id] || 0,
                                        accountCreatedAt: gradeRows[0]?.created_at,
                                        today,
                                    });

                            const academicGrades = Array.isArray(gradeRows) ? gradeRows : [];
                            let weightedSum = 0;
                            let totalUnits = 0;

                            academicGrades.forEach((row) => {
                                const gradeScale = row.grade_scale || 'k12';
                                const normalized = row.normalized_grade != null
                                    ? Number(row.normalized_grade)
                                    : row.grading_system_type
                                        ? null
                                        : normalizeAcademicGrade(gradeScale, row.grade);
                                const units = Number(row.units) || 0;
                                if (normalized === null || !Number.isFinite(normalized) || units <= 0) return;
                                weightedSum += units * normalized;
                                totalUnits += units;
                            });

                            const academicScore = totalUnits > 0
                                ? Number((weightedSum / totalUnits).toFixed(2))
                                : null;
                            const academicStatus = getAcademicTier(academicScore);

                            const scholarFlags = [];
                            if (score.deductions.lateDuty.points > 0) {
                                scholarFlags.push({
                                    type: 'Late to Duty',
                                    description: `${score.deductions.lateDuty.lateCount} late duty attendance${score.deductions.lateDuty.lateCount === 1 ? '' : 's'} resulted in a ${score.deductions.lateDuty.points}-point deduction.`,
                                    severity: score.deductions.lateDuty.lateCount >= 3 ? 'medium' : 'low',
                                });
                            }
                            if (score.deductions.missedSubmission.points > 0) {
                                scholarFlags.push({
                                    type: 'Overdue Compliance Tasks',
                                    description: `${score.deductions.missedSubmission.penalizedTasks} overdue compliance task${score.deductions.missedSubmission.penalizedTasks === 1 ? '' : 's'} incurred an immediate deduction.`,
                                    severity: score.deductions.missedSubmission.penalizedTasks >= 2 ? 'medium' : 'low',
                                });
                            }
                            if (score.deductions.absentDuty.points > 0) {
                                scholarFlags.push({
                                    type: 'Duty Attendance',
                                    description: `${score.deductions.absentDuty.absentCount} duty absence${score.deductions.absentDuty.absentCount === 1 ? '' : 's'} recorded.`,
                                    severity: score.deductions.absentDuty.absentCount >= 2 ? 'medium' : 'low',
                                });
                            }
                            if (score.deductions.lateSubmission.points > 0) {
                                scholarFlags.push({
                                    type: 'Report Timeliness',
                                    description: score.deductions.lateSubmission.daysSinceSubmission === null
                                        ? 'No reports submitted yet for this term.'
                                        : `Your last report was submitted ${score.deductions.lateSubmission.daysSinceSubmission} day${score.deductions.lateSubmission.daysSinceSubmission === 1 ? '' : 's'} ago.`,
                                    severity: 'medium',
                                });
                            }
                            if (score.deductions.negativeLetter.points > 0) {
                                scholarFlags.push({
                                    type: 'Letter Sentiment',
                                    description: `You have ${score.deductions.negativeLetter.negativeLetters} letter${score.deductions.negativeLetter.negativeLetters === 1 ? '' : 's'} that need a more positive tone.`,
                                    severity: 'low',
                                });
                            }
                            if (score.deductions.qualityDrop.points > 0) {
                                scholarFlags.push({
                                    type: 'Letter Quality',
                                    description: `Your average submission quality is ${score.deductions.qualityDrop.avgQuality}%.`,
                                    severity: score.deductions.qualityDrop.avgQuality < 50 ? 'medium' : 'low',
                                });
                            }
                            if (score.deductions.goodMaintenanceBonus.points > 0) {
                                scholarFlags.push({
                                    type: 'Good Progress',
                                    description: 'Your consistent work has earned you a maintenance bonus.',
                                    severity: 'low',
                                });
                            }

                            res.json({
                                overall_compliance: score.overallCompliance,
                                risk_level: getComplianceRiskTier(score.overallCompliance),
                                total_bonus_points: Number(score.totalBonusPoints || 0),
                                flags: scholarFlags,
                                academic_status: academicStatus,
                                normalized_academic_score: academicScore,
                            });
                                }
                            );
                        });
                    }
                );
            }
        );
    });
};

// ─── GET MY DUTIES ──────────────────────────────────────────────
// Group-based lang: makikita LANG ng scholar yung duty kung member siya
// ng isang group na naka-assign dito. scholar_id GALING SA JWT.
exports.getMyDuties = (req, res) => {
    const scholar_id = req.user.scholar_id;

    const sql = `
        SELECT DISTINCT d.id, d.title, d.description,
            d.duty_date, d.time_start, d.time_end, d.location, d.status,
            g.group_name,
            assigned_staff.full_name AS assigned_staff_name,
            da.status AS attendance_status, da.method, da.marked_at, da.check_out_at, da.is_makeup,
            CASE
                WHEN da.status IN ('present', 'late') AND (COALESCE(da.is_makeup, 0) = 0 OR da.check_out_at IS NOT NULL) THEN 'completed'
                WHEN LOWER(COALESCE(da.status, '')) = 'absent' THEN 'missed'
                WHEN TIMESTAMP(d.duty_date, COALESCE(d.time_end, '23:59:59'))
                    <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR) THEN 'missed'
                ELSE 'pending'
            END AS computed_status
        FROM duties d
        JOIN duty_group_assignments dga ON dga.duty_id = d.id
        LEFT JOIN scholar_group_members m ON m.group_id = dga.group_id AND m.scholar_id = ?
        JOIN users scholar_account
            ON scholar_account.id = ?
           AND scholar_account.role = 'scholar'
           AND dga.created_at > scholar_account.created_at
        LEFT JOIN scholar_groups g ON g.id = dga.group_id
        LEFT JOIN users assigned_staff ON assigned_staff.id = g.assigned_staff_id
            AND LOWER(assigned_staff.role) = 'officer'
        LEFT JOIN duty_makeup_permissions p ON p.makeup_duty_id = d.id
            AND p.scholar_id = ? AND p.status = 'approved' AND p.used_at IS NULL
        LEFT JOIN duty_attendance da ON da.duty_id = d.id AND da.scholar_id = ?
        WHERE (m.scholar_id = ? OR p.scholar_id = ? OR da.scholar_id = ?)
        ORDER BY d.duty_date DESC
    `;
    db.query(sql, [scholar_id, req.user.id, scholar_id, scholar_id, scholar_id, scholar_id, scholar_id], (err, data) => {
        if (err) {
            console.error('Error fetching duties (getMyDuties):', err);
            return res.status(500).json({ error: 'Error fetching your duties' });
        }
        res.json(data);
    });
};

// ─── CHECK-IN VIA QR SCAN ────────────────────────────────────────
// Tinatawag ito ng app pagkatapos i-scan ng scholar yung QR code na naka-post
// sa duty location. Ang QR ay naka-encode lang ng `qr_token` (hindi duty_id
// mismo), kaya kailangan i-lookup muna yung duty base dito.
// scholar_id GALING SA JWT (req.user.scholar_id) -- HINDI sa req.body,
// para hindi pwede mag-check-in bilang ibang scholar.
exports.checkInToDuty = (req, res) => {
    const scholar_id = req.user.scholar_id;
    const { qr_token } = req.body;

    if (!qr_token)
        return res.status(400).json({ error: 'qr_token is required' });

    // Step 1: Hanapin yung duty base sa QR token
    const dutySql = `
        SELECT id, title, duty_date, time_start, time_end,
               TIMESTAMP(duty_date, COALESCE(time_end, '23:59:59'))
                   <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR) AS duty_ended,
               TIMESTAMP(duty_date, COALESCE(time_start, '00:00:00'))
                   <= DATE_SUB(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR), INTERVAL 3 HOUR) AS checkin_locked,
               time_start IS NOT NULL AND DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR) > DATE_ADD(
                   TIMESTAMP(duty_date, time_start),
                   INTERVAL 15 MINUTE
               ) AS is_late
        FROM duties
        WHERE qr_token = ?
    `;
    db.query(dutySql, [qr_token], (err, dutyRows) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        if (dutyRows.length === 0)
            return res.status(404).json({ error: 'Invalid QR code.' });

        const duty = dutyRows[0];
        const logAttendanceNotification = (type, detail) => {
            db.query('SELECT email FROM users WHERE scholar_id = ? LIMIT 1', [scholar_id], (userErr, userRows) => {
                if (userErr || !userRows || userRows.length === 0) return;
                const recipient = userRows[0].email;
                db.query(
                    'INSERT INTO notification_logs (scholar_id, recipient, channel, type, status, detail) VALUES (?, ?, ?, ?, ?, ?)',
                    [scholar_id, recipient, 'system', type, 'generated', detail],
                    () => { /* ignore logging errors */ }
                );
            });
        };
        const logLateAttendance = () => {
            logAttendanceNotification('attendance_late', `Late check-in recorded for duty "${duty.title || 'Duty'}" (duty_id=${duty.id}).`);
        };
        const logMakeupAttendance = () => {
            logAttendanceNotification('attendance_makeup', `Makeup attendance recorded for duty "${duty.title || 'Duty'}" (duty_id=${duty.id}).`);
        };
        // Step 2: Verify normal group membership or an approved one-duty makeup permission.
        const verifySql = `
            SELECT MAX(is_group_member) AS is_group_member,
                MAX(has_makeup_permission) AS has_makeup_permission,
                MAX(has_active_attendance) AS has_active_attendance
            FROM (
                SELECT 1 AS is_group_member, 0 AS has_makeup_permission, 0 AS has_active_attendance
                FROM duty_group_assignments dga
                JOIN scholar_group_members m ON m.group_id = dga.group_id
                WHERE dga.duty_id = ? AND m.scholar_id = ?
                UNION ALL
                SELECT 0 AS is_group_member, 1 AS has_makeup_permission, 0 AS has_active_attendance
                FROM duty_makeup_permissions p
                WHERE p.makeup_duty_id = ? AND p.scholar_id = ?
                  AND p.status = 'approved' AND p.used_at IS NULL
                UNION ALL
                SELECT 0 AS is_group_member, 0 AS has_makeup_permission, 1 AS has_active_attendance
                FROM duty_attendance da
                WHERE da.duty_id = ? AND da.scholar_id = ?
            ) access_check
        `;
        db.query(verifySql, [duty.id, scholar_id, duty.id, scholar_id, duty.id, scholar_id], (err, check) => {
            if (err) return res.status(500).json({ error: 'Database error' });

            if (!check.length || (
                !check[0].is_group_member
                && !check[0].has_makeup_permission
                && !check[0].has_active_attendance
            )) {
                return res.status(403).json({ error: 'This duty is not assigned to your group.' });
            }
            const permissionUsed = Boolean(check[0].has_makeup_permission && !check[0].is_group_member);

            // A repeat scan checks out an existing attendance instead of creating a duplicate.
            const dupSql = `SELECT id, status, check_out_at FROM duty_attendance WHERE duty_id = ? AND scholar_id = ?`;
            db.query(dupSql, [duty.id, scholar_id], (err, existing) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                if (existing.length > 0) {
                    if (!['present', 'late'].includes(String(existing[0].status || '').toLowerCase())) {
                        return res.status(409).json({
                            error: String(existing[0].status || '').toLowerCase() === 'absent'
                                ? 'Check-in is closed and this duty is marked absent. Contact the admin about a make-up duty.'
                                : 'This attendance is not eligible for check-out.',
                        });
                    }
                    return checkOutDutyAttendance(duty.id, scholar_id, (checkoutError, checkout) => {
                        if (checkoutError) return res.status(checkoutError.status).json({ error: checkoutError.error });
                        return res.json({
                            message: 'Checked out successfully.',
                            action: 'checked_out',
                            id: checkout.id,
                        });
                    });
                }

                if (Boolean(duty.duty_ended)) {
                    return res.status(410).json({ error: 'Duty has ended. Contact staff to arrange a makeup duty.' });
                }
                if (Number(duty.checkin_locked) === 1) {
                    return res.status(410).json({ error: 'The check-in window is closed three hours after the scheduled start. Contact the admin about a make-up duty.' });
                }

                // Step 4: Check kung nasa loob pa ng 7-day makeup window
                const today = new Date().toISOString().split('T')[0];
                const dutyDateStr = new Date(duty.duty_date).toISOString().split('T')[0];

                const deadline = new Date(duty.duty_date);
                deadline.setDate(deadline.getDate() + 7);
                const deadlineStr = deadline.toISOString().split('T')[0];

                if (today > deadlineStr) {
                    return res.status(410).json({ error: 'Makeup window for this duty has already closed.' });
                }

                const isMakeup = permissionUsed || today !== dutyDateStr ? 1 : 0;
                const isLate = Boolean(duty.is_late);
                const attendanceStatus = isLate ? 'late' : 'present';

                // Step 5: Insert attendance
                const insertSql = `
                    INSERT INTO duty_attendance (duty_id, scholar_id, status, method, marked_at, is_makeup, marked_by_id)
                    VALUES (?, ?, ?, 'qr', NOW(), ?, ?)
                `;
                db.query(insertSql, [duty.id, scholar_id, attendanceStatus, isMakeup, req.user?.id || null], (err, result) => {
                    if (err) return res.status(500).json({ error: 'Error recording attendance' });
                    if (permissionUsed) {
                        db.query(
                            `UPDATE duty_makeup_permissions SET status = 'used', used_at = NOW()
                             WHERE makeup_duty_id = ? AND scholar_id = ? AND status = 'approved' AND used_at IS NULL`,
                            [duty.id, scholar_id],
                            () => {}
                        );
                    }
                    if (isLate) logLateAttendance();
                    if (isMakeup) logMakeupAttendance();
                    res.status(201).json({
                        message: isLate ? 'Checked in late' : (isMakeup ? 'Checked in (makeup)' : 'Checked in successfully'),
                        id: result.insertId,
                        status: attendanceStatus,
                        is_makeup: !!isMakeup,
                        is_late: !!isLate,
                    });
                });
            });
        });
    });
};

exports.getDataConsent = (req, res) => {
    db.query('SELECT purpose, consented, consented_at, revoked_at FROM data_consents WHERE user_id = ? AND purpose = ?', [req.user.id, 'scholar_data_collection'], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Failed to load data consent.' });
        res.json(rows[0] || { purpose: 'scholar_data_collection', consented: 0, consented_at: null, revoked_at: null });
    });
};

exports.updateDataConsent = async (req, res) => {
    const consented = req.body?.consented === true;
    const sql = `INSERT INTO data_consents (user_id, purpose, consented, consented_at, revoked_at)
        VALUES (?, 'scholar_data_collection', ?, IF(? = 1, NOW(), NULL), IF(? = 1, NULL, NOW()))
        ON DUPLICATE KEY UPDATE consented = VALUES(consented), consented_at = VALUES(consented_at), revoked_at = VALUES(revoked_at)`;
    db.query(sql, [req.user.id, consented ? 1 : 0, consented ? 1 : 0, consented ? 1 : 0], async (err) => {
        if (err) return res.status(500).json({ error: 'Failed to update data consent.' });
        await logAuditEvent({ req, action: consented ? 'consent' : 'revoke', module: 'Data Privacy', details: `Scholar data collection consent ${consented ? 'granted' : 'revoked'}`, result: 'success' });
        res.json({ consented });
    });
};

exports.getPrivacyRequests = (req, res) => {
    db.query(
        `SELECT id, request_type, status, requested_at, processed_at, notes
         FROM privacy_requests WHERE user_id = ? ORDER BY requested_at DESC`,
        [req.user.id],
        (err, rows) => {
            if (err) return res.status(500).json({ error: 'Failed to load privacy requests.' });
            res.json(rows);
        }
    );
};

exports.createPrivacyRequest = async (req, res) => {
    const requestType = req.body?.request_type;
    if (!['export', 'deletion'].includes(requestType)) {
        return res.status(400).json({ error: 'Request type must be export or deletion.' });
    }

    db.query(
        `SELECT id FROM privacy_requests
         WHERE user_id = ? AND request_type = ? AND status = 'pending' LIMIT 1`,
        [req.user.id, requestType],
        (checkErr, existing) => {
            if (checkErr) return res.status(500).json({ error: 'Failed to check existing privacy requests.' });
            if (existing.length) return res.status(409).json({ error: 'A request of this type is already pending.' });

            db.query(
                'INSERT INTO privacy_requests (user_id, request_type) VALUES (?, ?)',
                [req.user.id, requestType],
                async (insertErr, result) => {
                    if (insertErr) return res.status(500).json({ error: 'Failed to create privacy request.' });
                    await logAuditEvent({ req, action: `privacy_${requestType}_request`, module: 'Data Privacy', details: `Scholar requested ${requestType} of personal data`, result: 'success' });
                    res.status(201).json({ id: result.insertId, request_type: requestType, status: 'pending' });
                }
            );
        }
    );
};

const queryRows = (sql, params = []) => new Promise((resolve, reject) => {
    db.query(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
});

exports.exportMyData = async (req, res) => {
    try {
        const userId = req.user.id;
        const scholarId = req.user.scholar_id;
        const [profile, submissions, grades, attendance, consent, requests] = await Promise.all([
            queryRows(`SELECT id, scholar_id, full_name, email, role, year_level, age, phone, address, course, track_strand, school, status, created_at FROM users WHERE id = ? AND role = 'scholar'`, [userId]),
            queryRows(`SELECT id, submission_type, letter_content, sentiment_score, sentiment_label, report_card_path, cor_path, service_activity, service_hours, service_date, quality_score, quality_status, status, officer_comment, submitted_at, reviewed_at FROM submissions WHERE scholar_id = ? ORDER BY submitted_at DESC`, [scholarId]),
            queryRows(`SELECT semester, academic_year, subject_name, units, grade, grade_scale, proof_path, verification_status, officer_comment, created_at FROM grades WHERE scholar_id = ? ORDER BY created_at DESC`, [scholarId]),
            queryRows(`SELECT da.duty_id, d.title AS duty, d.location, d.duty_date, da.status, da.method, da.marked_at, da.check_out_at, da.is_makeup FROM duty_attendance da LEFT JOIN duties d ON d.id = da.duty_id WHERE da.scholar_id = ? ORDER BY da.marked_at DESC`, [scholarId]),
            queryRows(`SELECT purpose, consented, consented_at, revoked_at FROM data_consents WHERE user_id = ? ORDER BY purpose`, [userId]),
            queryRows(`SELECT id, request_type, status, requested_at, processed_at, notes FROM privacy_requests WHERE user_id = ? ORDER BY requested_at DESC`, [userId]),
        ]);

        if (!profile.length) return res.status(404).json({ error: 'Scholar profile not found.' });

        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'Apple Scholar System';
        workbook.created = new Date();
        const addSheet = (name, rows) => {
            const sheet = workbook.addWorksheet(name);
            const columns = rows.length ? Object.keys(rows[0]) : [];
            sheet.columns = columns.map(key => ({ header: key, key, width: Math.min(Math.max(key.length + 4, 16), 32) }));
            rows.forEach(row => sheet.addRow(row));
            if (columns.length) {
                sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
                sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7F2D3A' } };
                sheet.views = [{ state: 'frozen', ySplit: 1 }];
                sheet.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + columns.length)}1` };
            }
        };

        addSheet('Profile', profile);
        addSheet('Submissions', submissions);
        addSheet('Grades', grades);
        addSheet('Attendance', attendance);
        addSheet('Consent', consent);
        addSheet('Privacy Requests', requests);

        await logAuditEvent({ req, action: 'export', module: 'Data Privacy', details: `Scholar exported personal data (${scholarId})`, result: 'success' });
        const filename = `apple-scholar-data-export-${scholarId}-${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        await workbook.xlsx.write(res);
        res.end();
    } catch (err) {
        console.error('Scholar data export error:', err);
        res.status(500).json({ error: 'Failed to generate your data export.' });
    }
};

exports.getMakeupOptions = (req, res) => {
    const scholarId = req.user.scholar_id;
    const sourceDutyId = req.params.source_duty_id;
    db.query(`
        SELECT CASE WHEN LOWER(TRIM(da.status)) = 'excused' THEN 'absent' ELSE COALESCE(da.status, 'absent') END AS source_status,
               d.duty_date AS source_duty_date
        FROM duties d
        LEFT JOIN duty_attendance da ON da.duty_id = d.id AND da.scholar_id = ?
        WHERE d.id = ? AND LOWER(TRIM(da.status)) IN ('absent', 'excused')
        LIMIT 1
    `, [scholarId, sourceDutyId], (sourceErr, sourceRows) => {
        if (sourceErr) return res.status(500).json({ error: 'Error checking duty attendance' });
        if (!sourceRows.length) return res.status(400).json({ error: 'Only missed duties can request makeup' });

        db.query(`
            SELECT id, title, duty_date, time_start, time_end, location
            FROM duties
            WHERE duty_date > ? AND duty_date <= DATE_ADD(?, INTERVAL 14 DAY)
              AND status <> 'cancelled'
              AND id <> ?
            ORDER BY duty_date ASC
        `, [sourceRows[0].source_duty_date, sourceRows[0].source_duty_date, sourceDutyId], (err, rows) => {
            if (err) return res.status(500).json({ error: 'Error fetching makeup duties' });
            res.json({ source_status: sourceRows[0].source_status, options: rows });
        });
    });
};

exports.getMyMakeupRequests = (req, res) => {
    db.query(`
        SELECT p.id, p.source_duty_id, p.makeup_duty_id, p.reason, p.status,
               source.title AS source_duty_title, source.duty_date AS source_duty_date,
               target.title AS makeup_duty_title, target.duty_date AS makeup_duty_date
        FROM duty_makeup_permissions p
        JOIN duties source ON source.id = p.source_duty_id
        JOIN duties target ON target.id = p.makeup_duty_id
        WHERE p.scholar_id = ?
        ORDER BY p.created_at DESC
    `, [req.user.scholar_id], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Error fetching makeup requests' });
        res.json(rows);
    });
};

exports.requestMakeup = (req, res) => {
    const scholarId = req.user.scholar_id;
    const { source_duty_id, makeup_duty_id, reason } = req.body;
    if (!source_duty_id || !makeup_duty_id) {
        return res.status(400).json({ error: 'source_duty_id and makeup_duty_id are required' });
    }

    db.query(`
        SELECT d.duty_date AS source_duty_date
        FROM duties d
        LEFT JOIN duty_attendance da ON da.duty_id = d.id AND da.scholar_id = ?
        WHERE d.id = ? AND LOWER(TRIM(da.status)) IN ('absent', 'excused')
        LIMIT 1
    `, [scholarId, source_duty_id], (sourceErr, sourceRows) => {
        if (sourceErr) return res.status(500).json({ error: 'Error checking source duty' });
        if (!sourceRows.length) return res.status(400).json({ error: 'Only missed duties can request makeup' });

        db.query(`
            SELECT id FROM duties
            WHERE id = ? AND duty_date > ? AND duty_date <= DATE_ADD(?, INTERVAL 14 DAY)
              AND status <> 'cancelled'
            LIMIT 1
        `, [makeup_duty_id, sourceRows[0].source_duty_date, sourceRows[0].source_duty_date], (targetErr, targetRows) => {
            if (targetErr) return res.status(500).json({ error: 'Error checking makeup duty' });
            if (!targetRows.length) return res.status(400).json({ error: 'Selected duty is not a valid makeup duty' });

            db.query(`
                INSERT INTO duty_makeup_permissions
                    (scholar_id, source_duty_id, makeup_duty_id, reason, status)
                VALUES (?, ?, ?, ?, 'pending')
                ON DUPLICATE KEY UPDATE
                    reason = VALUES(reason), status = 'pending', used_at = NULL
            `, [scholarId, source_duty_id, makeup_duty_id, reason || null], (insertErr) => {
                if (insertErr) return res.status(500).json({ error: 'Failed to submit makeup request' });
                res.status(201).json({ message: 'Makeup request submitted for approval' });
            });
        });
    });
};

exports.getMonthlyLetterLeaderboard = async (req, res) => {
    const now = new Date();
    const defaultPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const period = String(req.query.period || defaultPeriod);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
        return res.status(400).json({ error: 'Select a valid month and year.' });
    }

    const periodStart = `${period}-01`;
    const eligibleSubmissionConditions = `
        s.submission_type = 'letter'
        AND s.status = 'approved'
        AND s.finalized_at IS NOT NULL
        AND s.scoring_version = 'distilbert_weighted_v1'
        AND s.evaluation_authority = 'authoritative'
        AND s.quality_score BETWEEN 0 AND 100
        AND s.submitted_at IS NOT NULL
    `;

    try {
        const isAdmin = req.user?.role === 'admin';
        const periodQuery = db.promise().query(
            `SELECT DISTINCT DATE_FORMAT(s.submitted_at, '%Y-%m') AS period
             FROM submissions s
             INNER JOIN users u ON u.scholar_id = s.scholar_id AND u.role = 'scholar'
             WHERE ${eligibleSubmissionConditions}
             ORDER BY period DESC`
        );
        const rankingQuery = db.promise().query(
            `SELECT s.scholar_id, MAX(u.full_name) AS full_name,
                    MAX(u.year_level) AS year_level,
                    AVG(s.quality_score) AS score,
                    AVG(s.content_score) AS content_score,
                    AVG(s.rule_score) AS rule_score,
                    COUNT(*) AS evaluated_submissions
             FROM submissions s
             INNER JOIN users u ON u.scholar_id = s.scholar_id AND u.role = 'scholar'
             WHERE ${eligibleSubmissionConditions}
               AND s.submitted_at >= ?
               AND s.submitted_at < DATE_ADD(?, INTERVAL 1 MONTH)
             GROUP BY s.scholar_id
             ORDER BY score DESC`,
            [periodStart, periodStart]
        );
        const scholarProfileQuery = !isAdmin && req.user?.scholar_id
            ? db.promise().query(
                "SELECT year_level FROM users WHERE scholar_id = ? AND role = 'scholar' LIMIT 1",
                [req.user.scholar_id]
            )
            : Promise.resolve([[]]);
        const [[periodRows], [rows], [scholarRows]] = await Promise.all([
            periodQuery,
            rankingQuery,
            scholarProfileQuery,
        ]);

        const rankRows = (items) => {
            let lastScore = null;
            let currentRank = 0;
            return items.map((row, index) => {
                const score = Number(row.score);
                if (score !== lastScore) {
                    currentRank = index + 1;
                    lastScore = score;
                }
                return { ...row, score, rank: currentRank };
            });
        };
        const getRankingGroup = (yearLevel) => {
            const level = normalizeYearLevel(yearLevel);
            if (['grade_7', 'grade_8', 'grade_9', 'grade_10'].includes(level)) return 'juniorHigh';
            if (['grade_11', 'grade_12'].includes(level)) return 'seniorHigh';
            if (['college_1', 'college_2', 'college_3', 'college_4', 'college_5'].includes(level)) return 'college';
            return null;
        };
        const overallRanking = rankRows(rows.map(row => ({
            scholar_id: row.scholar_id,
            name: row.full_name,
            year_level: row.year_level,
            score: Number(row.score),
            content_score: Number(row.content_score),
            rule_score: Number(row.rule_score),
            evaluated_submissions: Number(row.evaluated_submissions),
        })));
        const groupRows = { juniorHigh: [], seniorHigh: [], college: [] };
        overallRanking.forEach((row) => {
            const group = getRankingGroup(row.year_level);
            if (group) groupRows[group].push(row);
        });
        const groupRankings = Object.fromEntries(
            Object.entries(groupRows).map(([group, groupMembers]) => [group, rankRows(groupMembers)])
        );
        const formatRankingRows = (items, positionLimit) => {
            const visibleRows = isAdmin ? items : items.filter(row => row.rank <= positionLimit);
            return visibleRows.map(({ name, score, rank, content_score, rule_score, evaluated_submissions }) => (
                isAdmin
                    ? { name, score, rank, content_score, rule_score, evaluated_submissions }
                    : { name, rank }
            ));
        };

        const personalRow = overallRanking.find(row => row.scholar_id === req.user?.scholar_id);
        const viewerGroup = isAdmin ? null : getRankingGroup(scholarRows[0]?.year_level);
        const personalGroup = viewerGroup || (personalRow ? getRankingGroup(personalRow.year_level) : null);
        const personalGroupRow = personalGroup
            ? groupRankings[personalGroup].find(row => row.scholar_id === personalRow?.scholar_id)
            : null;
        const personal = personalRow
            ? {
                score: personalRow.score,
                rank: personalRow.rank,
                ...(Number.isFinite(personalRow.content_score) ? { content_score: personalRow.content_score } : {}),
                ...(Number.isFinite(personalRow.rule_score) ? { rule_score: personalRow.rule_score } : {}),
                ...(Number.isFinite(personalRow.evaluated_submissions) ? { evaluated_submissions: personalRow.evaluated_submissions } : {}),
                totalScholars: overallRanking.length,
                group: personalGroup,
                groupRank: personalGroupRow?.rank ?? null,
                groupTotalScholars: personalGroup ? groupRankings[personalGroup].length : 0,
                rating: personalRow.score >= 90
                    ? 'Excellent Performance'
                    : personalRow.score >= 75
                        ? 'Good Performance'
                        : personalRow.score >= 50
                            ? 'Needs Improvement'
                            : 'Non-Compliant',
            }
            : {
                score: null,
                rank: null,
                totalScholars: overallRanking.length,
                group: personalGroup,
                groupRank: null,
                groupTotalScholars: personalGroup ? groupRankings[personalGroup].length : 0,
                rating: null,
            };

        const leaderboards = isAdmin
            ? {
                juniorHigh: formatRankingRows(groupRankings.juniorHigh, 10),
                seniorHigh: formatRankingRows(groupRankings.seniorHigh, 10),
                college: formatRankingRows(groupRankings.college, 10),
                overall: formatRankingRows(overallRanking, 20),
            }
            : {
                overall: formatRankingRows(overallRanking, 20),
                ...(viewerGroup ? { [viewerGroup]: formatRankingRows(groupRankings[viewerGroup], 10) } : {}),
            };

        return res.json({
            period,
            availablePeriods: periodRows.map(row => row.period),
            canViewScores: isAdmin,
            leaderboards,
            personal,
        });
    } catch (error) {
        console.error('Error fetching monthly letter leaderboard:', error);
        return res.status(500).json({ error: 'Unable to load monthly letter rankings.' });
    }
};