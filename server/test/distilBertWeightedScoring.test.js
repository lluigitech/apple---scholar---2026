const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const distilBert = require('../services/distilBertService');
const { evaluateWeightedLetter } = require('../services/weightedLetterScoring');

test('weighted hybrid scoring awards repeated category detections only once', async () => {
    const originalPost = axios.post;
    axios.post = async () => ({
        data: {
            success: true,
            results: {
                academic: { probability: 0.31, threshold: 0.30, prediction: 1 },
                difficulties: { probability: 0.46, threshold: 0.45, prediction: 1 },
                family: { probability: 0.56, threshold: 0.55, prediction: 1 },
                self_improvement: { probability: 0.66, threshold: 0.65, prediction: 1 },
            },
        },
    });

    try {
        const evaluation = await evaluateWeightedLetter({
            body: 'Academic work.\n\nMore academic work.\n\nA final academic update.',
            completedInfoFields: 6,
            totalInfoFields: 6,
            pictureCount: 2,
            captionedPictureCount: 2,
        });

        assert.equal(evaluation.scoring_method, 'distilbert_weighted_v1');
        assert.equal(evaluation.content_score, 75);
        assert.equal(evaluation.rule_score, 25);
        assert.equal(evaluation.overall_score, 100);
        assert.deepEqual(evaluation.missing_categories, []);
        assert.equal(evaluation.paragraph_results.length, 3);
    } finally {
        axios.post = originalPost;
    }
});

test('weighted hybrid scoring reports missing categories and incomplete structure', async () => {
    const originalPost = axios.post;
    axios.post = async () => ({
        data: {
            success: true,
            results: {
                academic: { probability: 0.10, threshold: 0.30, prediction: 0 },
                difficulties: { probability: 0.10, threshold: 0.45, prediction: 0 },
                family: { probability: 0.10, threshold: 0.55, prediction: 0 },
                self_improvement: { probability: 0.10, threshold: 0.65, prediction: 0 },
            },
        },
    });

    try {
        const evaluation = await evaluateWeightedLetter({
            body: 'Only one incomplete update.',
            completedInfoFields: 4,
            totalInfoFields: 6,
            pictureCount: 0,
            captionedPictureCount: 0,
        });

        assert.equal(evaluation.content_score, 0);
        assert.equal(evaluation.rule_score, 5);
        assert.deepEqual(
            evaluation.missing_categories,
            ['academic', 'self_improvement', 'family', 'difficulties']
        );
        assert.equal(evaluation.requirements_complete, false);
    } finally {
        axios.post = originalPost;
    }
});

test('one paragraph, complete information, one picture and caption score 14.17 structurally and 59.17 with academic only', async () => {
    const originalPost = axios.post;
    axios.post = async () => ({
        data: {
            success: true,
            results: {
                academic: { probability: 0.31, threshold: 0.30, prediction: 1 },
                difficulties: { probability: 0.10, threshold: 0.45, prediction: 0 },
                family: { probability: 0.10, threshold: 0.55, prediction: 0 },
                self_improvement: { probability: 0.10, threshold: 0.65, prediction: 0 },
            },
        },
    });
    try {
        const evaluation = await evaluateWeightedLetter({
            body: 'I completed my assignments and attended classes.',
            completedInfoFields: 6,
            totalInfoFields: 6,
            pictureCount: 1,
            captionedPictureCount: 1,
        });
        assert.equal(evaluation.rule_score, 14.17);
        assert.equal(evaluation.content_score, 45);
        assert.equal(evaluation.overall_score, 59.17);
    } finally {
        axios.post = originalPost;
    }
});

test('DistilBERT unavailable and timeout errors remain explicit', async () => {
    const originalPost = axios.post;
    axios.post = async () => {
        const error = new Error('offline');
        error.code = 'ECONNREFUSED';
        throw error;
    };
    try {
        await assert.rejects(
            distilBert.classifyLetterWithDistilBert('A progress update'),
            error => error.code === 'DISTILBERT_UNAVAILABLE'
        );
    } finally {
        axios.post = originalPost;
    }
});
