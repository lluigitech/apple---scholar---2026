export const EDUCATION_LEVELS = [
    { value: 'junior_high', label: 'Junior High School' },
    { value: 'senior_high', label: 'Senior High School (SHS)' },
    { value: 'college', label: 'College' },
];

export const GRADING_SYSTEM_LABELS = {
    percentage: 'Percentage-Based Grading (0–100)',
    numerical: 'Numerical Grading (1.00–5.00)',
    gpa: 'GPA-Based Grading (0.00–4.00)',
    custom: 'Custom Grading Scale',
};

const SYSTEMS_BY_EDUCATION_LEVEL = {
    junior_high: ['percentage', 'custom'],
    senior_high: ['percentage', 'gpa', 'custom'],
    college: ['numerical', 'gpa', 'percentage', 'custom'],
};

export const resolveEducationLevel = (yearLevel) => {
    const normalized = String(yearLevel || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    const grade = normalized.match(/^grade\s+(\d+)$/);
    if (grade) return Number(grade[1]) <= 10 ? 'junior_high' : 'senior_high';
    if (/^(college\s+[1-5]|(1st|2nd|3rd|4th|5th)\s+year(\s+college)?)$/.test(normalized)) return 'college';
    return '';
};

export const systemsForEducationLevel = (educationLevel) => SYSTEMS_BY_EDUCATION_LEVEL[educationLevel] || [];

export const defaultSystemForEducationLevel = (educationLevel) => (
    educationLevel === 'college' ? 'numerical' : 'percentage'
);

export const gradeRangeForSystem = (gradingSystem, customMin, customMax) => {
    const fixed = {
        percentage: { min: 0, max: 100, step: 0.01 },
        numerical: { min: 1, max: 5, step: 0.01 },
        gpa: { min: 0, max: 4, step: 0.01 },
    }[gradingSystem];
    if (fixed) return fixed;
    if (gradingSystem !== 'custom') return null;
    const min = Number(customMin);
    const max = Number(customMax);
    return Number.isFinite(min) && Number.isFinite(max) && min < max
        ? { min, max, step: 0.01 }
        : null;
};

export const educationLevelLabel = (educationLevel) => (
    EDUCATION_LEVELS.find((level) => level.value === educationLevel)?.label || 'Legacy submission'
);
