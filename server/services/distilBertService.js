
const axios = require('axios');

const DISTILBERT_API_URL =
    process.env.DISTILBERT_API_URL || 'http://127.0.0.1:5001';
const DISTILBERT_PARAGRAPH_TIMEOUT_MS =
    Number(process.env.DISTILBERT_PARAGRAPH_TIMEOUT_MS) || 20000;
const DISTILBERT_TOTAL_TIMEOUT_MS =
    Number(process.env.DISTILBERT_TOTAL_TIMEOUT_MS) || 60000;
const DISTILBERT_API_KEY = process.env.DISTILBERT_API_KEY || '';
const DISTILBERT_HEALTH_TIMEOUT_MS =
    Number(process.env.DISTILBERT_HEALTH_TIMEOUT_MS) || 5000;
const EXPECTED_LABELS = [
    'academic',
    'self_improvement',
    'family',
    'difficulties',
];

const DISTILBERT_THRESHOLDS = Object.freeze({
    academic: 0.30,
    difficulties: 0.45,
    family: 0.55,
    self_improvement: 0.65,
});

class DistilBertError extends Error {
    constructor(code, message, cause, upstreamStatus = null) {
        super(message);
        this.name = 'DistilBertError';
        this.code = code;
        this.cause = cause;
        this.upstreamStatus = upstreamStatus;
    }
}

const getServiceBaseUrl = () => {
    try {
        const url = new URL(DISTILBERT_API_URL);
        return `${url.protocol}//${url.host}`;
    } catch {
        return '[invalid DISTILBERT_API_URL]';
    }
};

const logUpstreamFailure = (operation, error) => {
    const status = error?.response?.status || null;
    console.error('[distilbert] upstream request failed', {
        operation,
        service: getServiceBaseUrl(),
        code: error?.code || null,
        status,
        message: String(error?.response?.data?.error || error?.message || 'Unknown error').slice(0, 300),
    });
};

const classifyUpstreamError = (error, operation = 'classify') => {
    logUpstreamFailure(operation, error);
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        return new DistilBertError('DISTILBERT_TIMEOUT', 'DistilBERT evaluation timed out.', error);
    }
    if ([401, 403].includes(error.response?.status)) {
        return new DistilBertError(
            'DISTILBERT_AUTH_FAILED',
            'DistilBERT rejected backend authentication.',
            error,
            error.response.status
        );
    }
    if (error.response?.status === 503) {
        const upstreamCode = error.response.data?.code;
        const modelLoadFailed = upstreamCode === 'MODEL_LOAD_FAILED';
        return new DistilBertError(
            modelLoadFailed
                ? 'DISTILBERT_MODEL_LOAD_FAILED'
                : upstreamCode === 'MODEL_INFERENCE_FAILED'
                    ? 'DISTILBERT_INFERENCE_FAILED'
                    : 'DISTILBERT_MODEL_UNAVAILABLE',
            error.response.data?.error
                || 'DistilBERT reported that its model is unavailable.',
            error,
            503
        );
    }
    if (error.response) {
        return new DistilBertError(
            'DISTILBERT_UPSTREAM_ERROR',
            `DistilBERT returned HTTP ${error.response.status}.`,
            error,
            error.response.status
        );
    }
    return new DistilBertError(
        'DISTILBERT_UNAVAILABLE',
        'DistilBERT service could not be reached.',
        error
    );
};

const checkDistilBertHealth = async () => {
    try {
        const response = await axios.get(`${DISTILBERT_API_URL}/health`, {
            headers: DISTILBERT_API_KEY ? { 'X-API-Key': DISTILBERT_API_KEY } : {},
            timeout: DISTILBERT_HEALTH_TIMEOUT_MS,
        });
        const labels = response.data?.categories;
        const hasExpectedLabels = Array.isArray(labels)
            && EXPECTED_LABELS.every(label => labels.includes(label));
        if (response.data?.status !== 'online' || !hasExpectedLabels) {
            throw new DistilBertError(
                'DISTILBERT_INVALID_HEALTH',
                'DistilBERT health response is missing expected model labels.'
            );
        }
        return {
            status: 'online',
            model: response.data.model || 'DistilBERT',
            categories: labels,
            service: getServiceBaseUrl(),
        };
    } catch (error) {
        const normalized = error instanceof DistilBertError
            ? error
            : classifyUpstreamError(error, 'health');
        if (error instanceof DistilBertError) logUpstreamFailure('health', error);
        return {
            status: 'unavailable',
            code: normalized.code,
            message: normalized.message,
            upstream_status: normalized.upstreamStatus,
            service: getServiceBaseUrl(),
        };
    }
};

const classifyLetterWithDistilBert = async (text) => {
    if (typeof text !== 'string' || !text.trim()) {
        throw new Error('Letter text is required for DistilBERT classification.');
    }

    let response;
    try {
        response = await axios.post(
            `${DISTILBERT_API_URL}/classify`,
            { text },
            {
                headers: {
                    'Content-Type': 'application/json',
                    ...(DISTILBERT_API_KEY ? { 'X-API-Key': DISTILBERT_API_KEY } : {}),
                },
                timeout: DISTILBERT_PARAGRAPH_TIMEOUT_MS,
            }
        );
    } catch (error) {
        throw classifyUpstreamError(error);
    }

    if (!response.data?.success || !response.data?.results) {
        console.error('[distilbert] invalid classify response', {
            service: getServiceBaseUrl(),
            status: response.status,
            responseKeys: Object.keys(response.data || {}),
        });
        throw new DistilBertError('DISTILBERT_INVALID_RESPONSE', 'DistilBERT returned an invalid classification response.');
    }

    const results = response.data.results;
    for (const category of Object.keys(CONTENT_WEIGHTS)) {
        const result = results?.[category];
        const probability = Number(result?.probability);
        const prediction = result?.prediction;
        if (!Number.isFinite(probability) || probability < 0 || probability > 1
            || (prediction !== 0 && prediction !== 1)) {
            throw new DistilBertError(
                'DISTILBERT_INVALID_RESPONSE',
                `DistilBERT returned invalid classification data for ${category}.`
            );
        }
        const threshold = DISTILBERT_THRESHOLDS[category];
        results[category] = {
            probability,
            threshold,
            prediction: probability >= threshold ? 1 : 0,
        };
    }

    return results;
};

const CONTENT_WEIGHTS = Object.freeze({
    academic: 45,
    self_improvement: 7.5,
    family: 3.75,
    difficulties: 18.75,
});

const splitBodyParagraphs = (text) => {
    if (typeof text !== 'string') {
        return [];
    }

    return text
        .replace(/\r\n?/g, '\n')
        .split(/\n\s*\n+/)
        .map(paragraph => paragraph.trim())
        .filter(Boolean);
};

const evaluateLetterParagraphs = async (text) => {
    const paragraphs = splitBodyParagraphs(text);

    if (paragraphs.length === 0) {
        throw new Error('No body paragraphs found.');
    }

    const paragraphResults = [];

    const timeout = new Promise((_, reject) => {
        const timer = setTimeout(() => {
            reject(new DistilBertError(
                'DISTILBERT_TIMEOUT',
                'DistilBERT evaluation exceeded the bounded request timeout.'
            ));
        }, DISTILBERT_TOTAL_TIMEOUT_MS);
        if (typeof timer.unref === 'function') timer.unref();
    });

    const evaluate = async () => {
        for (let i = 0; i < paragraphs.length; i++) {
            const results = await classifyLetterWithDistilBert(paragraphs[i]);

            for (const category of Object.keys(CONTENT_WEIGHTS)) {
                const prediction = results?.[category]?.prediction;

                if (prediction !== 0 && prediction !== 1) {
                    throw new DistilBertError(
                        'DISTILBERT_INVALID_RESPONSE',
                        `Invalid prediction for ${category}`
                    );
                }
            }

            paragraphResults.push({
                paragraph_number: i + 1,
                results,
            });
        }
        return paragraphResults;
    };

    await Promise.race([evaluate(), timeout]);

    const categories = {};

    for (const [category, weight] of Object.entries(CONTENT_WEIGHTS)) {
        const present = paragraphResults.some(
            paragraph => paragraph.results[category].prediction === 1
        );

        categories[category] = {
            prediction: present ? 1 : 0,
            present,
            score: present ? weight : 0,
            max_score: weight,
        };
    }

    const contentScore = Object.values(categories).reduce(
        (total, category) => total + category.score,
        0
    );

    const missingCategories = Object.keys(categories).filter(
        category => !categories[category].present
    );

    return {
        paragraph_count: paragraphs.length,
        paragraph_results: paragraphResults,
        categories,
        content_score: contentScore,
        max_content_score: 75,
        missing_categories: missingCategories,
    };
};

module.exports = {
    classifyLetterWithDistilBert,
    splitBodyParagraphs,
    evaluateLetterParagraphs,
    CONTENT_WEIGHTS,
    DISTILBERT_THRESHOLDS,
    DistilBertError,
    checkDistilBertHealth,
};
