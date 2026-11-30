import { API_ORIGIN } from '../../utils/apiConfig.js';
import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
    ClipboardList, CalendarDays, MapPin, Clock,
    Plus, X, Save, Loader2, AlertCircle, TrendingUp,
    Search, CheckCircle2, XCircle, Hourglass,
} from 'lucide-react';

const API = `${API_ORIGIN}/api`;
const token = () => localStorage.getItem('token');
const authHeaders = () => ({ headers: { Authorization: `Bearer ${token()}` } });

// ── Apple Scholar branding tokens (same as Officer Manual Validation) ──
const BG = '#F7F4EE';
const SURFACE = '#FFFDF9';
const MAROON = '#6D2140';
const GOLD = '#A9784E';
const BORDER = '#E7D8C7';
const SUCCESS = '#2F855A';
const WARNING = '#D97706';
const DANGER = '#B91C1C';
const INK = '#241512';
const MUTED = '#8A7A68';
const PAPER = '#FCF9F4';

const SHADOW_CARD = '0 1px 2px rgba(36,21,18,0.05), 0 6px 18px -12px rgba(109,33,64,0.18)';
const SHADOW_HEADER = '0 12px 28px -20px rgba(36,21,18,0.22)';
const RADIUS = 16;
const RADIUS_SM = 12;
const PAGE_SIZE = 10;

const serif = { fontFamily: "'Lora', serif" };
const sans = { fontFamily: "'Inter', sans-serif" };
const mono = { fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace" };

const STATUS_CONFIG = {
    upcoming:    { color: GOLD,    label: 'Upcoming',    icon: Hourglass },
    ongoing:     { color: SUCCESS, label: 'Ongoing',     icon: Clock },
    completed:   { color: MUTED,   label: 'Completed',   icon: CheckCircle2 },
    cancelled:   { color: DANGER,  label: 'Cancelled',   icon: XCircle },
    unscheduled: { color: GOLD,    label: 'Unscheduled', icon: Hourglass },
};

const getDutyStatus = (duty, now = new Date()) => {
    const storedStatus = String(duty.status || '').trim().toLowerCase();
    if (storedStatus === 'completed' || storedStatus === 'cancelled') return storedStatus;

    const rawDutyDate = String(duty.duty_date || '');
    const parsedDutyDate = duty.duty_date instanceof Date ? duty.duty_date : new Date(duty.duty_date);
    const dutyDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDutyDate)
        ? rawDutyDate
        : `${parsedDutyDate.getFullYear()}-${String(parsedDutyDate.getMonth() + 1).padStart(2, '0')}-${String(parsedDutyDate.getDate()).padStart(2, '0')}`;
    const start = new Date(`${dutyDate}T${duty.time_start || '00:00:00'}`);
    const end = new Date(`${dutyDate}T${duty.time_end || '23:59:59'}`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return ['upcoming', 'ongoing'].includes(storedStatus) ? storedStatus : 'upcoming';
    }
    // The displayed status follows the actual schedule so stale database
    // values cannot leave an already-finished duty marked Upcoming.
    if (now > end) return 'completed';
    if (now >= start) return 'ongoing';
    return 'upcoming';
};

const getStatusLabel = (status) => STATUS_CONFIG[status]?.label || 'Unscheduled';

// Presentation-only: "13:00" / "13:00:00" -> "01:00 PM". Falls back to the raw value.
const formatTime = (value) => {
    if (!value) return '';
    const match = String(value).match(/^(\d{1,2}):(\d{2})/);
    if (!match) return String(value);
    const h = Number(match[1]);
    const m = match[2];
    if (Number.isNaN(h) || h > 23) return String(value);
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, '0')}:${m} ${suffix}`;
};

const fmtDate = (d) => {
    if (!d) return '—';
    const date = new Date(d);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};

const EMPTY_FORM = {
    title: '',
    description: '',
    location: '',
    duty_date: '',
    time_start: '',
    time_end: '',
    group_ids: [],
};

// ── Small UI pieces ───────────────────────────────────────────
const Card = ({ children, style = {}, className = '' }) => (
    <div className={className} style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS, boxShadow: SHADOW_CARD, ...style }}>
        {children}
    </div>
);

const SummaryCard = ({ icon: Icon, label, value, sub, color }) => (
    <Card className="min-w-0" style={{ padding: '16px 18px' }}>
        <div className="flex items-center gap-3.5">
            <span className="flex items-center justify-center flex-shrink-0 rounded-full" style={{ width: 42, height: 42, background: `${color}14`, color }}>
                <Icon size={19} strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
                <p style={{ ...sans, fontSize: '0.74rem', fontWeight: 600, color: MUTED }}>{label}</p>
                <p style={{ ...serif, fontSize: '1.7rem', fontWeight: 700, color: INK, lineHeight: 1.1 }}>{value}</p>
                <p className="truncate" style={{ ...sans, fontSize: '0.7rem', color: MUTED, marginTop: 1 }}>{sub}</p>
            </div>
        </div>
    </Card>
);

const StatusPill = ({ status }) => {
    const s = STATUS_CONFIG[status] || STATUS_CONFIG.unscheduled;
    const Icon = s.icon;
    return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full whitespace-nowrap"
            style={{ ...sans, fontSize: '0.68rem', fontWeight: 700, color: s.color, background: `${s.color}14`, border: `1px solid ${s.color}35` }}>
            <Icon size={12} strokeWidth={2.4} />{getStatusLabel(status)}
        </span>
    );
};

const GroupTag = ({ children }) => (
    <span style={{ ...sans, fontSize: '0.68rem', fontWeight: 600, color: MAROON, background: '#F3E7EC', border: `1px solid ${MAROON}22`, borderRadius: 999, padding: '3px 10px', wordBreak: 'break-word' }}>
        {children}
    </span>
);

const selectStyle = {
    ...sans, fontSize: '0.8rem', color: INK, background: SURFACE, border: `1px solid ${BORDER}`,
    borderRadius: 10, height: 40, padding: '0 12px', outline: 'none', width: '100%',
};

const FilterField = ({ label, children, style }) => (
    <label className="flex flex-col gap-1.5" style={style}>
        <span style={{ ...sans, fontSize: '0.68rem', fontWeight: 600, color: MUTED }}>{label}</span>
        {children}
    </label>
);

// Form fields (modal)
const fieldStyle = { ...selectStyle, height: 'auto', padding: '10px 12px', fontSize: '0.85rem' };
const fieldLabel = { ...sans, fontSize: '0.72rem', fontWeight: 600, color: MUTED, display: 'block', marginBottom: 6 };
const sectionLabel = { ...sans, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: GOLD };

const GroupChip = ({ value, label, checked, onChange }) => (
    <button type="button" onClick={() => onChange(value)} aria-pressed={checked}
        className="ov-btn flex items-center gap-2"
        style={{
            ...sans, fontSize: '0.78rem', fontWeight: 600, borderRadius: 999, padding: '7px 14px', cursor: 'pointer',
            border: `1px solid ${checked ? MAROON : BORDER}`,
            background: checked ? MAROON : SURFACE,
            color: checked ? '#fff' : MUTED,
        }}>
        {checked && <CheckCircle2 size={13} />}
        {label}
    </button>
);

const SkeletonRow = () => (
    <div className="animate-pulse" style={{ background: `${BORDER}88`, height: 52, borderRadius: 10 }} />
);

const pageWindow = (page, pages) => {
    if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
    const set = new Set([1, pages, page - 1, page, page + 1]);
    if (page <= 3) { set.add(2); set.add(3); set.add(4); }
    if (page >= pages - 2) { set.add(pages - 1); set.add(pages - 2); set.add(pages - 3); }
    const list = [...set].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
    return list.flatMap((n, i) => (i && n - list[i - 1] > 1 ? ['…', n] : [n]));
};

const Pagination = ({ page, pages, total, from, to, onChange }) => {
    const nav = (label, aria, target, disabled) => (
        <button key={aria} onClick={() => onChange(target)} disabled={disabled} aria-label={aria}
            style={{ ...sans, width: 32, height: 32, borderRadius: 10, fontSize: '0.9rem', fontWeight: 600, border: `1px solid ${BORDER}`, background: SURFACE, color: INK, opacity: disabled ? 0.4 : 1, cursor: disabled ? 'default' : 'pointer' }}>
            {label}
        </button>
    );
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5" style={{ borderTop: `1px solid ${BORDER}` }}>
            <p style={{ ...sans, fontSize: '0.76rem', color: MUTED }}>Showing {from}–{to} of {total} dut{total !== 1 ? 'ies' : 'y'}</p>
            {pages > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                    {nav('‹', 'Previous page', page - 1, page <= 1)}
                    {pageWindow(page, pages).map((n, i) => n === '…'
                        ? <span key={`gap-${i}`} style={{ ...sans, fontSize: '0.8rem', color: MUTED, padding: '0 4px' }}>…</span>
                        : (
                            <button key={n} onClick={() => onChange(n)} aria-current={page === n ? 'page' : undefined}
                                style={{ ...sans, minWidth: 32, height: 32, padding: '0 6px', borderRadius: 10, fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                                    border: `1px solid ${page === n ? MAROON : BORDER}`, background: page === n ? MAROON : SURFACE, color: page === n ? '#fff' : INK }}>
                                {n}
                            </button>
                        ))}
                    {nav('›', 'Next page', page + 1, page >= pages)}
                </div>
            )}
        </div>
    );
};

const OfficerDutyAssignment = () => {
    const userId = localStorage.getItem('user_id') || localStorage.getItem('id');
    const role = String(localStorage.getItem('role') || '').toLowerCase();
    const isAdmin = role === 'admin';
    const canCreateDuties = isAdmin;

    const [duties, setDuties]         = useState([]);
    const [groups, setGroups]         = useState([]);
    const [loading, setLoading]       = useState(true);
    const [showCreate, setShowCreate] = useState(false);
    const [form, setForm]             = useState(EMPTY_FORM);
    const [saving, setSaving]         = useState(false);
    const [formError, setFormError]   = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [activeStatusFilter, setActiveStatusFilter] = useState('total');
    const [currentTime, setCurrentTime] = useState(0);
    const [searchTerm, setSearchTerm] = useState('');
    const [page, setPage] = useState(1);

    const fetchDuties = async () => {
        try {
            const res = await axios.get(`${API}/duties`, authHeaders());
            const dutiesWithGroups = await Promise.all(res.data.map(async (duty) => {
                try {
                    const groupRes = await axios.get(`${API}/staff/duties/${duty.id}/groups`, authHeaders());
                    return { ...duty, assigned_groups: groupRes.data || [] };
                } catch (groupError) {
                    console.error(`Failed to load groups for duty ${duty.id}:`, groupError);
                    return { ...duty, assigned_groups: [] };
                }
            }));
            setDuties(dutiesWithGroups);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const fetchGroups = async () => {
        try {
            const res = await axios.get(`${API}/staff/groups`, authHeaders());
            setGroups(res.data);
        } catch (err) {
            console.error(err);
        }
    };

    useEffect(() => { fetchDuties(); fetchGroups(); }, []);

    useEffect(() => {
        const initializeTimeout = setTimeout(() => setCurrentTime(Date.now()), 0);
        const intervalId = setInterval(() => setCurrentTime(Date.now()), 30 * 1000);
        return () => {
            clearTimeout(initializeTimeout);
            clearInterval(intervalId);
        };
    }, []);

    // Any filter change returns the table to page 1.
    useEffect(() => { setPage(1); }, [searchTerm, activeStatusFilter]);

    // ─── Duty Form handlers ───────────────────────────────────────────────────
    const setField = (k, v) => setForm(f => ({ ...f, [k]: v }));

    const toggleGroup = (groupId) => {
        setForm(f => ({
            ...f,
            group_ids: f.group_ids.includes(groupId)
                ? f.group_ids.filter(g => g !== groupId)
                : [...f.group_ids, groupId],
        }));
    };

    const handleCreate = async () => {
        setFormError('');
        if (!form.title)                  return setFormError('Title is required.');
        if (!form.duty_date)              return setFormError('Date is required.');
        if (!form.group_ids.length)       return setFormError('Select at least one group.');

        setSaving(true);
        try {
            await axios.post(`${API}/duties`, {
                ...form,
                created_by: userId,
            }, authHeaders());

            setSuccessMsg('Task created successfully!');
            setShowCreate(false);
            setForm(EMPTY_FORM);
            await fetchDuties();
            setTimeout(() => setSuccessMsg(''), 3000);
        } catch (err) {
            setFormError(err.response?.data?.error || 'Failed to create task. Please try again.');
            console.error(err);
        } finally {
            setSaving(false);
        }
    };

    const nowDate = currentTime ? new Date(currentTime) : new Date(0);

    const dutyStatusCounts = duties.reduce((counts, duty) => {
        const status = getDutyStatus(duty, nowDate);
        counts[status] = (counts[status] || 0) + 1;
        return counts;
    }, { upcoming: 0, ongoing: 0, completed: 0, cancelled: 0 });

    const FILTERS = [
        { key: 'total',     label: 'All' },
        { key: 'upcoming',  label: 'Upcoming' },
        { key: 'ongoing',   label: 'Ongoing' },
        { key: 'completed', label: 'Completed' },
    ];

    const filteredDuties = activeStatusFilter === 'total'
        ? duties
        : duties.filter(duty => getDutyStatus(duty, nowDate) === activeStatusFilter);

    const normalizedSearch = searchTerm.trim().toLowerCase();
    const visibleDuties = useMemo(() => {
        if (!normalizedSearch) return filteredDuties;
        return filteredDuties.filter(duty => [
            duty.title,
            duty.description,
            duty.location,
            ...(duty.assigned_groups || []).map(g => g.group_name),
        ].filter(Boolean).join(' ').toLowerCase().includes(normalizedSearch));
    }, [filteredDuties, normalizedSearch]);

    const pages = Math.max(1, Math.ceil(visibleDuties.length / PAGE_SIZE));
    const currentPage = Math.min(page, pages);
    const pageStart = (currentPage - 1) * PAGE_SIZE;
    const pageDuties = visibleDuties.slice(pageStart, pageStart + PAGE_SIZE);
    const rangeFrom = visibleDuties.length ? pageStart + 1 : 0;
    const rangeTo = Math.min(pageStart + PAGE_SIZE, visibleDuties.length);

    const completionRate = duties.length ? Math.round((dutyStatusCounts.completed / duties.length) * 100) : 0;
    const hasFilters = !!normalizedSearch || activeStatusFilter !== 'total';

    const thStyle = { ...sans, fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: MUTED, padding: '11px 14px', textAlign: 'left', background: BG, borderBottom: `1px solid ${BORDER}`, whiteSpace: 'nowrap' };
    const tdStyle = { padding: '14px', verticalAlign: 'top', ...sans, fontSize: '0.8rem', color: INK };

    const ScheduleCell = ({ duty }) => (
        <>
            <div className="flex items-center gap-1.5" style={{ color: INK }}>
                <CalendarDays size={13} style={{ color: GOLD, flexShrink: 0 }} />
                <span style={{ whiteSpace: 'nowrap' }}>{fmtDate(duty.duty_date)}</span>
            </div>
            {duty.time_start && (
                <div className="flex items-center gap-1.5" style={{ color: MUTED, marginTop: 4 }}>
                    <Clock size={13} style={{ color: GOLD, flexShrink: 0 }} />
                    <span style={{ ...mono, fontSize: '0.72rem', whiteSpace: 'nowrap' }}>{formatTime(duty.time_start)}{duty.time_end ? ` – ${formatTime(duty.time_end)}` : ''}</span>
                </div>
            )}
        </>
    );

    const LocationCell = ({ duty }) => duty.location ? (
        <div className="flex items-start gap-1.5" style={{ color: INK }}>
            <MapPin size={13} style={{ color: GOLD, flexShrink: 0, marginTop: 2 }} />
            <span style={{ wordBreak: 'break-word' }}>{duty.location}</span>
        </div>
    ) : <span style={{ color: MUTED }}>—</span>;

    const GroupsCell = ({ duty }) => duty.assigned_groups?.length ? (
        <div className="flex flex-wrap gap-1.5">
            {duty.assigned_groups.map((group, idx) => (
                <GroupTag key={group.id ?? `${group.group_name}-${idx}`}>{group.group_name}</GroupTag>
            ))}
        </div>
    ) : <span style={{ color: MUTED }}>No group assigned</span>;

    return (
        <div className="min-h-screen overflow-x-hidden" style={{ background: BG, ...sans }}>
            <style>{`
                .ov-input:focus, .ov-select:focus { border-color: ${MAROON} !important; box-shadow: 0 0 0 3px rgba(109,33,64,.10); }
                .ov-row { transition: background-color 150ms ease; }
                .ov-row:hover { background: ${PAPER}; }
                .ov-btn:focus-visible { outline: 2px solid ${MAROON}; outline-offset: 2px; }
                .ov-scroll::-webkit-scrollbar { height: 6px; }
                .ov-scroll::-webkit-scrollbar-thumb { background: rgba(109,33,64,.18); border-radius: 999px; }
            `}</style>

            <div className="px-5 sm:px-8 pt-8 pb-8 flex flex-col gap-5">

                {/* ── Page header — same layout as Manual Validation ── */}
                <header
                    className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
                    style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS, padding: 'clamp(14px, 3vw, 20px)', boxShadow: SHADOW_HEADER }}
                >
                    <div className="min-w-0">
                        <p style={{ ...sans, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em', color: GOLD }}>{isAdmin ? 'ADMIN PORTAL' : 'OFFICER PORTAL'}</p>
                        <h1 style={{ ...serif, fontSize: 'clamp(1.6rem, 4vw, 2rem)', fontWeight: 700, color: MAROON, lineHeight: 1.15, marginTop: 3 }}>
                            Duty Assignment
                        </h1>
                        <p style={{ ...sans, fontSize: '0.9rem', color: MUTED, marginTop: 6, lineHeight: 1.55 }}>
                            {isAdmin ? 'Create duties and manage schedules for assigned scholar groups.' : 'View scheduled duties for your assigned scholar groups and record attendance.'}
                        </p>
                    </div>

                    {canCreateDuties && (
                        <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                            <button type="button" onClick={() => { setShowCreate(true); setFormError(''); }}
                                className="ov-btn flex items-center justify-center gap-2 transition-opacity hover:opacity-85"
                                style={{ ...sans, fontSize: '0.78rem', fontWeight: 700, color: '#fff', padding: '10px 20px', border: 'none', borderRadius: 999, background: MAROON, cursor: 'pointer' }}>
                                <Plus size={14} /> Create Duty
                            </button>
                        </div>
                    )}
                </header>

                {successMsg && (
                    <div role="status" className="flex items-center gap-2" style={{ borderLeft: `3px solid ${SUCCESS}`, background: `${SUCCESS}12`, borderRadius: '0 12px 12px 0', padding: '10px 14px', ...sans, fontSize: '0.8rem', fontWeight: 600, color: SUCCESS }}>
                        <CheckCircle2 size={14} /> {successMsg}
                    </div>
                )}

                {/* ── Summary cards ── */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <SummaryCard icon={ClipboardList} label="Total Duties" value={duties.length} color={MAROON} sub="All scheduled duties" />
                    <SummaryCard icon={Clock} label="Ongoing" value={dutyStatusCounts.ongoing} color={SUCCESS} sub="Happening right now" />
                    <SummaryCard icon={CalendarDays} label="Upcoming" value={dutyStatusCounts.upcoming} color={GOLD} sub="Not yet started" />
                    <SummaryCard icon={TrendingUp} label="Completion Rate" value={`${completionRate}%`} color={WARNING} sub={`${dutyStatusCounts.completed} of ${duties.length} completed`} />
                </div>

                {/* ── Assigned duties workspace ── */}
                <Card className="min-w-0" style={{ overflow: 'hidden' }}>

                    {/* Filter toolbar */}
                    <div className="flex flex-wrap items-end gap-3 px-4 sm:px-5 py-4" style={{ background: BG, borderBottom: `1px solid ${BORDER}` }}>
                        <FilterField label="Search" style={{ flex: '1 1 240px', minWidth: 200 }}>
                            <div className="relative">
                                <Search size={14} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: '#B8A999' }} />
                                <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                                    aria-label="Search duties, location, or group"
                                    placeholder="Duty, location, or group…" className="ov-input"
                                    style={{ ...selectStyle, paddingLeft: 34 }} />
                            </div>
                        </FilterField>
                        <div className="flex flex-col gap-1.5">
                            <span style={{ ...sans, fontSize: '0.68rem', fontWeight: 600, color: MUTED }}>Status</span>
                            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter duties by status">
                                {FILTERS.map(f => {
                                    const active = activeStatusFilter === f.key;
                                    const count = f.key === 'total' ? duties.length : dutyStatusCounts[f.key] || 0;
                                    return (
                                        <button key={f.key} onClick={() => setActiveStatusFilter(f.key)} aria-pressed={active}
                                            className="ov-btn px-3.5 transition-colors flex-shrink-0"
                                            style={{ ...sans, height: 40, fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', borderRadius: 10, whiteSpace: 'nowrap',
                                                background: active ? MAROON : SURFACE, color: active ? '#fff' : MAROON,
                                                border: `1px solid ${active ? MAROON : BORDER}` }}>
                                            {f.label} ({count})
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex flex-col gap-2 p-4 sm:p-5">
                            {Array(5).fill(0).map((_, i) => <SkeletonRow key={i} />)}
                        </div>
                    ) : visibleDuties.length === 0 ? (
                        <div className="px-4 py-12 text-center">
                            <ClipboardList size={30} style={{ margin: '0 auto 12px', color: BORDER }} />
                            <p style={{ ...serif, fontSize: '1.05rem', fontWeight: 600, color: INK }}>
                                {hasFilters ? 'No matching duties' : 'No duties scheduled yet'}
                            </p>
                            <p style={{ ...sans, fontSize: '0.8rem', color: MUTED, marginTop: 4 }}>
                                {hasFilters ? 'Try adjusting your search or status filter.' : 'Ask an administrator to schedule a duty for your group.'}
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Desktop / tablet: table */}
                            <div className="ov-scroll hidden md:block overflow-x-auto">
                                <table className="w-full" style={{ borderCollapse: 'collapse', minWidth: 880 }}>
                                    <thead>
                                        <tr>
                                            <th scope="col" style={{ ...thStyle, width: 48 }}>#</th>
                                            <th scope="col" style={thStyle}>Duty</th>
                                            <th scope="col" style={thStyle}>Assigned Groups</th>
                                            <th scope="col" style={thStyle}>Schedule</th>
                                            <th scope="col" style={thStyle}>Location</th>
                                            <th scope="col" style={thStyle}>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pageDuties.map((duty, index) => (
                                            <tr key={duty.id} className="ov-row" style={{ borderTop: `1px solid ${BORDER}` }}>
                                                <td style={{ ...tdStyle, ...mono, fontSize: '0.72rem', color: MUTED }}>{pageStart + index + 1}</td>
                                                <td style={{ ...tdStyle, minWidth: 200, maxWidth: 300 }}>
                                                    <p style={{ ...sans, fontSize: '0.86rem', fontWeight: 600, color: INK, wordBreak: 'break-word' }}>{duty.title}</p>
                                                    {duty.description && (
                                                        <p className="line-clamp-2" style={{ ...sans, fontSize: '0.74rem', color: MUTED, marginTop: 3, wordBreak: 'break-word' }}>{duty.description}</p>
                                                    )}
                                                </td>
                                                <td style={{ ...tdStyle, minWidth: 160 }}><GroupsCell duty={duty} /></td>
                                                <td style={{ ...tdStyle, minWidth: 170 }}><ScheduleCell duty={duty} /></td>
                                                <td style={{ ...tdStyle, minWidth: 130 }}><LocationCell duty={duty} /></td>
                                                <td style={tdStyle}><StatusPill status={getDutyStatus(duty, nowDate)} /></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile: duty cards */}
                            <div className="md:hidden flex flex-col gap-3 p-3">
                                {pageDuties.map((duty) => (
                                    <div key={duty.id} style={{ borderRadius: RADIUS_SM, padding: 14, background: SURFACE, border: `1px solid ${BORDER}` }}>
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="break-words" style={{ ...sans, fontSize: '0.86rem', fontWeight: 600, color: INK }}>{duty.title}</p>
                                                {duty.description && (
                                                    <p className="line-clamp-2 break-words" style={{ ...sans, fontSize: '0.74rem', color: MUTED, marginTop: 3 }}>{duty.description}</p>
                                                )}
                                            </div>
                                            <StatusPill status={getDutyStatus(duty, nowDate)} />
                                        </div>
                                        <div className="mt-3 pt-3 flex flex-col gap-2.5" style={{ borderTop: `1px solid ${BORDER}`, ...sans, fontSize: '0.8rem' }}>
                                            <div><ScheduleCell duty={duty} /></div>
                                            <LocationCell duty={duty} />
                                            <GroupsCell duty={duty} />
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <Pagination page={currentPage} pages={pages} total={visibleDuties.length} from={rangeFrom} to={rangeTo} onChange={setPage} />
                        </>
                    )}
                </Card>
            </div>

            {/* ── CREATE DUTY MODAL ── */}
            {canCreateDuties && showCreate && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4" style={{ background: 'rgba(36,21,18,0.5)' }} role="dialog" aria-modal="true" aria-label="Create New Duty">
                    <div className="w-full sm:max-w-xl h-full sm:h-auto max-h-full sm:max-h-[90vh] overflow-y-auto rounded-none sm:rounded-2xl" style={{ background: SURFACE, border: `1px solid ${BORDER}`, boxShadow: '0 6px 16px rgba(36,21,18,0.08), 0 18px 40px -18px rgba(109,33,64,0.30)' }}>
                        <div className="flex items-center justify-between gap-3 sticky top-0 z-10" style={{ padding: 'clamp(16px, 4vw, 20px) clamp(16px, 4vw, 24px) 16px', borderBottom: `1px solid ${BORDER}`, background: SURFACE }}>
                            <div className="min-w-0">
                                <p style={{ ...sans, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em', color: GOLD }}>DUTY INFORMATION</p>
                                <h3 style={{ ...serif, fontSize: 'clamp(1.1rem, 4vw, 1.3rem)', fontWeight: 700, color: MAROON, marginTop: 2 }}>Create New Duty</h3>
                            </div>
                            <button onClick={() => setShowCreate(false)} aria-label="Close" className="ov-btn flex-shrink-0"
                                style={{ padding: 8, borderRadius: 10, border: 'none', background: 'none', color: MUTED, cursor: 'pointer' }}>
                                <X size={18} />
                            </button>
                        </div>

                        <div className="flex flex-col gap-5" style={{ padding: 'clamp(16px, 4vw, 24px)' }}>
                            {formError && (
                                <div className="flex items-center gap-2" role="alert" style={{ borderLeft: `3px solid ${DANGER}`, background: '#FEF2F2', borderRadius: '0 10px 10px 0', padding: '10px 14px', ...sans, fontSize: '0.78rem', fontWeight: 600, color: DANGER }}>
                                    <AlertCircle size={13} /> {formError}
                                </div>
                            )}

                            <div>
                                <label style={fieldLabel}>Task Title *</label>
                                <input type="text" className="ov-input" value={form.title} onChange={e => setField('title', e.target.value)}
                                    placeholder="e.g. Library Duty — May 2025" style={fieldStyle} />
                            </div>

                            <div>
                                <label style={fieldLabel}>Description</label>
                                <textarea className="ov-input" value={form.description} onChange={e => setField('description', e.target.value)}
                                    placeholder="Optional details about this task..." rows={3}
                                    style={{ ...fieldStyle, background: BG, resize: 'none' }} />
                            </div>

                            <p style={sectionLabel}>Schedule</p>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" style={{ marginTop: -8 }}>
                                <div>
                                    <label style={fieldLabel}>Date *</label>
                                    <input type="date" className="ov-input" value={form.duty_date} onChange={e => setField('duty_date', e.target.value)} style={fieldStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabel}>Time Start</label>
                                    <input type="time" className="ov-input" value={form.time_start} onChange={e => setField('time_start', e.target.value)} style={fieldStyle} />
                                </div>
                                <div>
                                    <label style={fieldLabel}>Time End</label>
                                    <input type="time" className="ov-input" value={form.time_end} onChange={e => setField('time_end', e.target.value)} style={fieldStyle} />
                                </div>
                            </div>

                            <div>
                                <label style={fieldLabel}>Location</label>
                                <input type="text" className="ov-input" value={form.location} onChange={e => setField('location', e.target.value)}
                                    placeholder="e.g. School Library, Covered Court..." style={fieldStyle} />
                            </div>

                            <div>
                                <p style={{ ...sectionLabel, marginBottom: 8 }}>Assign Scholars</p>
                                <label style={{ ...fieldLabel, marginBottom: 8 }}>
                                    Group(s) * <span style={{ color: '#B8A999', fontWeight: 400 }}>(makikita LANG ng members ng napiling group)</span>
                                </label>
                                {groups.length === 0 ? (
                                    <p style={{ ...sans, fontSize: '0.78rem', color: MUTED, background: BG, borderRadius: 10, padding: '10px 12px', border: `1px solid ${BORDER}` }}>
                                        Wala pang groups. Ipa-manage sa administrator ang scholar groups.
                                    </p>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {groups.map(g => (
                                            <GroupChip
                                                key={g.id}
                                                value={g.id}
                                                label={`${g.group_name} (${g.member_count ?? 0})`}
                                                checked={form.group_ids.includes(g.id)}
                                                onChange={() => toggleGroup(g.id)}
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3" style={{ padding: 'clamp(14px, 3.5vw, 18px) clamp(16px, 4vw, 24px)', borderTop: `1px solid ${BORDER}`, background: BG }}>
                            <button onClick={() => setShowCreate(false)} className="ov-btn w-full sm:w-auto"
                                style={{ padding: '10px 20px', ...sans, fontSize: '0.8rem', fontWeight: 700, color: MAROON, border: `1px solid ${BORDER}`, borderRadius: 999, background: SURFACE, cursor: 'pointer' }}>
                                Cancel
                            </button>
                            <button onClick={handleCreate} disabled={saving} className="ov-btn w-full sm:w-auto flex items-center justify-center gap-2"
                                style={{ padding: '10px 22px', ...sans, fontSize: '0.8rem', fontWeight: 700, color: '#fff', border: 'none', borderRadius: 999, background: MAROON, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.6 : 1 }}>
                                {saving
                                    ? <><Loader2 size={14} className="animate-spin" /> Saving…</>
                                    : <><Save size={14} /> Create Duty</>}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default OfficerDutyAssignment;