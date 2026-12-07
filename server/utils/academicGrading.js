const EDUCATION_LEVELS = new Set(['junior_high', 'senior_high', 'college']);
const GRADING_SYSTEMS = new Set(['percentage', 'numerical', 'gpa', 'custom']);
const GRADE_DIRECTIONS = new Set(['lower_is_better', 'higher_is_better']);
const SYSTEMS_BY_EDUCATION_LEVEL = {
    junior_high: new Set(['percentage', 'custom']),
    senior_high: new Set(['percentage', 'gpa', 'custom']),
    college: new Set(['numerical', 'gpa', 'percentage', 'custom']),
};

const resolveEducationLevel = (yearLevel) => {
    const normalized = String(yearLevel || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    const match = normalized.match(/^grade\s+(\d+)$/);
    if (match) return Number(match[1]) <= 10 ? 'junior_high' : 'senior_high';
    if (/^(college\s+[1-5]|(1st|2nd|3rd|4th|5th)\s+year(\s+college)?)$/.test(normalized)) return 'college';
    return null;
};

const fixedRangeFor = (gradingSystem) => ({
    percentage: { min: 0, max: 100 },
    numerical: { min: 1, max: 5 },
    gpa: { min: 0, max: 4 },
})[gradingSystem] || null;

const validateGradeSubmission = ({
    educationLevel,
    gradingSystem,
    gradeDirection,
    gradeScaleMin,
    gradeScaleMax,
    subjects,
}) => {
    if (!EDUCATION_LEVELS.has(educationLevel)) return { error: 'Select a valid education level.' };
    if (!GRADING_SYSTEMS.has(gradingSystem)) return { error: 'Select a valid grading system.' };
    if (!SYSTEMS_BY_EDUCATION_LEVEL[educationLevel].has(gradingSystem)) {
        return { error: 'That grading system is not available for the selected education level.' };
    }
    if (!GRADE_DIRECTIONS.has(gradeDirection)) return { error: 'Select a valid grading direction.' };
    if (['percentage', 'gpa'].includes(gradingSystem) && gradeDirection !== 'higher_is_better') {
        return { error: 'Percentage and GPA grading must use Higher is Better.' };
    }
    if (gradingSystem === 'custom' && (
        gradeScaleMin == null || String(gradeScaleMin).trim() === ''
        || gradeScaleMax == null || String(gradeScaleMax).trim() === ''
    )) {
        return { error: 'Enter a valid grading scale minimum and maximum.' };
    }

    const fixedRange = fixedRangeFor(gradingSystem);
    const min = fixedRange ? fixedRange.min : Number(gradeScaleMin);
    const max = fixedRange ? fixedRange.max : Number(gradeScaleMax);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max || Math.abs(min) > 99999.99 || Math.abs(max) > 99999.99) {
        return { error: 'Enter a valid grading scale minimum and maximum.' };
    }

    if (!Array.isArray(subjects) || subjects.length === 0 || subjects.length > 100) {
        return { error: 'Add between 1 and 100 subjects with grades.' };
    }

    const normalizedSubjects = [];
    for (const subject of subjects) {
        const subjectName = String(subject?.subject_name || '').trim();
        const grade = subject?.grade == null || String(subject.grade).trim() === ''
            ? NaN
            : Number(subject.grade);
        const units = educationLevel === 'college' ? Number(subject?.units) : 1;
        if (!subjectName || subjectName.length > 255 || !Number.isFinite(grade)) {
            return { error: 'Each subject needs a valid name and grade.' };
        }
        if (grade < min || grade > max) {
            return { error: `Invalid grade for ${subjectName}. Must be between ${min} and ${max}.` };
        }
        if (!Number.isFinite(units) || units <= 0 || units > 100) {
            return { error: `Enter valid units for ${subjectName}.` };
        }
        normalizedSubjects.push({ subject_name: subjectName, grade, units });
    }

    const totalUnits = normalizedSubjects.reduce((sum, subject) => sum + subject.units, 0);
    const weightedTotal = normalizedSubjects.reduce((sum, subject) => sum + subject.grade * subject.units, 0);
    const originalAverage = totalUnits > 0 ? Number((weightedTotal / totalUnits).toFixed(2)) : null;

    return {
        value: {
            educationLevel,
            gradingSystem,
            gradeDirection,
            gradeScaleMin: min,
            gradeScaleMax: max,
            subjects: normalizedSubjects,
            totalUnits,
            originalAverage,
            legacyGradeScale: educationLevel === 'college' ? 'college' : 'k12',
        },
    };
};

const validateInterpretationRule = (rule) => {
    if (
        rule?.min_grade == null || String(rule.min_grade).trim() === ''
        || rule?.max_grade == null || String(rule.max_grade).trim() === ''
        || !SYSTEMS_BY_EDUCATION_LEVEL[rule?.education_level]?.has(rule?.grading_system_type)
    ) return null;
    const min = Number(rule?.min_grade);
    const max = Number(rule?.max_grade);
    const interpretation = String(rule?.interpretation || '').trim();
    if (
        !EDUCATION_LEVELS.has(rule?.education_level)
        || !GRADING_SYSTEMS.has(rule?.grading_system_type)
        || !GRADE_DIRECTIONS.has(rule?.grade_direction)
        || !Number.isFinite(min)
        || !Number.isFinite(max)
        || min > max
        || Math.abs(min) > 99999.99
        || Math.abs(max) > 99999.99
        || !interpretation
        || interpretation.length > 64
    ) return null;
    return {
        education_level: rule.education_level,
        grading_system_type: rule.grading_system_type,
        grade_direction: rule.grade_direction,
        min_grade: min,
        max_grade: max,
        interpretation,
    };
};

module.exports = {
    EDUCATION_LEVELS,
    GRADING_SYSTEMS,
    GRADE_DIRECTIONS,
    resolveEducationLevel,
    validateGradeSubmission,
    validateInterpretationRule,
};
