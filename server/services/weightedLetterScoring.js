const {
    splitBodyParagraphs,
    evaluateLetterParagraphs,
} = require('./distilBertService');

const RULE_WEIGHTS = Object.freeze({
    scholar_information: 5,
    paragraph_structure: 5,
    picture_documentation: 10,
    picture_captions: 5,
});

const roundScore = (value) =>
    Math.round((value + Number.EPSILON) * 100) / 100;

const calculateRuleBasedScore = ({
    body,
    completedInfoFields,
    totalInfoFields,
    pictureCount,
    captionedPictureCount,
}) => {
    const counts = [
        completedInfoFields,
        totalInfoFields,
        pictureCount,
        captionedPictureCount,
    ];

    if (counts.some(
        value => !Number.isInteger(value) || value < 0
    )) {
        throw new Error('Invalid structural evaluation counts.');
    }

    if (
        totalInfoFields === 0 ||
        completedInfoFields > totalInfoFields ||
        captionedPictureCount > pictureCount
    ) {
        throw new Error('Inconsistent structural evaluation counts.');
    }

    const paragraphCount = splitBodyParagraphs(body).length;

    const informationScore =
        RULE_WEIGHTS.scholar_information *
        (completedInfoFields / totalInfoFields);

    const paragraphScore =
        RULE_WEIGHTS.paragraph_structure *
        Math.min(paragraphCount / 3, 1);

    const documentationScore =
        RULE_WEIGHTS.picture_documentation *
        Math.min(pictureCount / 2, 1);

    const captionScore =
        RULE_WEIGHTS.picture_captions *
        Math.min(captionedPictureCount / 2, 1);

    const breakdown = {
        scholar_information: {
            score: roundScore(informationScore),
            max_score: 5,
            completed_fields: completedInfoFields,
            total_fields: totalInfoFields,
        },

        paragraph_structure: {
            score: roundScore(paragraphScore),
            max_score: 5,
            paragraph_count: paragraphCount,
            required_count: 3,
        },

        picture_documentation: {
            score: roundScore(documentationScore),
            max_score: 10,
            picture_count: pictureCount,
            required_count: 2,
        },

        picture_captions: {
            score: roundScore(captionScore),
            max_score: 5,
            captioned_picture_count: captionedPictureCount,
            required_count: 2,
        },
    };

    const ruleScore = roundScore(
        Object.values(breakdown).reduce(
            (total, criterion) => total + criterion.score,
            0
        )
    );

    const missingRequirements = [];

    if (completedInfoFields < totalInfoFields) {
        missingRequirements.push(
            'Complete all required scholar information.'
        );
    }

    if (paragraphCount < 3) {
        missingRequirements.push(
            'Provide at least three body paragraphs.'
        );
    }

    if (pictureCount < 2) {
        missingRequirements.push(
            'Provide at least two documentation pictures.'
        );
    }

    if (captionedPictureCount < 2) {
        missingRequirements.push(
            'Provide valid captions for at least two pictures.'
        );
    }

    return {
        rule_score: ruleScore,
        max_rule_score: 25,
        breakdown,
        missing_requirements: missingRequirements,
    };
};

const evaluateWeightedLetter = async (input) => {
    const ruleEvaluation = calculateRuleBasedScore(input);
    const contentEvaluation = await evaluateLetterParagraphs(input.body);

    const overallScore = roundScore(
        ruleEvaluation.rule_score +
        contentEvaluation.content_score
    );

    const categoryFeedback = {
        academic: 'Include updates about your academic progress, classes, or assignments.',
        difficulties: 'Include relevant difficulties, problems, or challenges you experienced.',
        self_improvement: 'Include updates about personal growth, goals, or self-improvement.',
        family: 'Include relevant updates about your family situation.',
    };
    const feedback = [
        ...contentEvaluation.missing_categories.map(category => ({
            code: `MISSING_${category.toUpperCase()}`,
            category,
            message: categoryFeedback[category],
        })),
        ...ruleEvaluation.missing_requirements.map(requirement => ({
            code: 'INCOMPLETE_STRUCTURAL_REQUIREMENT',
            message: requirement,
        })),
    ];

    return {
        scoring_method: 'distilbert_weighted_v1',
        overall_score: overallScore,
        max_overall_score: 100,
        rule_score: ruleEvaluation.rule_score,
        max_rule_score: 25,
        content_score: contentEvaluation.content_score,
        max_content_score: 75,
        rule_breakdown: ruleEvaluation.breakdown,
        content_breakdown: contentEvaluation.categories,
        paragraph_count: contentEvaluation.paragraph_count,
        paragraph_results: contentEvaluation.paragraph_results,
        missing_requirements: ruleEvaluation.missing_requirements,
        missing_categories: contentEvaluation.missing_categories,
        automated_feedback: feedback,
        requirements_complete:
            ruleEvaluation.missing_requirements.length === 0 &&
            contentEvaluation.missing_categories.length === 0,
    };
};

module.exports = {
    RULE_WEIGHTS,
    calculateRuleBasedScore,
    evaluateWeightedLetter,
};
