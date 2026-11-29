export const OFFICER_ATTENDANCE_PREFERENCES_KEY = 'appleScholar.officer.attendanceWorkPrefs.v1';
const LEGACY_STAFF_WORK_PREFERENCES_KEY = 'appleScholar.staff.workPrefs.v1';

export const DEFAULT_OFFICER_ATTENDANCE_PREFERENCES = {
  attendanceStatus: 'all',
  pageSize: 10,
  density: 'comfortable',
};

const allowedAttendanceStatuses = new Set(['all', 'present', 'late', 'absent']);
const allowedPageSizes = new Set([10, 20, 50]);
const allowedDensities = new Set(['comfortable', 'compact']);

export const readOfficerAttendancePreferences = () => {
  const savedValue = localStorage.getItem(OFFICER_ATTENDANCE_PREFERENCES_KEY);
  const legacyValue = localStorage.getItem(LEGACY_STAFF_WORK_PREFERENCES_KEY);
  const parsed = JSON.parse(savedValue || legacyValue || '{}');
  const saved = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  const preferences = {
    attendanceStatus: allowedAttendanceStatuses.has(saved.attendanceStatus)
      ? saved.attendanceStatus
      : DEFAULT_OFFICER_ATTENDANCE_PREFERENCES.attendanceStatus,
    pageSize: allowedPageSizes.has(Number(saved.pageSize))
      ? Number(saved.pageSize)
      : DEFAULT_OFFICER_ATTENDANCE_PREFERENCES.pageSize,
    density: allowedDensities.has(saved.density)
      ? saved.density
      : DEFAULT_OFFICER_ATTENDANCE_PREFERENCES.density,
  };
  if (!savedValue && legacyValue) {
    localStorage.setItem(OFFICER_ATTENDANCE_PREFERENCES_KEY, JSON.stringify(preferences));
  }
  return preferences;
};

export const writeOfficerAttendancePreferences = preferences => {
  localStorage.setItem(OFFICER_ATTENDANCE_PREFERENCES_KEY, JSON.stringify(preferences));
};
