const db = require('../config/db');
const crypto = require('crypto');
const { logAuditEvent } = require('../utils/auditLogger');
const {
    sendDutyNotifyEmails,
    sendDutyAttendanceStatusEmails,
    sendMakeupDutyAssignmentEmails,
} = require('../utils/notifyHelpers');
const { logComplianceIncident, clampCompliance, getComplianceSettings, calculateCurrentCompliance } = require('../utils/complianceLogger');
const { markEndedDutyAbsences } = require('../services/dutyAbsenceService');
const { checkOutDutyAttendance } = require('../services/dutyAttendanceService');

const logAttendanceNotification = (scholar_id, type, detail, cb = () => {}) => {
    if (!scholar_id) return cb();
    db.query('SELECT email FROM users WHERE scholar_id = ? LIMIT 1', [scholar_id], (userErr, userRows) => {
        if (userErr || !userRows || userRows.length === 0) return cb();
        const recipient = userRows[0].email;
        db.query(
            'INSERT INTO notification_logs (scholar_id, recipient, channel, type, status, detail) VALUES (?, ?, ?, ?, ?, ?)',
            [scholar_id, recipient, 'system', type, 'generated', detail],
            () => cb()
        );
    });
};

// ─── CREATE DUTY (now with QR token + group assignment) ──────
// NOTE: na-merge na ito galing sa staffController.js version -- mas kumpleto
// (may status default at required na created_by). Kung dating hindi
// nagpapadala ng created_by ang frontend sa POST /duties, i-update yun.
exports.createDuty = (req, res) => {
    const {
        title, description, location,
        duty_date, time_start, time_end,
        group_ids = []
    } = req.body;

    const createdBy = req.user?.id;
    if (!title || !duty_date || !createdBy)
        return res.status(400).json({ error: 'title and duty_date are required' });
    if (!Array.isArray(group_ids) || group_ids.length === 0)
        return res.status(400).json({ error: 'Select at least one group.' });

    const groupIds = [...new Set(group_ids.map(Number))];
    if (groupIds.some((groupId) => !Number.isInteger(groupId) || groupId <= 0)) {
        return res.status(400).json({ error: 'Select valid scholar groups.' });
    }

    const createForGroups = () => {
        const qrToken = crypto.randomBytes(24).toString('hex');
        const sql = `
            INSERT INTO duties
                (title, description, location, duty_date, time_start, time_end,
                 status, qr_token, created_by)
            VALUES (?, ?, ?, ?, ?, ?, 'upcoming', ?, ?)
        `;
        db.query(sql, [
            title, description || null, location || null,
            duty_date, time_start || null, time_end || null,
            qrToken, createdBy
        ], (err, result) => {
            if (err) {
                console.error('Error creating duty:', err);
                return res.status(500).json({ error: 'Error creating duty' });
            }

            const dutyId = result.insertId;
            const groupValues = groupIds.map((groupId) => [dutyId, groupId, createdBy]);
            db.query(
                'INSERT IGNORE INTO duty_group_assignments (duty_id, group_id, assigned_by) VALUES ?',
                [groupValues],
                (assignmentError) => {
                    if (assignmentError) {
                        console.error('Error assigning duty to groups:', assignmentError);
                        return res.status(500).json({ error: 'Duty created but failed to assign groups' });
                    }
                    res.status(201).json({
                        message: 'Duty created and assigned to group(s)',
                        id: dutyId,
                        qr_token: qrToken
                    });
                }
            );
        });
    };

    if (req.user?.role === 'officer') {
        return db.query(
            'SELECT id FROM scholar_groups WHERE id IN (?) AND assigned_staff_id = ?',
            [groupIds, createdBy],
            (scopeError, groups) => {
                if (scopeError) return res.status(500).json({ error: 'Unable to verify assigned groups.' });
                if (groups.length !== groupIds.length) {
                    return res.status(403).json({ error: 'You can only create duties for your assigned groups.' });
                }
                createForGroups();
            }
        );
    }

    return createForGroups();
};

exports.ensureOfficerDutyScope = (req, res, next) => {
    if (req.user?.role !== 'officer') return next();
    const dutyId = req.params.duty_id || req.params.id || req.body?.duty_id;
    if (!dutyId) return res.status(400).json({ error: 'A duty ID is required.' });

    db.query(
        `SELECT 1
         FROM duty_group_assignments assignments
        JOIN scholar_groups scoped_groups ON scoped_groups.id = assignments.group_id
        WHERE assignments.duty_id = ? AND scoped_groups.assigned_staff_id = ?
         LIMIT 1`,
        [dutyId, req.user.id],
        (err, rows) => {
            if (err) return res.status(500).json({ error: 'Unable to verify duty assignment.' });
            if (!rows.length) return res.status(403).json({ error: 'This duty is not assigned to your groups.' });
            return next();
        }
    );
};

// ─── ASSIGN EXISTING DUTY TO ADDITIONAL GROUP(S) ──────────────
exports.assignDutyToGroup = (req, res) => {
    const { duty_id, group_ids, assigned_by } = req.body;

    if (!duty_id || !Array.isArray(group_ids) || group_ids.length === 0 || !assigned_by)
        return res.status(400).json({ error: 'duty_id, group_ids (array), and assigned_by are required' });

    const values = group_ids.map(gid => [duty_id, gid, assigned_by]);
    const sql = `INSERT IGNORE INTO duty_group_assignments (duty_id, group_id, assigned_by) VALUES ?`;

    db.query(sql, [values], (err, result) => {
        if (err) return res.status(500).json({ error: 'Error assigning duty to group' });
        res.status(201).json({ message: 'Duty assigned to group(s)', assigned: result.affectedRows });
    });
};

// ─── GET GROUPS ASSIGNED TO A DUTY ────────────────────────────
exports.getDutyGroups = (req, res) => {
    const { duty_id } = req.params;
    const sql = `
        SELECT g.id, g.group_name
        FROM duty_group_assignments dga
        JOIN scholar_groups g ON g.id = dga.group_id
        WHERE dga.duty_id = ?
    `;
    db.query(sql, [duty_id], (err, data) => {
        if (err) return res.status(500).json({ error: 'Error fetching duty groups' });
        res.json(data);
    });
};

// ─── UNASSIGN A GROUP FROM A DUTY ─────────────────────────────
exports.unassignDutyFromGroup = (req, res) => {
    const { duty_id, group_id } = req.params;
    const sql = `DELETE FROM duty_group_assignments WHERE duty_id = ? AND group_id = ?`;
    db.query(sql, [duty_id, group_id], async (err, result) => {
        if (err) return res.status(500).json({ error: 'Error unassigning duty' });
        if (result.affectedRows > 0) {
            await logAuditEvent({
                req,
                action: 'delete',
                module: 'Duty Assignment',
                details: `Unassigned group ${group_id} from duty ${duty_id}`,
                result: 'success',
            });
        }
        res.json({ message: 'Duty unassigned from group' });
    });
};

// ─── GET DUTY QR (for printing/display sa duty location) ─────
exports.getDutyQR = (req, res) => {
    const { duty_id } = req.params;
    const sql = `SELECT id, title, duty_date, location, qr_token FROM duties WHERE id = ?`;
    db.query(sql, [duty_id], (err, data) => {
        if (err) return res.status(500).json({ error: 'Error fetching duty QR' });
        if (data.length === 0) return res.status(404).json({ error: 'Duty not found' });
        res.json(data[0]);
    });
};

// ─── GET SCHOLARS ASSIGNED TO A DUTY (via group) + attendance ─
// Ginagamit sa StaffDutyAttendance.jsx -- Manual Entry tab at "who's checked in" view.
exports.getDutyScholars = (req, res) => {
    const { duty_id } = req.params;
    const sql = `
        SELECT DISTINCT u.id, u.scholar_id, u.full_name, u.year_level,
            da.status AS attendance_status, da.method, da.marked_at, da.check_out_at, da.is_makeup
        FROM users u
        LEFT JOIN scholar_group_members m ON m.scholar_id = u.scholar_id
        LEFT JOIN duty_group_assignments dga ON dga.group_id = m.group_id AND dga.duty_id = ?
        LEFT JOIN duty_makeup_permissions p ON p.scholar_id = u.scholar_id
            AND p.makeup_duty_id = ? AND p.status = 'approved' AND p.used_at IS NULL
        LEFT JOIN duty_attendance da ON da.duty_id = ? AND da.scholar_id = u.scholar_id
        WHERE dga.duty_id IS NOT NULL OR p.id IS NOT NULL OR da.id IS NOT NULL
        ORDER BY u.full_name
    `;
    db.query(sql, [duty_id, duty_id, duty_id], (err, data) => {
        if (err) {
            console.error('Error fetching duty scholars:', err);
            return res.status(500).json({ error: 'Error fetching scholars for this duty' });
        }
        res.json(data);
    });
};

// ─── BULK MANUAL ATTENDANCE (fallback kung sira yung QR scan) ─
// NOTE: ito na ang canonical bulk-save (delete-then-reinsert, keyed by :duty_id).
// Ang bulkSaveAttendance pa baba (keyed by :id, upsert loop) ay legacy na dating
// tinawag mula sa dutyRoutes.js -- tignan yung comment doon.
exports.bulkMarkAttendance = (req, res) => {
    const { duty_id } = req.params;
    const { records } = req.body; // [{ scholar_id, status, method }]

    if (!Array.isArray(records) || records.length === 0)
        return res.status(400).json({ error: 'records array is required' });

    const allowedStatuses = new Set(['present', 'late', 'absent']);
    const seenScholarIds = new Set();
    for (const record of records) {
        const scholarId = String(record?.scholar_id || '').trim();
        const status = String(record?.status || '').toLowerCase();
        if (!scholarId || !allowedStatuses.has(status) || seenScholarIds.has(scholarId)) {
            return res.status(400).json({ error: 'Each attendance record must have a unique scholar_id and a valid status.' });
        }
        record.scholar_id = scholarId;
        record.status = status;
        seenScholarIds.add(scholarId);
    }

    const scholarIds = records.map(r => r.scholar_id);
    db.query(
        `SELECT d.status,
            TIMESTAMP(d.duty_date, COALESCE(d.time_start, '00:00:00'))
                <= DATE_SUB(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR), INTERVAL 3 HOUR) AS checkin_locked,
            d.time_start IS NOT NULL AND DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR) > DATE_ADD(
                TIMESTAMP(d.duty_date, d.time_start),
                INTERVAL 15 MINUTE
            ) AS is_late
         FROM duties d
         WHERE d.id = ?
         LIMIT 1`,
        [duty_id],
        (dutyErr, dutyRows) => {
        if (dutyErr) return res.status(500).json({ error: 'Error checking duty status' });
        if (!dutyRows.length) return res.status(404).json({ error: 'Duty not found' });
        if (!['upcoming', 'ongoing'].includes(dutyRows[0].status)) {
            return res.status(409).json({ error: 'Attendance is closed because the duty is completed or cancelled.' });
        }

        db.query(
            `SELECT scholar_id, status
             FROM duty_attendance WHERE duty_id = ? AND scholar_id IN (?)`,
            [duty_id, scholarIds],
            (existingErr, existingRows) => {
                if (existingErr) return res.status(500).json({ error: 'Error loading existing attendance' });

                const existingByScholar = new Map(existingRows.map(row => [row.scholar_id, row]));
                const changedSavedRecord = records.find(record => {
                    const existing = existingByScholar.get(record.scholar_id);
                    return existing && String(existing.status || '').toLowerCase() !== record.status;
                });
                if (changedSavedRecord) {
                    return res.status(409).json({ error: 'Saved attendance is locked and cannot be changed.' });
                }

                const newRecords = records.filter(record => !existingByScholar.has(record.scholar_id));
                if (!newRecords.length) {
                    return res.status(200).json({ message: 'Attendance was already saved and remains locked.', count: 0 });
                }
                if (Number(dutyRows[0].checkin_locked) === 1) {
                    return res.status(409).json({ error: 'Manual check-in is locked three hours after the scheduled duty start.' });
                }
                if (Number(dutyRows[0].is_late) === 1) {
                    newRecords.forEach(record => {
                        if (record.status === 'present') record.status = 'late';
                    });
                }

                const newScholarIds = newRecords.map(record => record.scholar_id);
                db.query(
                    `SELECT scholar_id FROM duty_makeup_permissions
                     WHERE makeup_duty_id = ? AND scholar_id IN (?)
                       AND status = 'approved' AND used_at IS NULL`,
                    [duty_id, newScholarIds],
                    (permissionErr, permissionRows) => {
                        if (permissionErr) return res.status(500).json({ error: 'Error checking make-up permissions' });

                        const makeupScholarIds = new Set(permissionRows.map(row => row.scholar_id));
                        const placeholders = newRecords.map(() => '(?, ?, ?, ?, NOW(), NULL, ?, ?)').join(', ');
                        const flatValues = [];
                        newRecords.forEach(record => {
                            const isMakeup = makeupScholarIds.has(record.scholar_id);
                            flatValues.push(
                                duty_id,
                                record.scholar_id,
                                record.status,
                                record.method || 'manual',
                                isMakeup ? 1 : 0,
                                req.user?.id || null
                            );
                        });
                        const insertSql = `
                            INSERT INTO duty_attendance
                                (duty_id, scholar_id, status, method, marked_at, check_out_at, is_makeup, marked_by_id)
                            VALUES ${placeholders}
                        `;
                        db.query(insertSql, flatValues, (insertErr) => {
                            if (insertErr) {
                                console.error('Error inserting attendance:', insertErr);
                                return res.status(500).json({ error: 'Error saving attendance' });
                            }

                            const usedMakeupIds = newRecords
                                .filter(record => makeupScholarIds.has(record.scholar_id) && ['present', 'late'].includes(record.status))
                                .map(record => record.scholar_id);
                            const completeSave = () => {
                                sendDutyAttendanceStatusEmails(duty_id, newRecords, (notificationErr, notification) => {
                                    if (notificationErr) {
                                        console.error('Duty attendance was saved, but its email notifications failed:', notificationErr);
                                        notification = {
                                            ok: false,
                                            sent_count: 0,
                                            failed_count: newRecords.filter(record => ['present', 'absent'].includes(record.status)).length,
                                            error: 'Attendance email notifications failed.',
                                        };
                                    }
                                    res.status(201).json({
                                        message: 'Attendance saved and locked',
                                        count: newRecords.length,
                                        records: newRecords.map(({ scholar_id, status }) => ({ scholar_id, status })),
                                        notification,
                                    });
                                });
                            };
                            if (!usedMakeupIds.length) return completeSave();

                            db.query(
                                `UPDATE duty_makeup_permissions SET status = 'used', used_at = NOW()
                                 WHERE makeup_duty_id = ? AND scholar_id IN (?) AND status = 'approved' AND used_at IS NULL`,
                                [duty_id, usedMakeupIds],
                                permissionUpdateErr => {
                                    if (permissionUpdateErr) {
                                        console.error('Attendance saved, but make-up permissions could not be marked used:', permissionUpdateErr);
                                        return res.status(500).json({ error: 'Attendance saved but make-up permission status could not be updated.' });
                                    }
                                    completeSave();
                                }
                            );
                        });
                    }
                );
            }
        );
    });
};

// ─── GET DUTY WITH FULL DETAILS (groups + attendance) ─────────
// Mas kumpleto ito kaysa getDutyById pababa (may groups + parsed target_audience).
// Ginagamit sa StaffTaskAssignment.jsx.
exports.getDutyDetails = (req, res) => {
    const { id } = req.params;

    const dutySql = `SELECT * FROM duties WHERE id = ?`;
    db.query(dutySql, [id], (err, dutyRows) => {
        if (err) return res.status(500).json({ error: 'Error fetching duty' });
        if (dutyRows.length === 0) return res.status(404).json({ error: 'Duty not found' });

        const duty = {
            ...dutyRows[0],
            target_audience: typeof dutyRows[0].target_audience === 'string'
                ? JSON.parse(dutyRows[0].target_audience || '[]')
                : (dutyRows[0].target_audience || []),
        };

        const groupSql = `
            SELECT g.id, g.group_name
            FROM duty_group_assignments dga
            JOIN scholar_groups g ON g.id = dga.group_id
            WHERE dga.duty_id = ?
        `;
        db.query(groupSql, [id], (err2, groups) => {
            if (err2) return res.status(500).json({ error: 'Error fetching duty groups' });

            const attSql = `
                SELECT da.status, da.method, da.marked_at, da.check_out_at, da.is_makeup,
                    u.full_name, u.year_level, u.scholar_id
                FROM duty_attendance da
                JOIN users u ON u.scholar_id = da.scholar_id
                WHERE da.duty_id = ?
                ORDER BY da.marked_at DESC
            `;
            db.query(attSql, [id], (err3, attendance) => {
                if (err3) return res.status(500).json({ error: 'Error fetching attendance' });
                res.json({ ...duty, groups, attendance });
            });
        });
    });
};

// Backward-compat alias: ang old getDutyById sa baba ay mas simple/mas maling
// join (nag-du-duplicate ng duty fields per attendance row). Ito na yung
// tinatawag ng existing routes na dating naka-point sa getDutyById.
exports.getDutyById = exports.getDutyDetails;

// ─── GET ALL DUTIES ───────────────────────────────────────────
// NOTE: na-merge na ito galing sa staffController.js version -- nag-pa-parse na
// din ng target_audience JSON column.
exports.getAllDuties = (req, res) => {
    const isOfficer = req.user?.role === 'officer';
    const sql = isOfficer
        ? `
            SELECT DISTINCT d.*
            FROM duties d
            INNER JOIN duty_group_assignments dga ON dga.duty_id = d.id
            INNER JOIN scholar_groups g ON g.id = dga.group_id
            WHERE g.assigned_staff_id = ?
            ORDER BY d.duty_date DESC
        `
        : "SELECT * FROM duties ORDER BY duty_date DESC";
    const values = isOfficer ? [req.user.id] : [];
    db.query(sql, values, (err, data) => {
        if (err) return res.status(500).json({ error: 'Error fetching duties' });
        const parsed = data.map(d => ({
            ...d,
            target_audience: typeof d.target_audience === 'string'
                ? JSON.parse(d.target_audience || '[]')
                : (d.target_audience || []),
        }));
        res.json(parsed);
    });
};

// ─── GET ATTENDANCE BY SCHOLAR ────────────────────────────────
exports.getAttendanceByScholar = (req, res) => {
    const { scholar_id } = req.params;
    const sql = `
        SELECT da.*, d.title, d.duty_date, d.location, d.time_start, d.time_end
        FROM duty_attendance da
        JOIN duties d ON da.duty_id = d.id
        WHERE da.scholar_id = ?
        ORDER BY d.duty_date DESC
    `;
    db.query(sql, [scholar_id], (err, data) => {
        if (err) return res.status(500).json({ error: 'Error fetching attendance' });
        res.json(data);
    });
};

// ─── GET DUTIES FOR SCHOLAR (group-based na, hindi na year_level) ─────
// NOTE: superseded na ito ng GET /api/scholar/my-duties (scholarController.js).
// Iniwan lang dito kung sakaling may ibang lumang bahagi ng app na tumatawag pa dito.
exports.getDutiesForScholarLegacy = (req, res) => {
    const sql = "SELECT * FROM duties WHERE status != 'cancelled' ORDER BY duty_date ASC";
    db.query(sql, (err, data) => {
        if (err) return res.status(500).json({ error: 'Error fetching duties' });
        res.json(data);
    });
};

// ─── GET SCHOLARS FOR A SPECIFIC DUTY (group-based na) ────────
// NOTE: superseded na ito ng GET /api/staff/duties/:duty_id/scholars (staffController.js),
// na naka-base na sa group membership. Iniwan lang dito para hindi masira ang lumang tawag.
exports.getScholarsForDutyLegacy = (req, res) => {
    const { id } = req.params;
    const sql = `
        SELECT DISTINCT u.scholar_id, u.full_name, u.year_level,
            da.status AS attendance_status, da.method
        FROM duty_group_assignments dga
        JOIN scholar_group_members m ON m.group_id = dga.group_id
        JOIN users u ON u.scholar_id = m.scholar_id
        LEFT JOIN duty_attendance da ON da.scholar_id = u.scholar_id AND da.duty_id = ?
        WHERE dga.duty_id = ?
        ORDER BY u.full_name ASC
    `;
    db.query(sql, [id, id], (err, scholars) => {
        if (err) return res.status(500).json({ error: 'Error fetching scholars' });
        res.json(scholars);
    });
};

// ─── UPDATE DUTY ──────────────────────────────────────────────
exports.updateDuty = (req, res) => {
    const { id } = req.params;
    const { title, description, location, duty_date, time_start, time_end, status } = req.body;

    const sql = `
        UPDATE duties SET title=?, description=?, location=?, duty_date=?, 
        time_start=?, time_end=?, status=?
        WHERE id=?
    `;
    db.query(sql, [
        title, description, location, duty_date,
        time_start, time_end,
        status, id
    ], (err) => {
        if (err) return res.status(500).json({ error: 'Error updating duty' });
        res.json({ message: 'Duty updated' });
    });
};

// ─── DELETE DUTY ──────────────────────────────────────────────
exports.deleteDuty = (req, res) => {
    db.query("DELETE FROM duties WHERE id = ?", [req.params.id], async (err, result) => {
        if (err) return res.status(500).json({ error: 'Error deleting duty' });
        if (result.affectedRows > 0) {
            await logAuditEvent({
                req,
                action: 'delete',
                module: 'Duty Assignment',
                details: `Deleted duty ${req.params.id}`,
                result: 'success',
            });
        }
        res.json({ message: 'Duty deleted' });
    });
};

// ─── MARK SINGLE ATTENDANCE (QR) ─────────────────────────────
exports.markAttendance = (req, res) => {
    const { id } = req.params;
    const { scholar_id, method } = req.body;
    const status = String(req.body?.status || '').trim().toLowerCase();
    if (!scholar_id || !['present', 'late', 'absent'].includes(status)) {
        return res.status(400).json({ error: 'scholar_id and a valid attendance status are required.' });
    }
    const markedById = req.user?.id || null;
    const completeAttendanceResponse = (previousStatus, message) => {
        const normalizedStatus = String(status || '').toLowerCase();
        if (String(previousStatus || '').toLowerCase() === normalizedStatus || !['present', 'absent'].includes(normalizedStatus)) {
            return res.json({ message });
        }
        sendDutyAttendanceStatusEmails(id, [{ scholar_id, status: normalizedStatus }], (notificationErr, notification) => {
            if (notificationErr) {
                console.error('Duty attendance was saved, but its email notification failed:', notificationErr);
                return res.json({
                    message,
                    notification: { ok: false, sent_count: 0, failed_count: 1, error: 'Attendance email notification failed.' },
                });
            }
            return res.json({ message, notification });
        });
    };

    db.query("SELECT status FROM duties WHERE id = ? LIMIT 1", [id], (dutyErr, dutyRows) => {
        if (dutyErr) return res.status(500).json({ error: 'Error checking duty status' });
        if (!dutyRows.length) return res.status(404).json({ error: 'Duty not found' });
        if (!['upcoming', 'ongoing'].includes(dutyRows[0].status)) {
            return res.status(409).json({ error: 'Attendance is closed because this duty is completed or cancelled.' });
        }

        db.query(
        "SELECT id, status FROM duty_attendance WHERE duty_id = ? AND scholar_id = ?",
        [id, scholar_id],
        (err, existing) => {
            if (err) return res.status(500).json({ error: 'Error checking attendance' });

            if (existing.length > 0) {
                db.query(
                    "UPDATE duty_attendance SET status=?, method=?, marked_by_id=? WHERE duty_id=? AND scholar_id=?",
                    [status, method || 'manual', markedById, id, scholar_id],
                    (err) => {
                        if (err) return res.status(500).json({ error: 'Error updating attendance' });

                        if (status === 'absent') {
                            logAttendanceNotification(scholar_id, 'attendance_absent', `Duty attendance marked absent for duty_id=${id}.`);
                            getComplianceSettings((settingsErr, settings) => {
                                if (!settingsErr && settings) {
                                    const points = settings.absent_duty_deduction ?? 6;
                                    calculateCurrentCompliance(scholar_id, (calcErr, currentCompliance) => {
                                        if (!calcErr && typeof currentCompliance === 'number') {
                                            logComplianceIncident(
                                                scholar_id,
                                                'duty_absence_recorded',
                                                points,
                                                currentCompliance,
                                                clampCompliance(currentCompliance - points),
                                                `Duty attendance marked absent for duty ${id}.`
                                            );
                                        }
                                    });
                                }
                            });
                        }

                        if (status === 'late') {
                            logAttendanceNotification(scholar_id, 'attendance_late', `Late attendance marked for duty_id=${id}.`);
                            res.json({ message: 'Attendance updated' });
                            return;
                        }

                        completeAttendanceResponse(existing[0].status, 'Attendance updated');
                    }
                );
            } else {
                db.query(
                    "INSERT INTO duty_attendance (duty_id, scholar_id, status, method, marked_by_id) VALUES (?, ?, ?, ?, ?)",
                    [id, scholar_id, status, method || 'manual', markedById],
                    (err) => {
                        if (err) return res.status(500).json({ error: 'Error marking attendance' });

                        if (status === 'absent') {
                            logAttendanceNotification(scholar_id, 'attendance_absent', `Duty attendance marked absent for duty_id=${id}.`);
                            getComplianceSettings((settingsErr, settings) => {
                                if (!settingsErr && settings) {
                                    const points = settings.absent_duty_deduction ?? 6;
                                    calculateCurrentCompliance(scholar_id, (calcErr, currentCompliance) => {
                                        if (!calcErr && typeof currentCompliance === 'number') {
                                            logComplianceIncident(
                                                scholar_id,
                                                'duty_absence_recorded',
                                                points,
                                                currentCompliance,
                                                clampCompliance(currentCompliance - points),
                                                `Duty attendance marked absent for duty ${id}.`
                                            );
                                        }
                                    });
                                }
                            });
                        }

                        if (status === 'late') {
                            logAttendanceNotification(scholar_id, 'attendance_late', `Late attendance marked for duty_id=${id}.`);
                            res.json({ message: 'Attendance marked' });
                            return;
                        }

                        completeAttendanceResponse(null, 'Attendance marked');
                    }
                );
            }
        }
        );
    });
};

exports.checkOutScholarAttendance = (req, res) => {
    const { duty_id, scholar_id } = req.params;
    checkOutDutyAttendance(duty_id, scholar_id, (error, result) => {
        if (error) return res.status(error.status).json({ error: error.error });
        return res.json({ message: 'Scholar checked out successfully.', ...result });
    });
};

// ─── BULK SAVE ATTENDANCE (Manual Entry) ─────────────────────
// NOTE: superseded ng POST /api/staff/duties/:duty_id/attendance/bulk (staffController.js).
exports.bulkSaveAttendance = (req, res) => {
    const { id } = req.params;
    const { records } = req.body;

    if (!Array.isArray(records) || records.length === 0) {
        return res.status(400).json({ error: 'No records provided' });
    }
    for (const record of records) {
        const status = String(record?.status || '').trim().toLowerCase();
        if (!record?.scholar_id || !['present', 'late', 'absent'].includes(status)) {
            return res.status(400).json({ error: 'Each attendance record must have a scholar_id and a valid status.' });
        }
        record.status = status;
    }

    let completed = 0;
    let errors = 0;
    let notificationSent = 0;
    let notificationFailed = 0;

    const finishSavedRecord = (index, record, previousStatus) => {
        completed++;
        const status = String(record.status || '').toLowerCase();
        if (previousStatus !== status && ['present', 'absent'].includes(status)) {
            return sendDutyAttendanceStatusEmails(id, [record], (notificationErr, notification) => {
                if (notificationErr) {
                    console.error('Duty attendance was saved, but its email notification failed:', notificationErr);
                    notificationFailed++;
                } else {
                    notificationSent += notification.sent_count || 0;
                    notificationFailed += notification.failed_count || 0;
                }
                processNext(index + 1);
            });
        }
        processNext(index + 1);
    };

    const processNext = (index) => {
        if (index >= records.length) {
            return res.json({
                message: `Saved ${completed} records`,
                completed,
                errors,
                notification: {
                    ok: notificationFailed === 0,
                    sent_count: notificationSent,
                    failed_count: notificationFailed,
                },
            });
        }

        const record = records[index];
        const { scholar_id, status, method } = record;

        db.query(
            "SELECT id, status FROM duty_attendance WHERE duty_id = ? AND scholar_id = ?",
            [id, scholar_id],
            (err, existing) => {
                if (err) { errors++; return processNext(index + 1); }

                if (existing.length > 0) {
                    db.query(
                        "UPDATE duty_attendance SET status=?, method=?, marked_by_id=? WHERE duty_id=? AND scholar_id=?",
                        [status, method || 'manual', req.user?.id || null, id, scholar_id],
                        (err) => {
                            if (err) errors++; else {
                                if (status === 'late') {
                                    logAttendanceNotification(scholar_id, 'attendance_late', `Late attendance record updated for duty_id=${id}.`);
                                }
                                if (status === 'absent') {
                                    logAttendanceNotification(scholar_id, 'attendance_absent', `Duty attendance marked absent for duty_id=${id}.`);
                                }
                            }
                            if (err) return processNext(index + 1);
                            finishSavedRecord(index, record, String(existing[0].status || '').toLowerCase());
                        }
                    );
                } else {
                    db.query(
                        "INSERT INTO duty_attendance (duty_id, scholar_id, status, method, marked_by_id) VALUES (?, ?, ?, ?, ?)",
                        [id, scholar_id, status, method || 'manual', req.user?.id || null],
                        (err) => {
                            if (err) errors++; else {
                                if (status === 'late') {
                                    logAttendanceNotification(scholar_id, 'attendance_late', `Late attendance recorded for duty_id=${id}.`);
                                }
                                if (status === 'absent') {
                                    logAttendanceNotification(scholar_id, 'attendance_absent', `Duty attendance marked absent for duty_id=${id}.`);
                                }
                            }
                            if (err) return processNext(index + 1);
                            finishSavedRecord(index, record, null);
                        }
                    );
                }
            }
        );
    };

    processNext(0);
};

// ─── GET ATTENDANCE SUMMARY FOR A DUTY ───────────────────────
exports.getAttendanceSummary = (req, res) => {
    const { id } = req.params;
    const sql = `
        SELECT 
            da.status,
            COUNT(*) as count
        FROM duty_attendance da
        WHERE da.duty_id = ?
        GROUP BY da.status
    `;
    db.query(sql, [id], (err, data) => {
        if (err) return res.status(500).json({ error: 'Error fetching summary' });
        const summary = { present: 0, absent: 0 };
        data.forEach(row => {
            const normalizedStatus = String(row.status || '').trim().toLowerCase();
            const status = normalizedStatus === 'excused' ? 'absent' : normalizedStatus;
            summary[status] = (summary[status] || 0) + row.count;
        });
        res.json(summary);
    });
};

// ─── NOTIFY SCHOLARS ASSIGNED TO A DUTY ────────────────────────
exports.notifyDutyScholars = (req, res) => {
    const id = req.params.duty_id || req.params.id;
    sendDutyNotifyEmails(id, (err, result) => {
        if (err) {
            const status = err.message === 'Duty not found' ? 404 : 500;
            return res.status(status).json({ error: 'Failed to send duty notifications', detail: String(err) });
        }
        if (result?.error === 'SMTP not configured') {
            return res.status(503).json({ error: 'Email service is not configured.' });
        }
        if (result && result.error) return res.status(502).json(result);
        res.json(result);
    });
};

// ─── APPROVE A ONE-DUTY MAKEUP PERMISSION ────────────────────
// This does not change the scholar's permanent group membership.
exports.getMakeupPermissions = (req, res) => {
    const status = req.query.status || 'approved';
    db.query(`
        SELECT p.*, s.full_name AS scholar_name,
               source.title AS source_duty_title, source.duty_date AS source_duty_date,
               target.title AS makeup_duty_title, target.duty_date AS makeup_duty_date
        FROM duty_makeup_permissions p
        JOIN users s ON s.scholar_id = p.scholar_id
        JOIN duties source ON source.id = p.source_duty_id
        JOIN duties target ON target.id = p.makeup_duty_id
        WHERE p.status = ?
        ORDER BY target.duty_date ASC, s.full_name ASC
    `, [status], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Error fetching makeup permissions' });
        res.json(rows);
    });
};

exports.createMakeupPermission = (req, res) => {
    const { scholar_id, source_duty_id, makeup_duty_id, reason } = req.body;
    if (!scholar_id || !source_duty_id || !makeup_duty_id) {
        return res.status(400).json({ error: 'scholar_id, source_duty_id, and makeup_duty_id are required' });
    }
    if (Number(source_duty_id) === Number(makeup_duty_id)) {
        return res.status(400).json({ error: 'Source and makeup duty must be different' });
    }

    const sourceSql = `
        SELECT da.status, source.duty_date
        FROM duty_attendance da
        JOIN duties source ON source.id = da.duty_id
        WHERE da.duty_id = ? AND da.scholar_id = ?
        ORDER BY da.marked_at DESC LIMIT 1
    `;
    db.query(sourceSql, [source_duty_id, scholar_id], (sourceErr, sourceRows) => {
        if (sourceErr) return res.status(500).json({ error: 'Error checking source duty attendance' });
        if (!sourceRows.length || !['absent', 'excused'].includes(String(sourceRows[0].status).trim().toLowerCase())) {
            return res.status(400).json({ error: 'Scholar must have missed the source duty' });
        }

        const sourceDate = sourceRows[0].duty_date;
        db.query(
            `SELECT id FROM duties
             WHERE id = ? AND duty_date > CURDATE() AND duty_date > ?
               AND duty_date <= DATE_ADD(?, INTERVAL 14 DAY)
               AND status <> 'cancelled'
             LIMIT 1`,
            [makeup_duty_id, sourceDate, sourceDate],
            (targetErr, targetRows) => {
                if (targetErr) return res.status(500).json({ error: 'Error checking makeup duty' });
                if (!targetRows.length) return res.status(400).json({ error: 'Select a non-cancelled duty within 14 days after the missed duty.' });

                db.query(
                    `SELECT id FROM users WHERE scholar_id = ? AND role = 'scholar' AND status = 'active' LIMIT 1`,
                    [scholar_id],
                    (userErr, userRows) => {
                        if (userErr) return res.status(500).json({ error: 'Error checking scholar' });
                        if (!userRows.length) return res.status(404).json({ error: 'Active scholar not found' });

                        const respondWithAssignment = () => {
                            sendMakeupDutyAssignmentEmails(scholar_id, source_duty_id, makeup_duty_id, (notificationErr, notification) => {
                                if (notificationErr) {
                                    console.error('Makeup duty assigned but notification failed:', notificationErr);
                                    return res.status(201).json({
                                        message: 'Makeup duty assigned, but notification could not be sent.',
                                        scholar_id,
                                        makeup_duty_id,
                                        notification: { ok: false, error: 'Notification failed' },
                                    });
                                }
                                if (!notification?.ok) {
                                    console.error('Makeup duty assigned, but some notifications failed:', notification);
                                }
                                res.status(201).json({
                                    message: notification?.ok
                                        ? 'Makeup duty assigned and notifications sent.'
                                        : 'Makeup duty assigned, but one or more notifications could not be sent.',
                                    scholar_id,
                                    makeup_duty_id,
                                    notification,
                                });
                            });
                        };

                        const createPermission = () => db.query(`
                            INSERT INTO duty_makeup_permissions
                                (scholar_id, source_duty_id, makeup_duty_id, reason, status, approved_by, approved_at)
                            VALUES (?, ?, ?, ?, 'approved', ?, NOW())
                            ON DUPLICATE KEY UPDATE
                                source_duty_id = VALUES(source_duty_id), reason = VALUES(reason),
                                status = 'approved', approved_by = VALUES(approved_by), approved_at = NOW(), used_at = NULL
                        `, [scholar_id, source_duty_id, makeup_duty_id, reason || null, req.user.id], (insertErr) => {
                            if (insertErr) return res.status(500).json({ error: 'Failed to assign makeup duty' });
                            respondWithAssignment();
                        });

                        db.query(
                            `UPDATE duty_makeup_permissions
                             SET makeup_duty_id = ?, reason = ?, status = 'approved',
                                 approved_by = ?, approved_at = NOW(), used_at = NULL
                             WHERE scholar_id = ? AND source_duty_id = ? AND status = 'pending'`,
                            [makeup_duty_id, reason || null, req.user.id, scholar_id, source_duty_id],
                            (pendingErr, pendingResult) => {
                                if (pendingErr) return res.status(500).json({ error: 'Failed to assign makeup duty' });
                                if (pendingResult.affectedRows) {
                                    return respondWithAssignment();
                                }
                                createPermission();
                            }
                        );
                    }
                );
            }
        );
    });
};

exports.getMakeupCandidates = async (req, res) => {
    try {
        await markEndedDutyAbsences();
    } catch (error) {
        console.error('[duty-absence] failed to prepare admin makeup candidates:', error.message || error);
        return res.status(500).json({ error: 'Unable to update ended duty attendance.' });
    }
    db.query(`
        SELECT DISTINCT
            da.scholar_id, u.full_name AS scholar_name,
            source.id AS source_duty_id, source.title AS source_duty_title,
            source.duty_date AS source_duty_date, da.status AS source_status,
            pending.makeup_duty_id AS requested_makeup_duty_id, pending.reason
        FROM duty_attendance da
        JOIN users u ON u.scholar_id = da.scholar_id AND u.role = 'scholar' AND u.status = 'active'
        JOIN duties source ON source.id = da.duty_id
        LEFT JOIN (
            SELECT p1.id, p1.scholar_id, p1.source_duty_id, p1.makeup_duty_id, p1.reason
            FROM duty_makeup_permissions p1
            JOIN (
                SELECT scholar_id, source_duty_id, MAX(id) AS id
                FROM duty_makeup_permissions
                WHERE status = 'pending'
                GROUP BY scholar_id, source_duty_id
            ) latest_pending ON latest_pending.id = p1.id
        ) pending ON pending.scholar_id = da.scholar_id AND pending.source_duty_id = da.duty_id
        WHERE da.status IN ('absent', 'excused')
          AND source.duty_date >= DATE_SUB(CURDATE(), INTERVAL 14 DAY)
          AND (
              pending.id IS NOT NULL
              OR NOT EXISTS (
                  SELECT 1 FROM duty_makeup_permissions active_permission
                  WHERE active_permission.scholar_id = da.scholar_id
                    AND active_permission.source_duty_id = da.duty_id
                    AND active_permission.status IN ('approved', 'used')
              )
          )
        ORDER BY source.duty_date DESC, u.full_name ASC
    `, (err, rows) => {
        if (err) return res.status(500).json({ error: 'Error fetching makeup candidates' });
        res.json(rows);
    });
};

// Complete a duty after attendance has been finalized.
exports.completeDuty = (req, res) => {
    const { duty_id } = req.params;
    db.query(
        "UPDATE duties SET status = 'completed' WHERE id = ? AND status IN ('upcoming', 'ongoing')",
        [duty_id],
        (err, result) => {
            if (err) return res.status(500).json({ error: 'Error completing duty' });
            if (!result.affectedRows) return res.status(409).json({ error: 'Duty is already completed, cancelled, or unavailable.' });
            res.json({ message: 'Duty completed', duty_id: Number(duty_id), status: 'completed' });
        }
    );
};