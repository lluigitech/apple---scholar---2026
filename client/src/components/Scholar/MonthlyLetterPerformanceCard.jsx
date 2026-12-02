import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Award, RefreshCw } from 'lucide-react';
import { API_ORIGIN } from '../../utils/apiConfig.js';

const BG = '#F7F4EE';
const SURFACE = '#FFFDF9';
const BORDER = '#E7D8C7';
const PRIMARY = '#6D2140';
const INK = '#241512';
const MUTED = '#8A7A68';
const BRONZE = '#A9784E';
const BODY = { fontFamily: "'Inter', -apple-system, 'Segoe UI', sans-serif" };
const currentPeriod = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};
const formatPeriod = period => new Date(`${period}-01T00:00:00`).toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric',
});
const formatGroupRank = personal => {
    if (personal?.groupRank == null) return '—';
    const groupName = {
        juniorHigh: 'JH',
        seniorHigh: 'SH',
        college: 'College',
    }[personal.group];
    return `#${personal.groupRank} ${groupName}`;
};

const MonthlyLetterPerformanceCard = () => {
    const navigate = useNavigate();
    const [period, setPeriod] = useState(currentPeriod);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        let active = true;
        axios.get(`${API_ORIGIN}/api/scholar/monthly-letter-leaderboard`, {
            params: { period },
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        }).then(response => {
            if (active) setData(response.data);
        }).catch(requestError => {
            if (!active) return;
            console.error('Unable to load monthly letter performance:', requestError);
            setError(requestError.response?.data?.error || 'Unable to load your monthly performance.');
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [period, retry]);

    const periods = useMemo(() => [...new Set([currentPeriod(), ...(data?.availablePeriods || [])])].sort().reverse(), [data]);
    const personal = data?.personal;
    const isLoading = loading || (!error && data?.period !== period);

    return (
        <section style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 18, padding: '16px 18px', boxShadow: '0 1px 2px rgba(36,21,18,0.04), 0 12px 28px -24px rgba(74,23,48,0.3)' }}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                    <span className="flex items-center justify-center shrink-0" style={{ width: 36, height: 36, borderRadius: 11, background: `${PRIMARY}12`, color: PRIMARY }}>
                        <Award size={17} />
                    </span>
                    <div className="min-w-0">
                        <p style={{ ...BODY, fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: BRONZE }}>Your monthly results</p>
                        <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.08rem', fontWeight: 700, color: INK, marginTop: 2 }}>My Monthly Performance</h2>
                    </div>
                </div>
                <label className="flex items-center gap-2" style={{ ...BODY, fontSize: '0.68rem', color: MUTED }}>
                    Selected month
                    <select
                        value={period}
                        onChange={event => { setError(''); setPeriod(event.target.value); }}
                        aria-label="Select monthly performance period"
                        style={{ maxWidth: 190, padding: '7px 10px', borderRadius: 10, border: `1px solid ${BORDER}`, background: BG, color: INK, ...BODY, fontSize: '0.7rem' }}
                    >
                        {periods.map(value => <option key={value} value={value}>{formatPeriod(value)}</option>)}
                    </select>
                </label>
            </div>

            {isLoading ? (
                <div role="status" className="mt-4 animate-pulse" style={{ height: 72, borderRadius: 12, background: `${BORDER}88` }}>Loading monthly performance…</div>
            ) : error ? (
                <div className="mt-4 flex items-center justify-between gap-3 flex-wrap" role="alert" style={{ background: '#C0473F0D', border: '1px solid #C0473F33', borderRadius: 12, padding: '12px 14px' }}>
                    <p style={{ ...BODY, fontSize: '0.72rem', color: '#A83832' }}>{error}</p>
                    <button type="button" onClick={() => { setError(''); setRetry(value => value + 1); }} className="inline-flex items-center gap-1" style={{ ...BODY, fontSize: '0.68rem', color: PRIMARY, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                        <RefreshCw size={13} /> Retry
                    </button>
                </div>
            ) : (
                <>
                    <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                        {[
                            ['Score', personal?.score == null ? '—' : `${personal.score}/100`],
                            ['Overall rank', personal?.rank == null ? '—' : `#${personal.rank}`],
                            ['Group rank', formatGroupRank(personal)],
                            ['Total scholars', personal?.totalScholars ?? 0],
                            ['Rating', personal?.rating || '—'],
                        ].map(([label, value]) => (
                            <div key={label} className="min-w-0" style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 12, padding: '10px 12px' }}>
                                <p style={{ ...BODY, fontSize: '0.62rem', color: MUTED }}>{label}</p>
                                <p className="truncate" style={{ ...BODY, fontSize: label === 'Rating' ? '0.76rem' : '0.95rem', fontWeight: 800, color: INK, marginTop: 3 }}>{value}</p>
                            </div>
                        ))}
                    </div>
                    {personal?.score == null && (
                        <p className="mt-3" style={{ ...BODY, fontSize: '0.7rem', color: MUTED }}>
                            No finalized monthly letter evaluation is available for {formatPeriod(period)}.
                        </p>
                    )}
                </>
            )}

            <button type="button" onClick={() => navigate('/scholar/leaderboard')} className="mt-3 inline-flex items-center gap-1.5" style={{ ...BODY, fontSize: '0.69rem', fontWeight: 700, color: PRIMARY, background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}>
                View monthly leaderboard <ArrowUpRight size={13} />
            </button>
        </section>
    );
};

export default MonthlyLetterPerformanceCard;
