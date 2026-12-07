const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
    validateGradeSubmission,
    validateInterpretationRule,
} = require('../utils/academicGrading');

const gradeSubmission = overrides => validateGradeSubmission({
    educationLevel: 'college',
    gradingSystem: 'numerical',
    gradeDirection: 'lower_is_better',
    subjects: [
        { subject_name: 'Mathematics', grade: 1.5, units: 3 },
        { subject_name: 'History', grade: 2, units: 2 },
    ],
    ...overrides,
});

test('college numerical grades preserve the original scale and calculate a unit-weighted average', () => {
    const result = gradeSubmission({});

    assert.equal(result.error, undefined);
    assert.equal(result.value.originalAverage, 1.7);
    assert.equal(result.value.totalUnits, 5);
    assert.equal(result.value.gradeScaleMin, 1);
    assert.equal(result.value.gradeScaleMax, 5);
});

test('grade validation enforces education-level systems and direction-specific fixed scales', () => {
    assert.match(gradeSubmission({ educationLevel: 'junior_high' }).error, /not available/);
    assert.equal(gradeSubmission({ gradeDirection: 'higher_is_better' }).error, undefined);
    assert.match(gradeSubmission({
        gradingSystem: 'gpa',
        gradeDirection: 'lower_is_better',
    }).error, /Higher is Better/);
});

test('custom scales require explicit bounds and reject grades outside the configured range', () => {
    const options = {
        educationLevel: 'junior_high',
        gradingSystem: 'custom',
        gradeDirection: 'higher_is_better',
        gradeScaleMin: '',
        gradeScaleMax: 10,
    };
    assert.match(gradeSubmission(options).error, /minimum and maximum/);

    const outOfRange = gradeSubmission({
        ...options,
        gradeScaleMin: 0,
        subjects: [{ subject_name: 'Science', grade: 11 }],
    });
    assert.match(outOfRange.error, /between 0 and 10/);
});

test('empty subject grades are rejected instead of coercing to zero', () => {
    const result = gradeSubmission({
        gradingSystem: 'percentage',
        gradeDirection: 'higher_is_better',
        educationLevel: 'senior_high',
        subjects: [{ subject_name: 'English', grade: '' }],
    });

    assert.match(result.error, /valid name and grade/);
});

test('interpretation rules reject unsupported education and grading-system combinations', () => {
    const validRule = {
        education_level: 'college',
        grading_system_type: 'numerical',
        grade_direction: 'lower_is_better',
        min_grade: 1,
        max_grade: 1.25,
        interpretation: 'Excellent',
    };
    assert.deepEqual(validateInterpretationRule(validRule), validRule);
    assert.equal(validateInterpretationRule({
        ...validRule,
        education_level: 'junior_high',
    }), null);
});
