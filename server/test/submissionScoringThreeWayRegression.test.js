const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { pathToFileURL } = require('url');

const scoringSource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'client', 'src', 'utils', 'submissionScoring.js'),
  'utf8'
);

assert.ok(scoringSource.includes('export const LETTER_BODY_MAX = 75'), 'letter-body max should be 75');
assert.ok(scoringSource.includes('export const STRUCTURAL_MAX = 25'), 'structural max should be 25');
assert.ok(scoringSource.includes('export const OVERALL_MAX = 100'), 'overall max should be 100');
assert.ok(!scoringSource.includes('letterBodyRules.json'), 'frontend must not use keyword-body scoring');
assert.ok(!scoringSource.includes('sentiment'), 'frontend must not expose sentiment fallback scoring');

(async () => {
  const { CHECKLIST, countWords, countParagraphs, classifyQualityScore, buildEvaluationSummary } = await import(
    pathToFileURL(path.join(__dirname, '..', '..', 'client', 'src', 'utils', 'submissionScoring.js')).href
  );
  assert.ok(CHECKLIST.some(item => item.id === 'paragraphs'), 'paragraph structure checklist item should exist');
  assert.ok(CHECKLIST.some(item => item.id === 'captions'), 'picture caption checklist item should exist');
  assert.strictEqual(countParagraphs('One.\n\nTwo.\n\nThree.'), 3);
  assert.strictEqual(countWords('I completed two assignments.'), 4);
  assert.strictEqual(classifyQualityScore(59.17).riskLabel, 'Needs Improvement');

  const summary = buildEvaluationSummary({
    overallScore: 0,
    content_breakdown: {
      academic: { score: 0, max_score: 45, present: false },
    },
    paragraph_results: [
      { results: { academic: { probability: 0.28, threshold: 0.30, prediction: 0 } } },
      { results: { academic: { probability: 0.18, threshold: 0.30, prediction: 0 } } },
    ],
    rule_breakdown: {
      paragraph_structure: { score: 0, max_score: 5, paragraph_count: 1, required_count: 3 },
    },
    checklist: [
      { item: { id: 'date', label: 'Report date provided' }, passed: false },
    ],
  });
  assert.ok(summary.scoreReasons.some(reason => reason.includes('Academic updates')
    && reason.includes('28.0%') && reason.includes('30%') && reason.includes('0.00 / 45')));
  assert.ok(summary.scoreReasons.some(reason => reason.includes('1 of 3 required body paragraphs')));
  assert.ok(summary.nextSteps.includes('Add the monthly report date.'));
  assert.ok(summary.nextSteps.includes('Write about your classes, assignments, grades, or academic progress.'));
  assert.strictEqual(summary.hasIssues, true);

  const unavailableSummary = buildEvaluationSummary({
    flagged: true,
    flagReason: 'This does not look like a monthly progress update.',
  });
  assert.strictEqual(unavailableSummary.scoreUnavailable, true);
  assert.ok(unavailableSummary.nextSteps[0].includes('No score was calculated'));

  console.log('submissionScoringThreeWayRegression test passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
