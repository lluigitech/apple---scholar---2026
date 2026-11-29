const express = require('express');
const router  = express.Router();
const staff   = require('../../controllers/staffController');
const duty    = require('../../controllers/dutyController');
const { verifyToken, requireRole } = require('../../middleware/authMiddleware');

router.use(verifyToken);
router.use(requireRole(['admin', 'officer']));

// Scholars
router.get('/pending', requireRole(['admin', 'officer']), staff.getPendingScholars);

router.get('/activities', staff.reportActivities);

// Officer attendance operations
router.get   ('/attendance/summary/today', requireRole(['officer', 'admin'], { action: 'VIEW_ATTENDANCE', resourceType: 'attendance' }), staff.getAttendanceSummary);
router.get   ('/attendance',               requireRole(['officer', 'admin'], { action: 'VIEW_ATTENDANCE', resourceType: 'attendance' }), staff.getAllAttendance);
router.get   ('/attendance/:id',           requireRole(['officer', 'admin'], { action: 'VIEW_ATTENDANCE', resourceType: 'attendance' }), staff.getAttendanceById);
router.post  ('/attendance',               requireRole(['officer', 'admin'], { action: 'RECORD_ATTENDANCE', resourceType: 'attendance' }), staff.addAttendance);
router.post  ('/attendance/qr',            requireRole(['officer', 'admin'], { action: 'RECORD_ATTENDANCE', resourceType: 'attendance' }), staff.qrAttendance);
router.patch ('/attendance/:id/toggle',    requireRole(['officer', 'admin'], { action: 'UPDATE_ATTENDANCE', resourceType: 'attendance' }), staff.toggleAttendance);
router.put   ('/attendance/:id',           requireRole(['officer', 'admin'], { action: 'UPDATE_ATTENDANCE', resourceType: 'attendance' }), staff.updateAttendance);
router.delete('/attendance/:id',           requireRole(['admin'], { action: 'DELETE_ATTENDANCE', resourceType: 'attendance' }), staff.deleteAttendance);

// Reports
router.get('/reports/duty-attendance', requireRole(['officer', 'admin'], { action: 'VIEW_ATTENDANCE', resourceType: 'attendance' }), staff.reportDutyAttendance);
router.get('/reports/submissions',     requireRole(['admin', 'officer'], { action: 'VIEW_LETTER', resourceType: 'submission_report' }), staff.reportSubmissions);
router.get('/reports/requirements',    requireRole(['admin']), staff.reportRequirements);
router.get('/reports/activities',      requireRole(['officer', 'admin'], { action: 'VIEW_ATTENDANCE', resourceType: 'attendance' }), staff.reportActivities);

// ── Scholar Groups (Admin-controlled; officers may read assigned groups) ──
router.get ('/groups',                          requireRole(['officer', 'admin']), staff.getGroups);
router.get ('/makeup-request-data',              requireRole(['officer']), staff.getMakeupRequestData);
router.post  ('/groups',                          verifyToken, requireRole(['admin']), staff.createGroup);
router.get   ('/groups/:group_id/members',        verifyToken, requireRole(['admin']), staff.getGroupMembers);
router.post  ('/groups/:group_id/members',        verifyToken, requireRole(['admin']), staff.addGroupMembers);
router.delete('/groups/:group_id/members/:scholar_id', verifyToken, requireRole(['admin']), staff.removeGroupMember);
router.get   ('/scholars-ungrouped',              verifyToken, requireRole(['admin']), staff.getUngroupedScholars);
router.get   ('/scholars-with-groups',            verifyToken, requireRole(['admin']), staff.getAllScholarsWithGroups);

// ── Duty <-> Group Assignment (admin-managed; officers may operate duties) ──
router.post  ('/duties/assign-group',             verifyToken, requireRole(['admin']), duty.assignDutyToGroup);
router.get   ('/duties/makeup-permissions',       verifyToken, requireRole(['admin']), duty.getMakeupPermissions);
router.get   ('/duties/makeup-candidates',         verifyToken, requireRole(['admin']), duty.getMakeupCandidates);
router.post  ('/duties/makeup-permissions',       verifyToken, requireRole(['admin']), duty.createMakeupPermission);
router.get   ('/duties/:duty_id/groups',          duty.ensureOfficerDutyScope, duty.getDutyGroups);
router.delete('/duties/:duty_id/groups/:group_id', verifyToken, requireRole(['admin']), duty.unassignDutyFromGroup);
router.get   ('/duties/:duty_id/qr',              duty.ensureOfficerDutyScope, duty.getDutyQR);
router.get   ('/duties/:duty_id/scholars',        duty.ensureOfficerDutyScope, duty.getDutyScholars);
router.post  ('/duties/:duty_id/notify',          verifyToken, requireRole(['admin']), duty.notifyDutyScholars);
router.post  ('/duties/:duty_id/attendance/bulk', requireRole(['admin', 'officer'], { action: 'UPDATE_ATTENDANCE', resourceType: 'attendance' }), duty.ensureOfficerDutyScope, duty.bulkMarkAttendance);
router.post('/duties/:duty_id/attendance/:scholar_id/checkout', requireRole(['admin', 'officer'], { action: 'UPDATE_ATTENDANCE', resourceType: 'attendance' }), duty.ensureOfficerDutyScope, duty.checkOutScholarAttendance);
router.post  ('/duties/:duty_id/complete', requireRole(['officer', 'admin']), duty.ensureOfficerDutyScope, duty.completeDuty);

module.exports = router;