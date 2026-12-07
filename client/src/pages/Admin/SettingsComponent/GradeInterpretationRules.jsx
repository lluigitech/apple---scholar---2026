import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import {
  EDUCATION_LEVELS,
  educationLevelLabel,
  GRADING_SYSTEM_LABELS,
  systemsForEducationLevel,
} from '../../../utils/academicGrading';

const API_BASE = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const API = `${API_BASE.endsWith('/api') ? API_BASE : `${API_BASE}/api`}/submission/grades/interpretation-rules`;
const body = { fontFamily: "'Inter', -apple-system, 'Segoe UI', sans-serif" };
const fieldStyle = {
  ...body,
  width: '100%',
  minHeight: 40,
  padding: '9px 12px',
  border: '1px solid #E7D8C7',
  borderRadius: 11,
  background: '#fff',
  color: '#241512',
  fontSize: '0.82rem',
};
const initialRule = {
  education_level: 'junior_high',
  grading_system_type: 'percentage',
  grade_direction: 'higher_is_better',
  min_grade: '90',
  max_grade: '100',
  interpretation: '',
};

const GradeInterpretationRules = () => {
  const [rules, setRules] = useState([]);
  const [form, setForm] = useState(initialRule);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadRules = useCallback(async () => {
    const token = localStorage.getItem('token');
    const { data } = await axios.get(API, { headers: { Authorization: `Bearer ${token}` } });
    if (!Array.isArray(data)) throw new Error('The interpretation-rules API returned an unexpected response.');
    setRules(data);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await loadRules();
      } catch (loadError) {
        if (active) setError(loadError.response?.data?.error || loadError.message || 'Unable to load interpretation rules.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [loadRules]);

  const updateForm = (key, value) => {
    setForm(current => ({ ...current, [key]: value }));
    setError('');
    setNotice('');
  };

  const changeEducationLevel = education_level => {
    const grading_system_type = systemsForEducationLevel(education_level)[0] || '';
    setForm(current => ({
      ...current,
      education_level,
      grading_system_type,
      grade_direction: grading_system_type === 'numerical' ? 'lower_is_better' : 'higher_is_better',
    }));
    setError('');
    setNotice('');
  };

  const changeGradingSystem = grading_system_type => {
    setForm(current => ({
      ...current,
      grading_system_type,
      grade_direction: grading_system_type === 'numerical' ? 'lower_is_better' : 'higher_is_better',
    }));
    setError('');
    setNotice('');
  };

  const saveRule = async event => {
    event.preventDefault();
    const min_grade = Number(form.min_grade);
    const max_grade = Number(form.max_grade);
    if (!form.min_grade.trim() || !form.max_grade.trim() || !Number.isFinite(min_grade) || !Number.isFinite(max_grade) || min_grade > max_grade) {
      setError('Enter a valid minimum and maximum grade range.');
      return;
    }
    if (!form.interpretation.trim()) {
      setError('Enter an interpretation label.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const token = localStorage.getItem('token');
      await axios.post(API, {
        ...form,
        min_grade,
        max_grade,
        interpretation: form.interpretation.trim(),
      }, { headers: { Authorization: `Bearer ${token}` } });
      await loadRules();
      setForm(current => ({ ...current, interpretation: '' }));
      setNotice('Interpretation rule saved.');
    } catch (saveError) {
      setError(saveError.response?.data?.error || 'Unable to save the interpretation rule.');
    } finally {
      setSaving(false);
    }
  };

  const deleteRule = async id => {
    setDeletingId(id);
    setError('');
    setNotice('');
    try {
      const token = localStorage.getItem('token');
      await axios.delete(`${API}/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      setRules(current => current.filter(rule => rule.id !== id));
      setNotice('Interpretation rule removed.');
    } catch (deleteError) {
      setError(deleteError.response?.data?.error || 'Unable to remove the interpretation rule.');
    } finally {
      setDeletingId(null);
    }
  };

  const options = systemsForEducationLevel(form.education_level);
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <section style={{ background: '#FFFDF9', border: '1px solid #E7D8C7', borderRadius: 18, padding: 20 }}>
        <div className="flex items-start gap-3 mb-4">
          <div className="flex items-center justify-center" style={{ width: 38, height: 38, borderRadius: 12, background: '#6D214010', color: '#6D2140' }}><BookOpen size={18} /></div>
          <div>
            <h2 style={{ ...body, fontSize: '1rem', fontWeight: 700, color: '#241512' }}>Grade interpretation rules</h2>
            <p style={{ ...body, fontSize: '0.75rem', color: '#8A7A68', marginTop: 2 }}>Configure school-specific labels. Grades without a matching rule remain unclassified.</p>
          </div>
        </div>
        <form onSubmit={saveRule} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label style={{ ...body, fontSize: '0.74rem', fontWeight: 600, color: '#241512' }}>
            Education level
            <select value={form.education_level} onChange={event => changeEducationLevel(event.target.value)} style={{ ...fieldStyle, display: 'block', marginTop: 6 }}>
              {EDUCATION_LEVELS.map(level => <option key={level.value} value={level.value}>{level.label}</option>)}
            </select>
          </label>
          <label style={{ ...body, fontSize: '0.74rem', fontWeight: 600, color: '#241512' }}>
            Grading system
            <select value={form.grading_system_type} onChange={event => changeGradingSystem(event.target.value)} style={{ ...fieldStyle, display: 'block', marginTop: 6 }}>
              {options.map(system => <option key={system} value={system}>{GRADING_SYSTEM_LABELS[system]}</option>)}
            </select>
          </label>
          <label style={{ ...body, fontSize: '0.74rem', fontWeight: 600, color: '#241512' }}>
            Grade direction
            <select value={form.grade_direction} disabled={['percentage', 'gpa'].includes(form.grading_system_type)}
              onChange={event => updateForm('grade_direction', event.target.value)}
              style={{ ...fieldStyle, display: 'block', marginTop: 6, background: ['percentage', 'gpa'].includes(form.grading_system_type) ? '#F1ECE3' : '#fff' }}>
              <option value="higher_is_better">Higher is Better</option>
              {!['percentage', 'gpa'].includes(form.grading_system_type) && <option value="lower_is_better">Lower is Better</option>}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label style={{ ...body, fontSize: '0.74rem', fontWeight: 600, color: '#241512' }}>
              Minimum grade
              <input type="number" step="0.01" value={form.min_grade} onChange={event => updateForm('min_grade', event.target.value)} style={{ ...fieldStyle, display: 'block', marginTop: 6 }} />
            </label>
            <label style={{ ...body, fontSize: '0.74rem', fontWeight: 600, color: '#241512' }}>
              Maximum grade
              <input type="number" step="0.01" value={form.max_grade} onChange={event => updateForm('max_grade', event.target.value)} style={{ ...fieldStyle, display: 'block', marginTop: 6 }} />
            </label>
          </div>
          <label className="sm:col-span-2" style={{ ...body, fontSize: '0.74rem', fontWeight: 600, color: '#241512' }}>
            Interpretation label
            <input maxLength={64} value={form.interpretation} onChange={event => updateForm('interpretation', event.target.value)} placeholder="e.g. Excellent, Passed, or Needs Improvement" style={{ ...fieldStyle, display: 'block', marginTop: 6 }} />
          </label>
          {error && <p role="alert" className="sm:col-span-2" style={{ ...body, color: '#A24A4A', fontSize: '0.78rem' }}>{error}</p>}
          {notice && <p role="status" className="sm:col-span-2" style={{ ...body, color: '#3F8A55', fontSize: '0.78rem' }}>{notice}</p>}
          <div className="sm:col-span-2">
            <button type="submit" disabled={saving} className="flex items-center justify-center gap-2"
              style={{ ...body, minHeight: 38, padding: '8px 14px', border: 0, borderRadius: 10, background: '#6D2140', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: saving ? 'wait' : 'pointer', opacity: saving ? 0.6 : 1 }}>
              <Plus size={14} />{saving ? 'Saving…' : 'Add interpretation rule'}
            </button>
          </div>
        </form>
      </section>

      <section style={{ background: '#FFFDF9', border: '1px solid #E7D8C7', borderRadius: 18, padding: 20 }}>
        <h2 style={{ ...body, fontSize: '1rem', fontWeight: 700, color: '#241512', marginBottom: 12 }}>Configured ranges</h2>
        {loading ? <p style={{ ...body, fontSize: '0.8rem', color: '#8A7A68' }}>Loading rules…</p>
          : rules.length === 0 ? <p style={{ ...body, fontSize: '0.8rem', color: '#8A7A68' }}>No interpretation rules are configured.</p>
            : <ul className="flex flex-col gap-2">
              {rules.map(rule => (
                <li key={rule.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5" style={{ background: '#F7F4EE', border: '1px solid #E7D8C7' }}>
                  <div className="min-w-0">
                    <p style={{ ...body, fontSize: '0.8rem', fontWeight: 700, color: '#241512' }}>{rule.interpretation} · {rule.min_grade}–{rule.max_grade}</p>
                    <p style={{ ...body, fontSize: '0.7rem', color: '#8A7A68', marginTop: 2 }}>
                      {educationLevelLabel(rule.education_level)} · {GRADING_SYSTEM_LABELS[rule.grading_system_type]} · {rule.grade_direction === 'lower_is_better' ? 'Lower is Better' : 'Higher is Better'}
                    </p>
                  </div>
                  <button type="button" onClick={() => deleteRule(rule.id)} disabled={deletingId !== null}
                    aria-label={`Delete ${rule.interpretation} rule`} title="Delete rule"
                    style={{ border: 0, borderRadius: 9, padding: 8, background: '#A24A4A12', color: '#A24A4A', cursor: deletingId !== null ? 'wait' : 'pointer', opacity: deletingId !== null ? 0.6 : 1 }}>
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>}
      </section>
    </div>
  );
};

export default GradeInterpretationRules;
