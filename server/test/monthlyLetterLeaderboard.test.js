const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

const dbPath = require.resolve('../config/db');
const fakeDb = { promise: null };
const fakeDbModule = new Module(dbPath, module);
fakeDbModule.filename = dbPath;
fakeDbModule.loaded = true;
fakeDbModule.exports = fakeDb;
require.cache[dbPath] = fakeDbModule;

const scholarController = require('../controllers/scholarController');

delete require.cache[dbPath];

const invokeLeaderboard = async ({
    period = '2026-03',
    scholarId = 'S-1',
    role = 'scholar',
    yearLevel = 'grade_7',
    fixtures = [],
} = {}) => {
    const queries = [];
    fakeDb.promise = () => ({
        query: async (sql, values = []) => {
            queries.push({ sql, values });
            if (sql.includes('SELECT DISTINCT')) return [[{ period: '2026-03' }]];
            if (sql.includes('SELECT year_level FROM users')) return [[{ year_level: yearLevel }]];
            return [fixtures];
        },
    });

    let statusCode = 200;
    let body;
    const response = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(value) {
            body = value;
            return this;
        },
    };

    await scholarController.getMonthlyLetterLeaderboard({
        query: { period },
        user: { role, scholar_id: scholarId },
    }, response);
    return { statusCode, body, queries };
};

test('one finalized score is ranked first and returned only as public ranking fields', async () => {
    const { statusCode, body, queries } = await invokeLeaderboard({
        fixtures: [{ scholar_id: 'S-1', full_name: 'Scholar One', year_level: 'grade_7', score: '100.00' }],
    });

    assert.equal(statusCode, 200);
    assert.deepEqual(body.leaderboards.overall, [{ name: 'Scholar One', rank: 1 }]);
    assert.deepEqual(body.leaderboards.juniorHigh, [{ name: 'Scholar One', rank: 1 }]);
    assert.deepEqual(body.personal, {
        score: 100,
        rank: 1,
        totalScholars: 1,
        group: 'juniorHigh',
        groupRank: 1,
        groupTotalScholars: 1,
        rating: 'Excellent Performance',
    });
    assert.equal(Object.hasOwn(body.leaderboards.overall[0], 'score'), false);
    assert.equal(body.canViewScores, false);
    const rankingQuery = queries.find(query => query.sql.includes('AVG(s.quality_score)'));
    assert.match(rankingQuery.sql, /s\.submission_type = 'letter'/);
    assert.match(rankingQuery.sql, /s\.status = 'approved'/);
    assert.match(rankingQuery.sql, /s\.finalized_at IS NOT NULL/);
    assert.match(rankingQuery.sql, /s\.quality_score BETWEEN 0 AND 100/);
});

test('all fifteen top ties are shown and the next score receives competition rank sixteen', async () => {
    const fixtures = Array.from({ length: 15 }, (_, index) => ({
        scholar_id: `S-${index + 1}`,
        full_name: `Scholar ${index + 1}`,
        year_level: 'grade_7',
        score: '100',
    }));
    fixtures.push({ scholar_id: 'S-16', full_name: 'Scholar 16', year_level: 'grade_7', score: '99' });

    const { body } = await invokeLeaderboard({ scholarId: 'S-16', fixtures });

    assert.equal(body.leaderboards.juniorHigh.length, 15);
    assert.ok(body.leaderboards.juniorHigh.every(row => row.rank === 1));
    assert.equal(body.leaderboards.overall.length, 16);
    assert.deepEqual(body.personal, {
        score: 99,
        rank: 16,
        totalScholars: 16,
        group: 'juniorHigh',
        groupRank: 16,
        groupTotalScholars: 16,
        rating: 'Excellent Performance',
    });
});

test('overall Top 20 includes every scholar tied at the cutoff and keeps the next rank private', async () => {
    const fixtures = Array.from({ length: 21 }, (_, index) => ({
        scholar_id: `S-${index + 1}`,
        full_name: `Scholar ${index + 1}`,
        year_level: 'grade_7',
        score: '100',
    }));
    fixtures.push({ scholar_id: 'S-22', full_name: 'Scholar 22', year_level: 'grade_7', score: '99' });

    const { body } = await invokeLeaderboard({ scholarId: 'S-22', fixtures });

    assert.equal(body.leaderboards.overall.length, 21);
    assert.ok(body.leaderboards.overall.every(row => row.rank === 1));
    assert.ok(body.leaderboards.overall.every(row => row.name !== 'Scholar 22'));
    assert.equal(body.personal.rank, 22);
});

test('duplicate submissions are grouped by scholar and ties do not use name or submission time', async () => {
    const { body, queries } = await invokeLeaderboard({
        fixtures: [
            { scholar_id: 'S-1', full_name: 'Alpha', score: '88' },
            { scholar_id: 'S-2', full_name: 'Beta', score: '88' },
            { scholar_id: 'S-3', full_name: 'Outside top', score: '70' },
        ],
    });

    assert.deepEqual(body.leaderboards.overall.map(row => row.rank), [1, 1, 3]);
    assert.ok(body.leaderboards.overall.every(row => !Object.hasOwn(row, 'score')));
    assert.match(queries[1].sql, /AVG\(s\.quality_score\)/);
    assert.match(queries[1].sql, /GROUP BY s\.scholar_id/);
    assert.doesNotMatch(queries[1].sql, /ORDER BY[^;]*(full_name|submitted_at)/i);
});

test('only approved finalized scores in the selected submission month qualify', async () => {
    const { queries } = await invokeLeaderboard({ period: '2026-02' });

    assert.match(queries[1].sql, /s\.submission_type = 'letter'/);
    assert.match(queries[1].sql, /s\.status = 'approved'/);
    assert.match(queries[1].sql, /s\.finalized_at IS NOT NULL/);
    assert.match(queries[1].sql, /s\.quality_score BETWEEN 0 AND 100/);
    assert.deepEqual(queries[1].values, ['2026-02-01', '2026-02-01']);
    assert.deepEqual(queries[0].values, []);
});

test('invalid period is rejected without querying and scholars without a score are unranked', async () => {
    const invalid = await invokeLeaderboard({ period: '2026-13' });
    assert.equal(invalid.statusCode, 400);
    assert.equal(invalid.queries.length, 0);

    const { body } = await invokeLeaderboard({ scholarId: 'S-NO-SCORE', fixtures: [] });
    assert.deepEqual(body.leaderboards.overall, []);
    assert.deepEqual(body.personal, {
        score: null,
        rank: null,
        totalScholars: 0,
        group: 'juniorHigh',
        groupRank: null,
        groupTotalScholars: 0,
        rating: null,
    });
});

test('leaderboards are queried independently for different months', async () => {
    const february = await invokeLeaderboard({
        period: '2026-02',
        fixtures: [{ scholar_id: 'S-1', full_name: 'Scholar One', score: '90' }],
    });
    const march = await invokeLeaderboard({
        period: '2026-03',
        fixtures: [{ scholar_id: 'S-2', full_name: 'Scholar Two', score: '80' }],
    });

    assert.deepEqual(february.body.leaderboards.overall, [{ name: 'Scholar One', rank: 1 }]);
    assert.deepEqual(march.body.leaderboards.overall, [{ name: 'Scholar Two', rank: 1 }]);
    assert.deepEqual(february.queries[1].values, ['2026-02-01', '2026-02-01']);
    assert.deepEqual(march.queries[1].values, ['2026-03-01', '2026-03-01']);
});

test('scholar leaderboards are split by level and contain no other scholars’ scores', async () => {
    const fixtures = [
        { scholar_id: 'S-1', full_name: 'Junior A', year_level: 'Grade 7', score: '100' },
        { scholar_id: 'S-2', full_name: 'Junior B', year_level: 'grade_10', score: '90' },
        { scholar_id: 'S-3', full_name: 'Senior A', year_level: 'Grade 11', score: '80' },
        { scholar_id: 'S-4', full_name: 'Senior B', year_level: 'grade_12', score: '80' },
        { scholar_id: 'S-5', full_name: 'College A', year_level: '1st Year College', score: '70' },
        { scholar_id: 'S-6', full_name: 'College B', year_level: 'college_5', score: '60' },
        { scholar_id: 'S-7', full_name: 'Unspecified', year_level: 'other', score: '50' },
    ];
    const { body } = await invokeLeaderboard({ scholarId: 'S-5', yearLevel: '1st Year College', fixtures });

    assert.equal(body.leaderboards.juniorHigh, undefined);
    assert.equal(body.leaderboards.seniorHigh, undefined);
    assert.deepEqual(body.leaderboards.college.map(row => row.name), ['College A', 'College B']);
    assert.deepEqual(Object.keys(body.leaderboards).sort(), ['college', 'overall']);
    assert.equal(body.leaderboards.overall.length, 7);
    assert.ok(Object.values(body.leaderboards).flat().every(row => !Object.hasOwn(row, 'score')));
    assert.equal(body.personal.rank, 5);
    assert.equal(body.personal.group, 'college');
    assert.equal(body.personal.groupRank, 1);
});

test('admins receive scores and all ranked scholars while scholar lists stay position-limited', async () => {
    const fixtures = Array.from({ length: 25 }, (_, index) => ({
        scholar_id: `S-${index + 1}`,
        full_name: `Scholar ${index + 1}`,
        year_level: 'grade_7',
        score: String(100 - index),
    }));

    const admin = await invokeLeaderboard({ role: 'admin', scholarId: null, fixtures });
    const scholar = await invokeLeaderboard({ fixtures });

    assert.equal(admin.body.canViewScores, true);
    assert.equal(admin.body.leaderboards.overall.length, 25);
    assert.equal(admin.body.leaderboards.juniorHigh.length, 25);
    assert.equal(admin.body.leaderboards.overall[24].score, 76);
    assert.equal(scholar.body.leaderboards.overall.length, 20);
    assert.equal(scholar.body.leaderboards.juniorHigh.length, 10);
    assert.ok(Object.values(scholar.body.leaderboards).flat().every(row => !Object.hasOwn(row, 'score')));
});
