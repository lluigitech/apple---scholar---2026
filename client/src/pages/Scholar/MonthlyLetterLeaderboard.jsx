import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Award, ChevronDown, Crown, Medal, RefreshCw, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { API_ORIGIN } from '../../utils/apiConfig.js';

// ── Scholar Portal design system (same tokens as Announcements) ──
const BG = '#F7F4EE';
const SURFACE = '#FFFDF9';
const BORDER = '#E7D8C7';
const PRIMARY = '#6D2140';
const PRIMARY_DARK = '#4A1730';
const BRONZE = '#A9784E';
const GOLD_SOFT = '#E4C28F';
const DANGER = '#C0473F';
const INK = '#241512';
const MUTED = '#8A7A68';
const RADIUS = 18;

const display = { fontFamily: "'Playfair Display', Georgia, serif" };
const body = { fontFamily: "'Inter', -apple-system, 'Segoe UI', sans-serif" };
const cardShadow = '0 1px 2px rgba(36,21,18,0.03), 0 6px 20px rgba(36,21,18,0.04)';

const currentPeriod = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};
const formatPeriod = period => new Date(`${period}-01T00:00:00`).toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric',
});

const medalColors = {
    1: { color: '#8B6815', background: '#F6E8B4' },
    2: { color: '#5D6872', background: '#E4E9ED' },
    3: { color: '#8B5635', background: '#F1DDCD' },
};

const BOARD_CONFIG = {
    overall: { title: 'Overall', short: 'Overall', limit: 20 },
    juniorHigh: { title: 'Junior High · Grades 7–10', short: 'Junior High', limit: 10 },
    seniorHigh: { title: 'Senior High · Grades 11–12', short: 'Senior High', limit: 10 },
    college: { title: 'College · Years 1–5', short: 'College', limit: 10 },
};

const clamp = lines => ({
    display: '-webkit-box',
    WebkitLineClamp: lines,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
});

const pct = score => `${Math.min(100, Math.max(0, Number(score) || 0))}%`;
const initials = name => String(name || '?').trim().split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase() || '?';

const Score = ({ value, size = '0.9rem', big = false, light = false }) => (
    <p className="shrink-0" style={{ ...(big ? display : body), fontSize: size, fontWeight: big ? 600 : 800, color: light ? '#fff' : PRIMARY, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
        {value}<span style={{ ...body, fontSize: '0.68rem', fontWeight: 600, color: light ? 'rgba(255,255,255,0.65)' : MUTED }}> / 100</span>
    </p>
);

// Top-3 card. Rank 1 is the filled maroon "champion" card; 2 and 3 are light cards.
const PodiumCard = ({ row, canViewScores, podium }) => {
    const first = row.rank === 1;
    const colors = medalColors[row.rank] || medalColors[3];
    const Icon = first ? Crown : Medal;
    const posClass = podium ? ` lb-pos-${row.rank}` : '';

    return (
        <li
            className={`lb-card relative overflow-hidden min-w-0 flex flex-col${posClass}`}
            style={{
                borderRadius: RADIUS,
                padding: first ? '22px 22px 24px' : '18px 20px',
                border: `1px solid ${first ? PRIMARY_DARK : BORDER}`,
                boxShadow: first ? '0 18px 36px -24px rgba(74,23,48,0.65)' : cardShadow,
                background: first ? `linear-gradient(135deg, ${PRIMARY_DARK} 0%, ${PRIMARY} 75%, #7C2D4C 100%)` : SURFACE,
                color: first ? '#fff' : INK,
            }}
        >
            {first && <Trophy aria-hidden="true" size={140} strokeWidth={1.2} className="absolute pointer-events-none hidden sm:block" style={{ right: -22, bottom: -26, color: '#fff', opacity: 0.07, transform: 'rotate(-10deg)' }} />}

            <div className="relative flex items-center justify-between gap-3">
                <span
                    className="flex items-center justify-center shrink-0"
                    style={{ width: first ? 54 : 46, height: first ? 54 : 46, borderRadius: '50%', ...body, fontSize: first ? '0.95rem' : '0.82rem', fontWeight: 800, background: first ? 'rgba(255,255,255,0.14)' : colors.background, color: first ? GOLD_SOFT : colors.color, border: first ? '1px solid rgba(255,255,255,0.22)' : 'none' }}
                >
                    {initials(row.name)}
                </span>
                <span
                    className="inline-flex items-center gap-1.5"
                    style={{ ...body, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.06em', borderRadius: 999, padding: '5px 12px', background: first ? 'rgba(255,255,255,0.14)' : colors.background, color: first ? GOLD_SOFT : colors.color }}
                >
                    <Icon size={13} /> RANK #{row.rank}
                </span>
            </div>

            <h3 className="relative" style={{ ...display, fontSize: first ? '1.35rem' : '1.12rem', fontWeight: 600, lineHeight: 1.3, marginTop: 18, overflowWrap: 'anywhere', color: first ? '#fff' : INK, ...clamp(2) }}>
                {row.name}
            </h3>

            {canViewScores && (
                <div className="relative mt-auto" style={{ paddingTop: 16 }}>
                    <Score value={row.score} size={first ? '2rem' : '1.6rem'} big light={first} />
                    <div style={{ height: 6, borderRadius: 999, background: first ? 'rgba(255,255,255,0.18)' : `${BORDER}99`, marginTop: 12, overflow: 'hidden' }}>
                        <span style={{ display: 'block', height: '100%', width: pct(row.score), background: first ? GOLD_SOFT : colors.color, borderRadius: 999 }} />
                    </div>
                </div>
            )}
        </li>
    );
};

// Standings row: rank | scholar | (progress + score)
const StandingRow = ({ row, canViewScores }) => (
    <li className={`lb-row lb-grid ${canViewScores ? 'has-score' : ''}`}>
        <span className="flex items-center justify-center" style={{ width: 40, height: 32, borderRadius: 10, background: `${PRIMARY}10`, color: PRIMARY, ...body, fontSize: '0.76rem', fontWeight: 800 }}>
            #{row.rank}
        </span>
        <div className="flex items-center gap-3 min-w-0">
            <span className="hidden sm:flex items-center justify-center shrink-0" style={{ width: 32, height: 32, borderRadius: '50%', background: `${BRONZE}18`, color: BRONZE, ...body, fontSize: '0.64rem', fontWeight: 800 }}>
                {initials(row.name)}
            </span>
            <p className="min-w-0 truncate" style={{ ...body, fontSize: '0.86rem', fontWeight: 600, color: INK }}>{row.name}</p>
        </div>
        {canViewScores && (
            <>
                <span className="hidden md:block" style={{ height: 6, borderRadius: 999, background: `${BORDER}99`, overflow: 'hidden' }}>
                    <span style={{ display: 'block', height: '100%', width: pct(row.score), background: PRIMARY, borderRadius: 999 }} />
                </span>
                <span style={{ textAlign: 'right' }}><Score value={row.score} /></span>
            </>
        )}
    </li>
);

const BoardView = ({ title, subtitle, rows, canViewScores, period }) => {
    const top = rows.filter(row => row.rank <= 3);
    const rest = rows.filter(row => row.rank > 3);
    // Classic podium order (2 · 1 · 3) only when exactly ranks 1, 2, 3 each appear once.
    const podium = top.length === 3 && new Set(top.map(row => row.rank)).size === 3;

    return (
        <div className="min-w-0">
            <div className="flex items-end justify-between gap-3 flex-wrap" style={{ marginBottom: 14 }}>
                <div>
                    <p style={{ ...body, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', color: BRONZE }}>{subtitle.toUpperCase()}</p>
                    <h2 style={{ ...display, fontSize: '1.3rem', fontWeight: 600, color: INK, marginTop: 3 }}>{title}</h2>
                </div>
                <span style={{ ...body, fontSize: '0.74rem', fontWeight: 600, color: MUTED }}>
                    {rows.length} ranked · {formatPeriod(period)}
                </span>
            </div>

            {rows.length === 0 ? (
                <div className="flex flex-col items-center text-center" style={{ background: SURFACE, border: `1px dashed ${BORDER}`, borderRadius: RADIUS, padding: '48px 20px' }}>
                    <div className="flex items-center justify-center" style={{ width: 68, height: 68, borderRadius: '50%', background: `${BRONZE}0f`, marginBottom: 14 }}>
                        <div className="flex items-center justify-center" style={{ width: 44, height: 44, borderRadius: 14, background: `${BRONZE}1c`, border: `1px solid ${BRONZE}30` }}>
                            <Award size={20} style={{ color: BRONZE }} />
                        </div>
                    </div>
                    <p style={{ ...display, fontSize: '1.05rem', fontWeight: 600, color: INK }}>No finalized evaluations yet</p>
                    <p className="max-w-md" style={{ ...body, fontSize: '0.8rem', lineHeight: 1.55, color: MUTED, marginTop: 4 }}>
                        No finalized monthly letter evaluations are available for {formatPeriod(period)}.
                    </p>
                </div>
            ) : (
                <>
                    {top.length > 0 && (
                        <ol className={`lb-podium ${podium ? 'is-podium' : ''}`} style={{ marginBottom: rest.length ? 24 : 0 }}>
                            {top.map((row, index) => (
                                <PodiumCard key={`${row.rank}-${row.name}-${index}`} row={row} canViewScores={canViewScores} podium={podium} />
                            ))}
                        </ol>
                    )}
                    {rest.length > 0 && (
                        <>
                            <p style={{ ...body, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', color: MUTED, marginBottom: 12 }}>
                                FULL STANDINGS
                            </p>
                            <div className="min-w-0" style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS, boxShadow: cardShadow, overflow: 'hidden' }}>
                                <div className={`lb-grid lb-head ${canViewScores ? 'has-score' : ''}`}>
                                    <span style={{ textAlign: 'center' }}>Rank</span>
                                    <span>Scholar</span>
                                    {canViewScores && <><span className="hidden md:block">Progress</span><span style={{ textAlign: 'right' }}>Score</span></>}
                                </div>
                                <ol>
                                    {rest.map((row, index) => (
                                        <StandingRow key={`${row.rank}-${row.name}-${index}`} row={row} canViewScores={canViewScores} />
                                    ))}
                                </ol>
                            </div>
                        </>
                    )}
                </>
            )}
        </div>
    );
};

const MonthlyLetterLeaderboard = () => {
    const [period, setPeriod] = useState(currentPeriod);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const [activeBoard, setActiveBoard] = useState('');

    useEffect(() => {
        let active = true;
        axios.get(`${API_ORIGIN}/api/scholar/monthly-letter-leaderboard`, {
            params: { period },
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        }).then(response => {
            const payload = response.data;
            const expectedBoards = payload?.canViewScores
                ? Object.keys(BOARD_CONFIG)
                : ['overall', ...(payload?.personal?.group ? [payload.personal.group] : [])];
            const hasExpectedResponse = typeof payload?.canViewScores === 'boolean'
                && payload.personal
                && expectedBoards.every(key => Array.isArray(payload.leaderboards?.[key]));
            if (!hasExpectedResponse) {
                throw new Error('Leaderboard data is outdated. Please restart or update the backend and retry.');
            }
            if (active) setData(payload);
        }).catch(requestError => {
            if (!active) return;
            console.error('Unable to load monthly letter leaderboard:', requestError);
            setError(requestError.response?.data?.error || requestError.message || 'Unable to load the leaderboard. Please try again.');
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [period, retry]);

    const periods = useMemo(() => [...new Set([currentPeriod(), ...(data?.availablePeriods || [])])].sort().reverse(), [data]);
    const isLoading = loading || (!error && data?.period !== period);
    const visibleBoards = (data?.canViewScores
        ? Object.keys(BOARD_CONFIG)
        : data?.personal?.group
            ? [data.personal.group, 'overall']
            : ['overall']
    ).filter(key => BOARD_CONFIG[key] && data?.leaderboards?.[key]);

    const selectedBoard = visibleBoards.includes(activeBoard) ? activeBoard : visibleBoards[0];
    const controlBox = { height: 42, borderRadius: 12, border: `1px solid ${BORDER}`, background: BG };

    return (
        <div className="w-full min-w-0 max-w-full overflow-x-hidden" style={{ ...body, background: BG, color: INK, minHeight: '100vh' }}>
            <style>{`
                .lb-card { transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
                .lb-card:hover { transform: translateY(-2px); }
                .lb-control:focus-within { border-color: ${PRIMARY}66 !important; box-shadow: 0 0 0 4px ${PRIMARY}1a; }

                /* Podium: stacked on phones, 2 · 1 · 3 with a raised champion on wider screens */
                .lb-podium { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
                @media (min-width: 640px) {
                    .lb-podium { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; align-items: stretch; }
                    .lb-podium.is-podium .lb-pos-1 { order: 2; }
                    .lb-podium.is-podium .lb-pos-2 { order: 1; margin-top: 28px; }
                    .lb-podium.is-podium .lb-pos-3 { order: 3; margin-top: 28px; }
                }

                /* Standings table */
                .lb-grid { display: grid; grid-template-columns: 56px minmax(0, 1fr); align-items: center; gap: 14px; padding: 12px 18px; }
                .lb-grid.has-score { grid-template-columns: 56px minmax(0, 1fr) 100px; }
                @media (min-width: 768px) { .lb-grid.has-score { grid-template-columns: 56px minmax(0, 1fr) minmax(160px, 0.8fr) 110px; } }
                .lb-head { background: #FCFAF5; border-bottom: 1px solid ${BORDER}; font-size: 0.74rem; font-weight: 600; color: ${MUTED}; padding-top: 13px; padding-bottom: 13px; }
                .lb-row { border-bottom: 1px solid ${BORDER}; }
                .lb-row:last-child { border-bottom: none; }
                .lb-row:hover { background: #FCFAF5; }

                /* Tabs */
                .lb-tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; background: #F1EADD; border: 1px solid ${BORDER}; border-radius: 14px; padding: 4px; }
                .lb-tabs::-webkit-scrollbar { display: none; }
                .lb-tab { flex: 1 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: none; cursor: pointer; padding: 9px 16px; border-radius: 10px; background: transparent; color: ${INK}; font-family: 'Inter', sans-serif; font-size: 0.78rem; font-weight: 600; white-space: nowrap; transition: background .2s ease, color .2s ease, box-shadow .2s ease; }
                .lb-tab:hover:not(.is-active) { background: #F3ECE0; }
                .lb-tab.is-active { background: ${PRIMARY}; color: #fff; box-shadow: 0 4px 12px rgba(109,33,64,0.25); }
                .lb-tab:focus-visible { outline: 2px solid ${BRONZE}; outline-offset: 2px; }
                .lb-count { font-size: 0.66rem; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: ${PRIMARY}12; color: ${PRIMARY}; }
                .lb-tab.is-active .lb-count { background: rgba(255,255,255,0.2); color: #fff; }

                @media (prefers-reduced-motion: reduce) { .lb-card, .lb-tab { transition: none !important; } .lb-card:hover { transform: none; } }
            `}</style>

            {/* Full width: no max-width container */}
            <main className="w-full min-w-0 px-4 py-6 sm:px-6 lg:p-8">

                {/* ── Page header (same as Announcements) ── */}
                <div className="flex items-start justify-between gap-4 flex-wrap" style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS, padding: '22px 26px', marginBottom: 20 }}>
                    <div>
                        <p style={{ ...body, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', color: BRONZE }}>SCHOLAR PORTAL</p>
                        <h1 style={{ ...display, fontSize: '1.7rem', fontWeight: 600, color: INK, marginTop: 4 }}>Performance Leaderboard</h1>
                        <p style={{ ...body, fontSize: '0.84rem', color: MUTED, marginTop: 6, maxWidth: 560, lineHeight: 1.6 }}>
                            Rankings use finalized and approved monthly letter scores. Junior High, Senior High, and College standings are separate; Overall combines all three.
                        </p>
                    </div>
                    <span className="inline-flex items-center gap-2" style={{ ...body, fontSize: '0.76rem', fontWeight: 600, color: PRIMARY, background: `${PRIMARY}12`, border: `1px solid ${BORDER}`, borderRadius: 999, padding: '7px 16px', flexShrink: 0 }}>
                        <Trophy size={14} />
                        {formatPeriod(period)}
                    </span>
                </div>

                {/* ── Toolbar: board tabs + month ── */}
                <div className="min-w-0" style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS, padding: '14px 16px', marginBottom: 20, boxShadow: cardShadow }}>
                    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_230px] gap-2.5 md:gap-3 items-center">
                        {visibleBoards.length > 0 && !isLoading && !error ? (
                            <div className="lb-tabs" role="tablist" aria-label="Leaderboard category">
                                {visibleBoards.map(key => {
                                    const isActive = key === selectedBoard;
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            role="tab"
                                            aria-selected={isActive}
                                            onClick={() => setActiveBoard(key)}
                                            className={`lb-tab ${isActive ? 'is-active' : ''}`}
                                        >
                                            {BOARD_CONFIG[key].short}
                                            <span className="lb-count">{data.leaderboards[key].length}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="animate-pulse" style={{ height: 44, borderRadius: 14, background: `${BORDER}66` }} />
                        )}
                        <div className="lb-control relative flex items-center" style={{ ...controlBox, padding: '0 12px' }}>
                            <select
                                value={period}
                                onChange={event => { setError(''); setPeriod(event.target.value); }}
                                aria-label="Select leaderboard month and year"
                                className="appearance-none cursor-pointer"
                                style={{ width: '100%', height: '100%', border: 'none', outline: 'none', background: 'transparent', paddingRight: 22, ...body, fontSize: '0.8rem', fontWeight: 500, color: INK }}
                            >
                                {periods.map(value => <option key={value} value={value}>{formatPeriod(value)}</option>)}
                            </select>
                            <ChevronDown size={13} className="absolute pointer-events-none" style={{ right: 12, color: MUTED }} />
                        </div>
                    </div>
                    {data && (
                        <p style={{ ...body, fontSize: '0.74rem', color: MUTED, marginTop: 10, lineHeight: 1.5 }}>
                            <span style={{ fontWeight: 700, color: BRONZE, letterSpacing: '0.06em' }}>{data.canViewScores ? 'ADMIN VIEW' : 'SCHOLAR VIEW'}</span>
                            {' · '}
                            {data.canViewScores ? 'Scores for all eligible scholars are visible to admins.' : 'Names and ranks are public; scores are hidden.'}
                        </p>
                    )}
                </div>

                {/* ── Content ── */}
                {isLoading ? (
                    <div role="status" aria-live="polite" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <span className="sr-only">Loading leaderboard…</span>
                        {Array(3).fill(0).map((_, i) => (
                            <div key={i} className="animate-pulse" style={{ height: 170, borderRadius: RADIUS, background: SURFACE, border: `1px solid ${BORDER}` }} />
                        ))}
                    </div>
                ) : error ? (
                    <div className="flex items-center justify-between gap-3 flex-wrap" role="alert" style={{ background: `${DANGER}0D`, border: `1px solid ${DANGER}33`, borderRadius: RADIUS, padding: '16px 18px' }}>
                        <p style={{ ...body, fontSize: '0.8rem', color: '#A83832' }}>{error}</p>
                        <button type="button" onClick={() => { setError(''); setLoading(true); setRetry(value => value + 1); }} className="inline-flex items-center gap-1.5" style={{ ...body, fontSize: '0.76rem', fontWeight: 700, color: PRIMARY, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                            <RefreshCw size={14} /> Retry
                        </button>
                    </div>
                ) : selectedBoard ? (
                    <BoardView
                        title={BOARD_CONFIG[selectedBoard].title}
                        subtitle={data.canViewScores ? 'All ranked scholars' : `Top ${BOARD_CONFIG[selectedBoard].limit} ranking positions`}
                        rows={data.leaderboards[selectedBoard]}
                        canViewScores={data.canViewScores}
                        period={period}
                    />
                ) : null}

                {!isLoading && !error && !data?.canViewScores && (
                    <section className="flex items-start gap-3" style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS, padding: '14px 18px', marginTop: 20, boxShadow: cardShadow }}>
                        <Award size={17} style={{ color: BRONZE, flexShrink: 0, marginTop: 1 }} />
                        <p style={{ ...body, fontSize: '0.78rem', lineHeight: 1.55, color: MUTED }}>
                            Your private monthly score and rank are on the <Link to="/scholar" style={{ color: PRIMARY, fontWeight: 700 }}>Scholar Dashboard</Link>. Scores of other scholars are not displayed.
                        </p>
                    </section>
                )}
            </main>
        </div>
    );
};

export default MonthlyLetterLeaderboard;