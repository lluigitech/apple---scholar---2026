import { getEducationStage, hasEducationProgram } from './educationStage.js';

export const LETTER_BODY_MAX = 75;
export const STRUCTURAL_MAX = 25;
export const OVERALL_MAX = 100;

export function countWords(text) {
    return String(text || '').match(/\p{L}+(?:['\u2019-]\p{L}+)*|\p{N}+/gu)?.length || 0;
}

export function countParagraphs(text) {
    return String(text || '')
        .replace(/\r\n?/g, '\n')
        .split(/\n\s*\n+/)
        .map(paragraph => paragraph.trim())
        .filter(Boolean).length;
}

export function classifyQualityScore(score) {
    const normalized = Math.min(Math.max(Number(score) || 0, 0), OVERALL_MAX);
    if (normalized >= 90) return { riskLevel: 'accepted', riskColor: '#16a34a', riskLabel: 'Excellent', accepted: true, qualityStatus: 'accepted' };
    if (normalized >= 75) return { riskLevel: 'accepted', riskColor: '#16a34a', riskLabel: 'Good', accepted: true, qualityStatus: 'accepted' };
    if (normalized >= 50) return { riskLevel: 'medium', riskColor: '#d97704', riskLabel: 'Needs Improvement', accepted: false, qualityStatus: 'medium_risk' };
    return { riskLevel: 'high', riskColor: '#ef4444', riskLabel: 'Non-Compliant', accepted: false, qualityStatus: 'high_risk' };
}

const text = value => value === null || value === undefined ? '' : String(value).trim();

export const CHECKLIST = [
    { id: 'name', label: 'Scholar name filled in', check: info => text(info.name).length > 2 },
    { id: 'age', label: 'Age provided', check: info => text(info.age).length > 0 },
    { id: 'year', label: 'Year level provided', check: info => text(info.year).length > 0 },
    { id: 'course', label: 'Course or track/strand provided', check: info =>
        !hasEducationProgram(info.year)
        || text(getEducationStage(info.year) === 'senior_high' ? info.track_strand : info.course).length > 2
    },
    { id: 'school', label: 'School provided', check: info => text(info.school).length > 2 },
    { id: 'date', label: 'Report date provided', check: info => text(info.date).length > 0 },
    { id: 'paragraphs', label: 'At least three body paragraphs', check: (_, body) => countParagraphs(body) >= 3 },
    { id: 'media', label: 'At least two documentation photos', check: (_, __, media) => Array.isArray(media) && media.length >= 2 },
    { id: 'captions', label: 'At least two valid picture captions', check: (_, __, media) =>
        Array.isArray(media) && media.filter(item => text(item.description).length > 3).length >= 2
    },
];
