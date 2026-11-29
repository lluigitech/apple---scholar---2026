import { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import OfficerNotifications from '../../components/Officer/OfficerNotifications';
import OfficerOperationsOverview from './OfficerOperationsOverview';
import { API_BASE } from '../../components/Officer/Reports/ReportsHelpers';
import {
  Users, Clock, CheckCircle, XCircle, TrendingUp,
  Calendar, FileCheck, AlertTriangle, FileText, CalendarDays,
  BarChart3, Megaphone, ChevronRight,
} from 'lucide-react';

// ── Apple Scholar tokens — same as Manual Validation, Reports and Duty Assignment ──
const BG       = '#F7F4EE';
const SURFACE  = '#FFFDF9';
const BORDER   = '#E7D8C7';
const MAROON   = '#6D2140';
const GOLD     = '#A9784E';
const INK      = '#241512';
const INK_SOFT = '#5C4E42';
const MUTED    = '#8A7A68';
const SUCCESS  = '#2F855A';
const WARNING  = '#D97706';
const DANGER   = '#B91C1C';
const PAPER    = '#FCF9F4';
const TINT     = '#F3E7EC';
const RADIUS   = 16;
const SHADOW_CARD   = '0 1px 2px rgba(36,21,18,0.05), 0 6px 18px -12px rgba(109,33,64,0.18)';
const SHADOW_HEADER = '0 12px 28px -20px rgba(36,21,18,0.22)';

// Existing Officer Announcements route — must match the path registered in your router.
const OFFICER_ANNOUNCEMENTS_PATH = '/officer/announcements';

const serif = { fontFamily: "'Lora', serif" };
const sans  = { fontFamily: "'Inter', sans-serif" };
const mono  = { fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace" };

const card = { background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS, boxShadow: SHADOW_CARD };

function SkeletonBox({ h = 16, w = '100%', radius = 8 }) {
  return <div className="animate-pulse" style={{ height: h, width: w, borderRadius: radius, background: `${BORDER}88` }} />;
}

const parseDueDate = value => {
  const date = value instanceof Date ? value : new Date(`${String(value || '').slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatTaskDueDate = value => {
  const date = parseDueDate(value);
  return date
    ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Due date unavailable';
};

// "Today", "Tomorrow", "In 5 days" — with a colour that gets warmer as it gets closer
const getDueBadge = value => {
  const date = parseDueDate(value);
  if (!date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((date.getTime() - today.getTime()) / 86400000);
  if (days < 0) return { label: 'Overdue', color: DANGER };
  if (days === 0) return { label: 'Today', color: DANGER };
  if (days === 1) return { label: 'Tomorrow', color: WARNING };
  if (days <= 3) return { label: `In ${days} days`, color: WARNING };
  return { label: `In ${days} days`, color: MUTED };
};

// Shared panel shell: icon chip + serif title + description, then a divider.
function Panel({ icon: Icon, title, description, children, className = '', action = null }) {
  return (
    <section className={`min-w-0 ${className}`} style={{ ...card, overflow: 'hidden' }}>
      <div className="flex items-start gap-3 px-4 py-4 sm:px-5" style={{ borderBottom: `1px solid ${BORDER}` }}>
        <span className="inline-flex flex-shrink-0 items-center justify-center rounded-full" style={{ width: 36, height: 36, background: TINT, color: MAROON }}>
          <Icon size={17} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 style={{ ...serif, fontSize: '1.05rem', fontWeight: 700, color: INK, lineHeight: 1.25 }}>{title}</h2>
          {description && <p style={{ ...sans, fontSize: '0.76rem', color: MUTED, marginTop: 2, lineHeight: 1.5 }}>{description}</p>}
        </div>
        {action && <div className="flex-shrink-0">{action}</div>}
      </div>
      <div className="px-4 py-4 sm:px-5">{children}</div>
    </section>
  );
}

const PillLink = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="od-btn inline-flex items-center gap-1 rounded-full"
    style={{ ...sans, fontSize: '0.72rem', fontWeight: 700, color: MAROON, padding: '6px 12px', border: `1px solid ${BORDER}`, background: SURFACE, cursor: 'pointer', whiteSpace: 'nowrap' }}>
    {children}
  </button>
);

const EmptyNote = ({ icon: Icon, title, text }) => (
  <div className="flex flex-col items-center justify-center py-8 text-center">
    <Icon size={28} className="mb-2" style={{ color: BORDER }} />
    <p style={{ ...serif, fontSize: '0.98rem', fontWeight: 600, color: INK }}>{title}</p>
    {text && <p style={{ ...sans, fontSize: '0.76rem', color: MUTED, marginTop: 3 }}>{text}</p>}
  </div>
);

// ─── Summary cards ─────────────────────────────────────────────────────────

function StatisticsCards({ loading, totalScholars, pending, approved, rejected, onNavigate }) {
  const cards = [
    { label: 'Total Scholars', value: totalScholars, sub: 'Assigned to you', icon: Users, color: MAROON },
    { label: 'Pending Review', value: pending, sub: 'Open Manual Validation', icon: Clock, color: WARNING, path: '/officer/validation' },
    { label: 'Approved', value: approved, sub: 'Verified submissions', icon: CheckCircle, color: SUCCESS },
    { label: 'Rejected', value: rejected, sub: 'Returned for revision', icon: XCircle, color: DANGER },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {cards.map((c) => {
        const Tag = c.path ? 'button' : 'div';
        return (
          <Tag
            key={c.label}
            type={c.path ? 'button' : undefined}
            onClick={c.path ? () => onNavigate(c.path) : undefined}
            className={`min-w-0 text-left ${c.path ? 'od-hover' : ''}`}
            style={{ ...card, padding: '16px 18px', cursor: c.path ? 'pointer' : 'default', width: '100%' }}
          >
            <div className="flex items-center gap-3.5">
              <span className="flex flex-shrink-0 items-center justify-center rounded-full" style={{ width: 42, height: 42, background: `${c.color}14`, color: c.color }}>
                <c.icon size={19} strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p style={{ ...sans, fontSize: '0.74rem', fontWeight: 600, color: MUTED }}>{c.label}</p>
                {loading
                  ? <div style={{ margin: '5px 0' }}><SkeletonBox h={26} w={48} /></div>
                  : <p style={{ ...serif, fontSize: '1.7rem', fontWeight: 700, color: INK, lineHeight: 1.1 }}>{c.value}</p>}
                <p className="truncate" style={{ ...sans, fontSize: '0.7rem', color: MUTED, marginTop: 1 }}>{c.sub}</p>
              </div>
            </div>
          </Tag>
        );
      })}
    </div>
  );
}

// ─── Quick actions — compact list in the side column ───────────────────────

function QuickActions({ onNavigate }) {
  const actions = [
    { label: 'Manual Validation', hint: 'Review pending submissions', icon: FileCheck, path: '/officer/validation', color: MAROON },
    { label: 'Task Progress', hint: 'Track deadlines and submissions', icon: Calendar, path: '/officer/task-assignment', color: WARNING },
    { label: 'Reports', hint: 'Compliance, letters and attendance', icon: BarChart3, path: '/officer/reports', color: GOLD },
    { label: 'Summary Report', hint: 'Generate a summary', icon: FileText, path: '/officer/summary-report', color: SUCCESS },
  ];

  return (
    <Panel icon={FileCheck} title="Quick Actions" description="Jump to your most-used pages.">
      <nav aria-label="Quick actions" className="flex flex-col" style={{ margin: '-4px -8px' }}>
        {actions.map((a) => (
          <button
            key={a.path}
            type="button"
            onClick={() => onNavigate(a.path)}
            className="od-hover od-btn flex min-w-0 items-center gap-3 rounded-xl px-2 py-2.5 text-left"
            style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
          >
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full" style={{ background: `${a.color}14`, color: a.color }}>
              <a.icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate" style={{ ...sans, fontSize: '0.84rem', fontWeight: 600, color: INK }}>{a.label}</span>
              <span className="block truncate" style={{ ...sans, fontSize: '0.72rem', color: MUTED, marginTop: 1 }}>{a.hint}</span>
            </span>
            <ChevronRight size={15} style={{ color: GOLD, flexShrink: 0 }} />
          </button>
        ))}
      </nav>
    </Panel>
  );
}

// ─── Compliance (main panel) ───────────────────────────────────────────────

function ComplianceSeal({ loading, error, tasks }) {
  return (
    <Panel icon={TrendingUp} title="Scholar Compliance" description="Latest Monthly Letter task and active Report Card, COR, and Other Documents tasks." className="h-full">
      {loading ? (
        <div className="flex flex-col gap-4">
          <SkeletonBox h={72} radius={12} />
          <SkeletonBox h={72} radius={12} />
        </div>
      ) : error ? (
        <p style={{ ...sans, fontSize: '0.8rem', color: DANGER }}>Couldn&apos;t load task compliance. It will retry automatically.</p>
      ) : tasks.length === 0 ? (
        <EmptyNote icon={TrendingUp} title="No active tasks" text="Compliance progress will show here once a task is active." />
      ) : (
        <ul className="flex flex-col">
          {tasks.map((task, index) => {
            const stats = [
              { label: 'Submitted', value: task.submitted, color: SUCCESS },
              { label: 'Pending', value: task.pending, color: WARNING },
              { label: 'Not submitted', value: task.notSubmitted, color: DANGER },
            ];
            const total = stats.reduce((sum, stat) => sum + stat.value, 0);
            const submittedPct = total > 0 ? Math.round((task.submitted / total) * 100) : 0;

            return (
              <li key={task.task_id} className="min-w-0" style={{ padding: index === 0 ? '0 0 16px' : '16px 0', borderTop: index === 0 ? 'none' : `1px solid ${BORDER}` }}>
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 style={{ ...serif, fontSize: '0.96rem', fontWeight: 600, color: INK, overflowWrap: 'anywhere' }}>
                      {task.title || task.type}
                    </h3>
                    <p style={{ ...sans, fontSize: '0.72rem', color: MUTED, marginTop: 3, lineHeight: 1.5 }}>
                      {task.type === 'Monthly Report' ? 'Monthly Letter · Latest task' : task.type}
                      {' · '}Due {formatTaskDueDate(task.due_date)} · Task #{task.task_id}
                    </p>
                  </div>
                  <span className="flex-shrink-0 text-right" style={{ ...serif, fontSize: '1.35rem', fontWeight: 700, color: MAROON, lineHeight: 1 }}>
                    {submittedPct}%
                    <span className="block" style={{ ...sans, fontSize: '0.62rem', fontWeight: 500, color: MUTED, marginTop: 3 }}>submitted</span>
                  </span>
                </div>

                <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full" style={{ background: '#EFE5D8' }} role="img" aria-label={`${task.title || task.type}: submitted, pending, and not submitted`}>
                  {total > 0 && stats.map(stat => stat.value > 0 && (
                    <div key={stat.label} style={{ width: `${(stat.value / total) * 100}%`, background: stat.color }} />
                  ))}
                </div>

                <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1">
                  {stats.map(stat => (
                    <span key={stat.label} className="inline-flex items-center gap-1.5" style={{ ...sans, fontSize: '0.74rem', color: MUTED }}>
                      <span className="inline-block rounded-full" style={{ width: 8, height: 8, background: stat.color }} />
                      {stat.label}
                      <strong style={{ ...mono, fontSize: '0.74rem', fontWeight: 600, color: INK }}>{stat.value}</strong>
                    </span>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ─── UpcomingDeadlines ─────────────────────────────────────────────────────

function UpcomingDeadlines({ loading, deadlines, onNavigate }) {
  return (
    <Panel
      icon={Calendar}
      title="Upcoming Deadlines"
      description="Next tasks due for your scholars."
      action={<PillLink onClick={() => onNavigate('/officer/task-assignment')}>Manage <ChevronRight size={13} /></PillLink>}
    >
      {loading ? (
        <div className="flex flex-col gap-2.5">
          {[1, 2, 3, 4].map(i => <SkeletonBox key={i} h={48} radius={12} />)}
        </div>
      ) : deadlines.length === 0 ? (
        <EmptyNote icon={Calendar} title="No upcoming deadlines" />
      ) : (
        <ul>
          {deadlines.slice(0, 5).map((d, i) => {
            const dueValue = d.due_date || d.date;
            const dueDate = parseDueDate(dueValue);
            const badge = getDueBadge(dueValue);
            return (
              <li key={d.task_id ?? d.id ?? i} className="flex items-center gap-3 py-2.5" style={{ borderTop: i === 0 ? 'none' : `1px solid ${BORDER}` }}>
                <span className="flex flex-shrink-0 flex-col items-center justify-center" style={{ width: 42, height: 46, borderRadius: 10, background: TINT, color: MAROON }}>
                  <span style={{ ...sans, fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', lineHeight: 1 }}>
                    {dueDate ? dueDate.toLocaleDateString('en-US', { month: 'short' }) : '—'}
                  </span>
                  <span style={{ ...serif, fontSize: '1.05rem', fontWeight: 700, lineHeight: 1.2 }}>
                    {dueDate ? dueDate.getDate() : ''}
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate" style={{ ...sans, fontSize: '0.82rem', fontWeight: 600, color: INK }}>{d.title || d.name}</p>
                  <p style={{ ...sans, fontSize: '0.7rem', color: MUTED, marginTop: 2 }}>{formatTaskDueDate(dueValue)}</p>
                </div>
                {badge && (
                  <span className="flex-shrink-0 rounded-full px-2.5 py-1" style={{ ...sans, fontSize: '0.64rem', fontWeight: 700, color: badge.color, background: `${badge.color}14`, border: `1px solid ${badge.color}35` }}>
                    {badge.label}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ─── RecentAnnouncements ───────────────────────────────────────────────────

const PRIORITY_STYLES = {
  critical: { label: 'Critical', color: DANGER },
  important: { label: 'Important', color: WARNING },
  info: { label: 'Info', color: GOLD },
};

const getRecentAnnouncements = (list, limit = 3) => {
  const time = item => {
    const t = new Date(item?.created_at).getTime();
    return Number.isNaN(t) ? -Infinity : t;
  };
  return [...list].sort((a, b) => time(b) - time(a)).slice(0, limit);
};

const formatAnnouncementDate = value => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
};

const roleLabel = role => {
  const text = String(role || '').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
};

const clamp = lines => ({ display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' });

function RecentAnnouncements({ loading, error, announcements, onNavigate, onRetry }) {
  const recent = getRecentAnnouncements(announcements);
  const goToAnnouncements = () => onNavigate(OFFICER_ANNOUNCEMENTS_PATH);

  return (
    <Panel
      icon={Megaphone}
      title="Recent Announcements"
      description="Latest updates from the administration and staff."
      action={<PillLink onClick={goToAnnouncements}>View all <ChevronRight size={13} /></PillLink>}
    >
      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {[1, 2, 3].map(i => <SkeletonBox key={i} h={128} radius={12} />)}
        </div>
      ) : error && recent.length === 0 ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5"
          style={{ border: '1px solid #FECACA', background: '#FEF2F2', ...sans, fontSize: '0.78rem', fontWeight: 600, color: DANGER }}>
          <span className="flex items-center gap-2"><AlertTriangle size={14} className="flex-shrink-0" />Announcements could not be loaded.</span>
          <button type="button" onClick={onRetry} style={{ ...sans, fontSize: '0.74rem', fontWeight: 700, color: DANGER, background: 'none', border: 'none', textDecoration: 'underline', cursor: 'pointer' }}>Retry</button>
        </div>
      ) : recent.length === 0 ? (
        <EmptyNote icon={Megaphone} title="No announcements yet" text="New announcements will appear here when they are published." />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {recent.map((a, i) => {
              const priority = PRIORITY_STYLES[String(a.priority || '').toLowerCase()];
              const source = [a.created_by_name, roleLabel(a.created_by_role)].filter(Boolean).join(' · ');
              const date = formatAnnouncementDate(a.created_at);
              return (
                <button key={a.id ?? i} type="button" onClick={goToAnnouncements}
                  className="od-hover od-btn flex h-full min-w-0 flex-col rounded-xl p-4 text-left"
                  style={{ border: `1px solid ${BORDER}`, background: BG, cursor: 'pointer' }}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    {priority ? (
                      <span style={{ ...sans, fontSize: '0.66rem', fontWeight: 700, color: priority.color, background: `${priority.color}14`, border: `1px solid ${priority.color}35`, borderRadius: 999, padding: '2px 10px' }}>
                        {priority.label}
                      </span>
                    ) : <span />}
                    <ChevronRight size={14} style={{ color: GOLD, flexShrink: 0 }} />
                  </div>
                  <p style={{ ...serif, fontSize: '0.96rem', fontWeight: 600, color: INK, lineHeight: 1.3, ...clamp(2) }}>
                    {a.title || 'Untitled announcement'}
                  </p>
                  {a.content && (
                    <p style={{ ...sans, fontSize: '0.78rem', color: INK_SOFT, marginTop: 6, lineHeight: 1.55, ...clamp(3) }}>
                      {a.content}
                    </p>
                  )}
                  {(source || date) && (
                    <p className="mt-auto" style={{ ...sans, fontSize: '0.7rem', color: MUTED, paddingTop: 10 }}>
                      {source}{source && date ? ' · ' : ''}{date}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
          {error && (
            <p style={{ ...sans, fontSize: '0.72rem', color: MUTED, marginTop: 10 }}>Couldn&apos;t refresh announcements. Showing the last loaded ones.</p>
          )}
        </>
      )}
    </Panel>
  );
}

// ─── Main OfficerDashboard ─────────────────────────────────────────────────

const authHeader = () => {
  const token = localStorage.getItem('token');
  return { Authorization: `Bearer ${token}` };
};

const OfficerDashboard = () => {
  const name = localStorage.getItem('name');
  const navigate = useNavigate();
  const fetchInProgress = useRef(false);

  const [submissions, setSubmissions] = useState([]);
  const [validationCounts, setValidationCounts] = useState({ newSubmissions: 0, pendingReviews: 0 });
  const [scholars, setScholars] = useState([]);
  const [taskCompliance, setTaskCompliance] = useState([]);
  const [taskComplianceError, setTaskComplianceError] = useState(false);
  const [deadlines, setDeadlines] = useState([]);
  const [complianceReminders, setComplianceReminders] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [announcementsError, setAnnouncementsError] = useState(false);
  const [notificationDataError, setNotificationDataError] = useState(false);
  const [notificationPreferences, setNotificationPreferences] = useState({
    new_submissions: true,
    pending_reviews: true,
    deadlines: true,
    announcements: true,
  });
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchData = useCallback(async (showLoading = false) => {
    if (fetchInProgress.current) return;
    fetchInProgress.current = true;
    if (showLoading) setLoading(true);

    try {
      const endpoints = [
        ['submissions', `${API_BASE}/submission/all`],
        ['validationQueue', `${API_BASE}/submission/scholar-view`],
        ['scholars', `${API_BASE}/staff/pending`],
        ['tasks', `${API_BASE}/tasks`],
        ['taskCompliance', `${API_BASE}/officer/reports/task-compliance`],
        ['complianceReminders', `${API_BASE}/officer/notifications/compliance-due`],
        ['announcements', `${API_BASE}/officer/announcements`],
        ['preferences', `${API_BASE}/officer/settings/notifications`],
      ];
      const results = await Promise.allSettled(
        endpoints.map(([, url]) => axios.get(url, { headers: authHeader() }))
      );
      const data = {};
      results.forEach((result, index) => {
        const [key] = endpoints[index];
        if (result.status === 'fulfilled') {
          data[key] = result.value.data;
        } else {
          console.error(`Failed to refresh Officer dashboard ${key}:`, result.reason);
        }
      });

      const announcementsIndex = endpoints.findIndex(([key]) => key === 'announcements');
      setAnnouncementsError(results[announcementsIndex]?.status === 'rejected');
      const taskComplianceIndex = endpoints.findIndex(([key]) => key === 'taskCompliance');
      setTaskComplianceError(results[taskComplianceIndex]?.status === 'rejected');
      setNotificationDataError(
        ['validationQueue', 'complianceReminders', 'announcements', 'preferences']
          .some(key => results[endpoints.findIndex(([endpointKey]) => endpointKey === key)]?.status === 'rejected')
      );

      if (Array.isArray(data.submissions)) setSubmissions(data.submissions);
      if (Array.isArray(data.scholars)) setScholars(data.scholars);
      if (Array.isArray(data.taskCompliance)) setTaskCompliance(data.taskCompliance);
      if (Array.isArray(data.announcements)) setAnnouncements(data.announcements);
      if (data.preferences && typeof data.preferences === 'object') setNotificationPreferences(data.preferences);

      if (Array.isArray(data.validationQueue)) {
        const items = data.validationQueue.flatMap(scholar =>
          ['monthly_letters', 'report_cards', 'cors', 'other_documents', 'grades']
            .flatMap(category => Array.isArray(scholar[category]) ? scholar[category] : [])
        );
        setValidationCounts({
          newSubmissions: items.filter(item => String(item.status || '').toLowerCase() === 'pending').length,
          pendingReviews: items.filter(item => String(item.status || '').toLowerCase() === 'under_review').length,
        });
      }

      if (Array.isArray(data.complianceReminders)) setComplianceReminders(data.complianceReminders);
      if (Array.isArray(data.tasks)) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        setDeadlines(data.tasks.filter(task => {
          if (!task.due_date) return false;
          const dueDate = task.due_date instanceof Date
            ? new Date(task.due_date.getFullYear(), task.due_date.getMonth(), task.due_date.getDate())
            : new Date(`${String(task.due_date).slice(0, 10)}T00:00:00`);
          return !Number.isNaN(dueDate.getTime()) && dueDate >= today;
        }));
      }
    } catch (error) {
      console.error('Failed to process Officer dashboard refresh:', error);
    } finally {
      fetchInProgress.current = false;
      setLoading(false);
      setLastUpdated(new Date());
    }
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => fetchData(true), 0);
    const refreshInterval = window.setInterval(() => fetchData(), 60_000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') fetchData();
    };
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(refreshInterval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [fetchData]);

  const pending = submissions.filter(s => s.status === 'pending').length;
  const approved = submissions.filter(s => s.status === 'approved').length;
  const rejected = submissions.filter(s => s.status === 'rejected').length;

  const todayLabel = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <div className="min-h-screen overflow-x-hidden" style={{ background: BG, ...sans }}>
      <style>{`
        .od-hover:hover { background: ${PAPER} !important; }
        .od-btn:focus-visible, .od-hover:focus-visible { outline: 2px solid ${MAROON}; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { .od-hover { transition: none !important; } }
      `}</style>

      <div className="flex min-w-0 flex-col gap-5 px-5 pb-8 pt-8 sm:px-8">

        {/* ── Page header — same layout as Manual Validation ──
            No overflow:hidden so the notifications dropdown is never clipped. */}
        <header
          className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
          style={{ ...card, padding: 'clamp(14px, 3vw, 20px)', boxShadow: SHADOW_HEADER, position: 'relative' }}
        >
          <div className="min-w-0">
            <p style={{ ...sans, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em', color: GOLD }}>OFFICER PORTAL</p>
            <h1 style={{ ...serif, fontSize: 'clamp(1.6rem, 4vw, 2rem)', fontWeight: 700, color: MAROON, lineHeight: 1.15, marginTop: 3 }}>
              Dashboard
            </h1>
            <p style={{ ...sans, fontSize: '0.9rem', color: MUTED, marginTop: 6, lineHeight: 1.55 }}>
              Welcome back, <strong style={{ color: INK }}>{name || 'Officer'}</strong>. Here&apos;s an overview of your assigned scholars, submissions, and compliance.
              {lastUpdated && (
                <span style={{ ...mono, fontSize: '0.72rem', color: MUTED }}> · Updated {lastUpdated.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}</span>
              )}
            </p>
          </div>

          <div
            className="flex flex-shrink-0 items-center gap-4 self-start lg:self-auto"
            style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 12, padding: '10px 14px', position: 'relative' }}
          >
            <span className="inline-flex flex-shrink-0 items-center justify-center rounded-full" style={{ width: 36, height: 36, background: TINT, color: MAROON }}>
              <CalendarDays size={16} />
            </span>
            <div>
              <p style={{ ...sans, fontSize: '0.68rem', color: MUTED }}>Today</p>
              <p style={{ ...sans, fontSize: '0.88rem', fontWeight: 600, color: INK, whiteSpace: 'nowrap' }}>{todayLabel}</p>
            </div>
            <div aria-hidden="true" style={{ alignSelf: 'stretch', width: 1, background: BORDER, margin: '0 2px' }} />
            <OfficerNotifications
              loading={loading}
              pending={validationCounts.newSubmissions}
              pendingReviews={validationCounts.pendingReviews}
              deadlines={complianceReminders}
              announcements={announcements}
              preferences={notificationPreferences}
              error={notificationDataError}
              onRetry={() => fetchData(true)}
              onNavigate={navigate}
            />
          </div>
        </header>

        {/* ── 1. Summary numbers ── */}
        <StatisticsCards
          loading={loading}
          totalScholars={scholars.length}
          pending={pending}
          approved={approved}
          rejected={rejected}
          onNavigate={path => navigate(path)}
        />

        {/* ── 2. Main: Compliance (left) · Quick actions + Deadlines (right) ── */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ComplianceSeal loading={loading} error={taskComplianceError} tasks={taskCompliance} />
          <div className="flex min-w-0 flex-col gap-5">
            <QuickActions onNavigate={path => navigate(path)} />
            <UpcomingDeadlines loading={loading} deadlines={deadlines} onNavigate={path => navigate(path)} />
          </div>
        </div>

        {/* ── 3. Operations overview (full width) ── */}
        <OfficerOperationsOverview />

        {/* ── 4. Recent announcements: three cards across ── */}
        <RecentAnnouncements
          loading={loading}
          error={announcementsError}
          announcements={announcements}
          onNavigate={path => navigate(path)}
          onRetry={() => fetchData(true)}
        />
      </div>
    </div>
  );
};

export default OfficerDashboard;