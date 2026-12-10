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

const CONTENT_GUIDANCE = {
    academic: {
        label: 'Academic updates',
        threshold: 0.30,
        advice: 'Write about your classes, assignments, grades, or academic progress.',
    },
    difficulties: {
        label: 'Difficulties or problems',
        threshold: 0.45,
        advice: 'Describe a relevant challenge you experienced and how you are addressing it.',
    },
    self_improvement: {
        label: 'Self-improvement',
        threshold: 0.65,
        advice: 'Include a goal, new skill, or personal growth update.',
    },
    family: {
        label: 'Family updates',
        threshold: 0.55,
        advice: 'Add a relevant update about your family or home situation.',
    },
};

const STRUCTURAL_GUIDANCE = {
    scholar_information: {
        label: 'Scholar information',
        detail: criterion => `${criterion.completed_fields ?? 0} of ${criterion.total_fields ?? 0} required fields are complete.`,
    },
    paragraph_structure: {
        label: 'Paragraph structure',
        detail: criterion => `${criterion.paragraph_count ?? 0} of ${criterion.required_count ?? 3} required body paragraphs.`,
    },
    picture_documentation: {
        label: 'Picture documentation',
        detail: criterion => `${criterion.picture_count ?? 0} of ${criterion.required_count ?? 2} required photos.`,
    },
    picture_captions: {
        label: 'Picture captions',
        detail: criterion => `${criterion.captioned_picture_count ?? 0} of ${criterion.required_count ?? 2} photos have valid captions.`,
    },
};

const CHECKLIST_GUIDANCE = {
    name: 'Enter the scholar name.',
    age: 'Enter the scholar age.',
    year: 'Select or enter the year level.',
    course: 'Enter the course or track/strand for the selected year level.',
    school: 'Enter the school name.',
    date: 'Add the monthly report date.',
    paragraphs: 'Split the letter body into at least three paragraphs.',
    media: 'Attach at least two documentation photos.',
    captions: 'Add a valid caption to at least two photos.',
};

export function buildEvaluationSummary(evaluation) {
    const scoreReasons = [];
    const nextSteps = [];
    const addNextStep = message => {
        if (message && !nextSteps.includes(message)) nextSteps.push(message);
    };

    if (evaluation?.flagged || !Number.isFinite(evaluation?.overallScore)) {
        addNextStep(evaluation?.flagged
            ? `No score was calculated because the letter did not pass the initial monthly-letter check: ${evaluation.flagReason || 'Please review the letter and try again.'}`
            : 'No numeric overall score was returned, so this review cannot explain a score yet.');
        (evaluation?.checklist || []).forEach(({ item, passed }) => {
            if (!passed) addNextStep(CHECKLIST_GUIDANCE[item.id] || item.label);
        });
        return {
            scoreReasons,
            nextSteps,
            scoreUnavailable: true,
            hasIssues: true,
        };
    }

    Object.entries(CONTENT_GUIDANCE).forEach(([key, guidance]) => {
        const category = evaluation?.content_breakdown?.[key];
        if (!category) return;

        const score = Number(category.score || 0);
        const maxScore = Number(category.max_score || ({
            academic: 45,
            difficulties: 18.75,
            self_improvement: 7.5,
            family: 3.75,
        })[key]);
        if (score >= maxScore) return;

        const detection = category.present ? 'not fully credited' : 'not detected in the letter';
        if (!category.present) {
            const signals = (evaluation?.paragraph_results || [])
                .map(paragraph => paragraph?.results?.[key])
                .filter(result => Number.isFinite(Number(result?.probability)));
            if (signals.length) {
                const strongestSignal = signals.reduce((strongest, result) =>
                    Number(result.probability) > Number(strongest.probability) ? result : strongest
                );
                const threshold = Number.isFinite(Number(strongestSignal.threshold))
                    ? Number(strongestSignal.threshold)
                    : guidance.threshold;
                scoreReasons.push(
                    `${guidance.label}: no paragraph met the AI cutoff; highest confidence was ${(Number(strongestSignal.probability) * 100).toFixed(1)}% against a ${(threshold * 100).toFixed(0)}% cutoff (${score.toFixed(2)} / ${maxScore} points).`
                );
            } else {
                scoreReasons.push(
                    `${guidance.label}: ${detection} (${score.toFixed(2)} / ${maxScore} points).`
                );
            }
        } else {
            scoreReasons.push(
                `${guidance.label}: ${detection} (${score.toFixed(2)} / ${maxScore} points).`
            );
        }
        if (!category.present) addNextStep(guidance.advice);
    });

    Object.entries(STRUCTURAL_GUIDANCE).forEach(([key, guidance]) => {
        const criterion = evaluation?.rule_breakdown?.[key];
        if (!criterion) return;

        const score = Number(criterion.score || 0);
        const maxScore = Number(criterion.max_score || ({
            scholar_information: 5,
            paragraph_structure: 5,
            picture_documentation: 10,
            picture_captions: 5,
        })[key]);
        if (score >= maxScore) return;

        scoreReasons.push(
            `${guidance.label}: ${guidance.detail(criterion)} (${score.toFixed(2)} / ${maxScore} points).`
        );
    });

    (evaluation?.checklist || []).forEach(({ item, passed }) => {
        if (!passed) addNextStep(CHECKLIST_GUIDANCE[item.id] || item.label);
    });
    (evaluation?.missing_categories || []).forEach(category => {
        addNextStep(CONTENT_GUIDANCE[category]?.advice);
    });
    (evaluation?.missing_requirements || []).forEach(addNextStep);
    if (evaluation?.requirements_complete === false && nextSteps.length === 0) {
        addNextStep('Review the submission checklist for incomplete monthly letter requirements.');
    }

    return {
        scoreReasons,
        nextSteps,
        scoreUnavailable: false,
        hasIssues: scoreReasons.length > 0 || nextSteps.length > 0 || evaluation?.requirements_complete === false,
    };
}
