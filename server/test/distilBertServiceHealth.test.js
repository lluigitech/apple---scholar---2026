const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const {
    checkDistilBertHealth,
    classifyLetterWithDistilBert,
} = require('../services/distilBertService');

test('DistilBERT health check reports the loaded model and expected categories', async () => {
    const originalGet = axios.get;
    axios.get = async () => ({
        data: {
            status: 'online',
            model: 'Kalinga DistilBERT',
            categories: ['academic', 'self_improvement', 'family', 'difficulties'],
        },
    });

    try {
        const health = await checkDistilBertHealth();
        assert.equal(health.status, 'online');
        assert.equal(health.model, 'Kalinga DistilBERT');
        assert.equal(health.categories.length, 4);
    } finally {
        axios.get = originalGet;
    }
});

test('DistilBERT health check returns explicit unavailable status', async () => {
    const originalGet = axios.get;
    axios.get = async () => {
        const error = new Error('connection refused');
        error.code = 'ECONNREFUSED';
        throw error;
    };

    try {
        const health = await checkDistilBertHealth();
        assert.equal(health.status, 'unavailable');
        assert.equal(health.code, 'DISTILBERT_UNAVAILABLE');
    } finally {
        axios.get = originalGet;
    }
});

test('DistilBERT authentication errors are distinguishable from connection failures', async () => {
    const originalPost = axios.post;
    axios.post = async () => {
        const error = new Error('unauthorized');
        error.response = { status: 401, data: { error: 'Unauthorized.' } };
        throw error;
    };

    try {
        await assert.rejects(
            classifyLetterWithDistilBert('A study update'),
            error => error.code === 'DISTILBERT_AUTH_FAILED' && error.upstreamStatus === 401
        );
    } finally {
        axios.post = originalPost;
    }
});

test('DistilBERT model initialization failure is exposed by health check', async () => {
    const originalGet = axios.get;
    axios.get = async () => {
        const error = new Error('Model file missing.');
        error.response = {
            status: 503,
            data: { code: 'MODEL_LOAD_FAILED', error: 'Model file missing.' },
        };
        throw error;
    };

    try {
        const health = await checkDistilBertHealth();
        assert.equal(health.status, 'unavailable');
        assert.equal(health.code, 'DISTILBERT_MODEL_LOAD_FAILED');
        assert.equal(health.upstream_status, 503);
    } finally {
        axios.get = originalGet;
    }
});
