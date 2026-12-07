
const axios = require('axios');

const DISTILBERT_API_URL =
    process.env.DISTILBERT_API_URL || 'http://127.0.0.1:5001';
const DISTILBERT_PARAGRAPH_TIMEOUT_MS =
    Number(process.env.DISTILBERT_PARAGRAPH_TIMEOUT_MS) || 30000;
const DISTILBERT_TOTAL_TIMEOUT_MS =
    Number(process.env.DISTILBERT_TOTAL_TIMEOUT_MS) || 9000;
const DISTILBERT_API_KEY = process.env.DISTILBERT_API_KEY || '';

const DISTILBERT_THRESHOLDS = Object.freeze({
    academic: 0.30,
    difficulties: 0.45,
    family: 0.55,
    self_improvement: 0.65,
});

class DistilBertError extends Error {
    constructor(code, message, cause) {
        super(message);
        this.name = 'DistilBertError';
        this.code = code;
        this.cause = cause;
    }
}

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
        if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
            throw new DistilBertError('DISTILBERT_TIMEOUT', 'DistilBERT evaluation timed out.', error);
        }
        throw new DistilBertError('DISTILBERT_UNAVAILABLE', 'DistilBERT evaluation is unavailable.', error);
    }

    if (!response.data?.success || !response.data?.results) {
        throw new DistilBertError('DISTILBERT_INVALID_RESPONSE', 'DistilBERT returned an invalid response.');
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
};
