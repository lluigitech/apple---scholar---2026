const axios = require('axios');

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

const generateExecutiveRecommendation = async ({ yearLevel, analyticsSummary }) => {
    const apiKey = process.env.GROQ_API_KEY;
    const model = process.env.GROQ_MODEL;
    if (!apiKey || !model) {
        const error = new Error('Groq API key and model must be configured.');
        error.code = 'GROQ_NOT_CONFIGURED';
        throw error;
    }

    const response = await axios.post(GROQ_API_URL, {
        model,
        messages: [
            {
                role: 'system',
                content: [
                    'Write a concise English executive narrative summarizing the supplied school analytics.',
                    'When the selected period is completed or in progress, compare it with the immediately previous month using supplied metrics; state meaningful changes and use percentage-point differences for rates.',
                    'Use the supplied comparisonDeltas for exact changes instead of calculating them from counts. Say "percentage points" for rate differences, not percent.',
                    'For an in-progress selected month, call it month-to-date and do not treat lower raw counts than the full previous month as a decline. If the selected period is upcoming, say so and do not compare its activity with the previous month.',
                    'Do not claim that a change was caused by a particular action, and do not call higher counts an improvement without context. Mention when the previous month has insufficient data for comparison.',
                    'Treat roster size, average compliance, retention, and active operations as current snapshots; do not compare them with the previous month.',
                    'Compare registrations, sentiment, submission outcomes, attendance, scoring, and assigned-requirement submissions using their previous-month values. Report pending letter reviews for the selected month only.',
                    'Treat attendance rate as the share of recorded attendance entries marked present or late; do not make claims about unrecorded duties.',
                    'Requirement submission counts use current active scholars and date-based matching to assigned tasks, so describe them as a matched-record comparison rather than an exact historical roster snapshot.',
                    'If group attendance aggregates are available, summarize the group-level pattern without identifying or naming groups.',
                    'Do not describe trends beyond these two months, infer causes, or predict outcomes.',
                    'Do not classify high-risk scholars or invent facts. Use only the aggregate metrics provided.',
                    'If a data source is marked unavailable, do not treat its zero values as evidence of no activity.',
                    'Return 3 to 5 short sentences with a balanced summary and practical next steps. Mention when a section has insufficient data.',
                ].join(' '),
            },
            {
                role: 'user',
                content: JSON.stringify({ yearLevel, analyticsSummary }),
            },
        ],
        temperature: 0.2,
        reasoning_effort: 'low',
        max_completion_tokens: 512,
    }, {
        timeout: 15000,
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
    });

    const recommendation = response?.data?.choices?.[0]?.message?.content;
    if (typeof recommendation !== 'string' || !recommendation.trim()) {
        const error = new Error('Groq returned an empty recommendation.');
        error.code = 'GROQ_INVALID_RESPONSE';
        throw error;
    }

    return recommendation.trim().slice(0, 1800);
};

module.exports = { generateExecutiveRecommendation };
