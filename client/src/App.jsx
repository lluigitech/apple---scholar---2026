import { useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useParams } from 'react-router-dom';
import AuthProvider from './context/AuthProvider';
import { ROLE_HOME, useAuth } from './context/auth';
import LandingPage from './pages/LandingPage';
import Login from './pages/Login';
import AccountSetupScholar from './pages/AccountSetupScholar';
import AccountSetup from './pages/AccountSetup';
import ForgotPassword from './pages/ForgotPassword';
import LegalInfoPage from './pages/LegalInfoPage';

// 📂 Administrator Pages
// 📂 Admin Pages
import AdminDashboard from './pages/Admin/AdminDashboard';
import AdminReports from './pages/Admin/AdminReports';
import AdminAnnouncement from './pages/Admin/AdminAnnouncement';
import ComplianceManager from './pages/Admin/SettingsComponent/ComplianceManager';
import BackupRecovery from './pages/Admin/SettingsComponent/BackupRecovery';
import SecurityAuditLogs from './pages/Admin/SettingsComponent/SecurityAuditLogs';
import ArchiveManagement from './pages/Admin/SettingsComponent/ArchiveManagement';
import UserManagement from './pages/Admin/UserManagement';
import AdminAnalytics from './pages/Admin/AdminAnalytics';
import TeamAssignments from './pages/Admin/TeamAssignments';
import AdminTaskAssignmentBoard from './pages/Admin/AdminTaskAssignmentBoard';
import ScholarProfileView from './pages/Admin/ScholarProfileView';
import MonthlyReportYearLevelPage from './pages/Admin/MonthlyReportYearLevelPage';
import DonorReportingCenter from './pages/Admin/DonorReportingCenter';
import AdminLayout from './components/Admin/AdminLayout';
import FlaggedScholars from './pages/Admin/FlaggedScholars';

// 📂 Officer Pages
import OfficerLayout from './components/Officer/OfficerLayout';
import OfficerDashboard from './pages/Officer/OfficerDashboard';
import OfficerManualValidation from './pages/Officer/OfficerManualValidation';
import OfficerAnalytics from './pages/Officer/OfficerAnalytics';
import OfficerAnnouncements from './pages/Officer/OfficerAnnouncements';
import OfficerReports from './pages/Officer/OfficerReports';
import OfficerTaskAssignment from './pages/Officer/OfficerTaskAssignment';
import OfficerSettings from './pages/Officer/OfficerSettings';
import OfficerDutyAssignment from './pages/Officer/OfficerDutyAssignment';
import OfficerDutyAttendance from './pages/Officer/OfficerDutyAttendance';
import AdminDutyAssignment from './pages/Admin/AdminDutyAssignment';
import AdminSettings from './pages/Admin/AdminSettings';

// 📂 Scholar Pages
import ScholarLayout from './components/Scholar/ScholarLayout';
import ScholarDashboard from './pages/Scholar/ScholarDashboard';
import MonthlyLetterLeaderboard from './pages/Scholar/MonthlyLetterLeaderboard';
import Submission from './pages/Scholar/Submission';
import ScholarAnnouncements from './pages/Scholar/ScholarAnnouncements';
import DutyParticipation from './pages/Scholar/DutyParticipation';
import ScholarSettings from './pages/Scholar/ScholarSettings';
import RequirementsChecklist from './pages/Scholar/RequirementsChecklist';
import ScholarGrades from './components/Scholar/SubmissionPage/ScholarGrades';
import OfflineIndicator from './components/shared/OfflineIndicator';

const SessionStatus = ({ message, onRetry }) => (
  <div role="status" className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
    <p>{message}</p>
    {onRetry && <button type="button" onClick={onRetry} className="underline">Retry</button>}
  </div>
);

// 🔒 Route Guard
const ProtectedRoute = ({ children, allowedRoles }) => {
  const { status, user, refreshSession } = useAuth();
  if (status === 'checking') return <SessionStatus message="Verifying your session..." />;
  if (status === 'unavailable') {
    return <SessionStatus message="Unable to verify your session. Check your connection and try again." onRetry={refreshSession} />;
  }
  if (status !== 'authenticated' || !user) return <Navigate to="/login" replace />;
  if (user.must_change_password) {
    return <Navigate to="/account/setup" replace />;
  }
  const role = user.role?.toLowerCase();
  const allowed = Array.isArray(allowedRoles)
    ? allowedRoles.map(r => r.toLowerCase()).includes(role)
    : role === allowedRoles.toLowerCase();
  if (!allowed) return <Navigate to={ROLE_HOME[role] || '/'} replace />;
  return children;
};

const LoginRoute = () => {
  const { status, logout } = useAuth();
  const logoutStarted = useRef(false);
  const [logoutAttempted, setLogoutAttempted] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    if (!['authenticated', 'unavailable'].includes(status) || logoutStarted.current) return;
    logoutStarted.current = true;
    setLogoutAttempted(true);
    setIsSigningOut(true);
    void logout().finally(() => setIsSigningOut(false));
  }, [status, logout]);

  if (status === 'checking' && !logoutAttempted) {
    return <SessionStatus message="Verifying your session..." />;
  }
  if (isSigningOut || (
    !logoutAttempted && ['authenticated', 'unavailable'].includes(status)
  )) {
    return <SessionStatus message="Signing out your current session before showing login..." />;
  }
  return <Login />;
};

const AccountSetupRoute = () => {
  const { status, user, refreshSession } = useAuth();
  if (status === 'checking') return <SessionStatus message="Verifying your session..." />;
  if (status === 'unavailable') return <SessionStatus message="Unable to verify your session. Check your connection and try again." onRetry={refreshSession} />;
  const role = user?.role?.toLowerCase();
  if (status !== 'authenticated' || !user || !ROLE_HOME[role]) return <Navigate to="/login" replace />;
  if (!user.must_change_password) return <Navigate to={ROLE_HOME[role]} replace />;
  return role === 'scholar' ? <AccountSetupScholar /> : <AccountSetup />;
};

// 🔑 Key wrapper — forces full remount when scholar :id changes
// Without this, React reuses the same component instance when navigating
// between scholars, so useEffect doesn't re-fire and the old data stays.
const KeyedScholarProfile = () => {
  const { id } = useParams();
  return <ScholarProfileView key={id} />;
};

function App() {
  return (
    <div className="min-h-screen font-sans selection:bg-cyan-500/30">
      <OfflineIndicator />
      <Router>
        <AuthProvider>
        <Routes>
          {/* Public */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/account/setup" element={<AccountSetupRoute />} />
          <Route path="/privacy" element={<LegalInfoPage />} />
          <Route path="/terms" element={<LegalInfoPage />} />

          {/* 🛡️ ADMIN ROUTES */}
          <Route path="/admin" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><AdminDashboard /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/users" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><UserManagement /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/flagged" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><FlaggedScholars portalLabel="Admin Portal" /></AdminLayout>
            </ProtectedRoute>
          } />

          {/* ✅ FIXED: KeyedScholarProfile forces remount on id change */}
          <Route path="/admin/scholars/:id" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><KeyedScholarProfile /></AdminLayout>
            </ProtectedRoute>
          } />

          <Route path="/admin/compliance" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><ComplianceManager /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/backup-recovery" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><BackupRecovery /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/announcements" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><AdminAnnouncement /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/notifications" element={
            <ProtectedRoute allowedRoles="admin">
              <Navigate to="/admin/settings?tab=notifications" replace />
            </ProtectedRoute>
          } />
          <Route path="/admin/reports" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><AdminReports /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/letter-leaderboard" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><MonthlyLetterLeaderboard /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/reports/:month/:yearLevel" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><MonthlyReportYearLevelPage /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/donor" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><DonorReportingCenter /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/security" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><SecurityAuditLogs /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/archive" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><ArchiveManagement /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/analytics" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><AdminAnalytics /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/team-assignments" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><TeamAssignments /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/task-assignment" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><AdminTaskAssignmentBoard /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/duty-assignment" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><AdminDutyAssignment /></AdminLayout>
            </ProtectedRoute>
          } />
          <Route path="/admin/settings" element={
            <ProtectedRoute allowedRoles="admin">
              <AdminLayout><AdminSettings /></AdminLayout>
            </ProtectedRoute>
          } />

          {/* 🛡️ OFFICER ROUTES */}
          <Route path="/officer" element={
            <ProtectedRoute allowedRoles="officer">
              <OfficerLayout />
            </ProtectedRoute>
          }>
            <Route index element={<OfficerDashboard />} />
            <Route path="validation" element={<OfficerManualValidation />} />
            <Route path="analytics" element={<OfficerAnalytics />} />
            <Route path="announcements" element={<OfficerAnnouncements />} />
            <Route path="communication" element={<Navigate to="/officer/announcements" replace />} />
            <Route path="reports" element={<OfficerReports />} />
            <Route path="task-assignment" element={<OfficerTaskAssignment />} />
            <Route path="duty-assignment" element={<OfficerDutyAssignment />} />
            <Route path="duty-attendance" element={<OfficerDutyAttendance />} />
            <Route path="attendance-reports" element={<Navigate to="/officer/reports" replace />} />
            <Route path="settings" element={<OfficerSettings />} />
          </Route>

          <Route path="/staff/*" element={<Navigate to="/officer" replace />} />

          {/* 🛡️ SCHOLAR ROUTES */}
          <Route path="/scholar" element={
            <ProtectedRoute allowedRoles="scholar">
              <ScholarLayout />
            </ProtectedRoute>
          }>
            <Route index element={<ScholarDashboard />} />
            <Route path="leaderboard" element={<MonthlyLetterLeaderboard />} />
            <Route path="submission" element={<Submission />} />
            <Route path="checklist" element={<RequirementsChecklist />} />
            <Route path="announcements" element={<ScholarAnnouncements />} />
            <Route path="profile" element={<Navigate to="/scholar" replace />} />
            <Route path="duties" element={<DutyParticipation />} />
            <Route path="settings" element={<ScholarSettings />} />
            <Route path="grades" element={<ScholarGrades />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </AuthProvider>
      </Router>
    </div>
  );
}

export default App;