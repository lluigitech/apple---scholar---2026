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
  const { CHECKLIST, countWords, countParagraphs, classifyQualityScore } = await import(
    pathToFileURL(path.join(__dirname, '..', '..', 'client', 'src', 'utils', 'submissionScoring.js')).href
  );
  assert.ok(CHECKLIST.some(item => item.id === 'paragraphs'), 'paragraph structure checklist item should exist');
  assert.ok(CHECKLIST.some(item => item.id === 'captions'), 'picture caption checklist item should exist');
  assert.strictEqual(countParagraphs('One.\n\nTwo.\n\nThree.'), 3);
  assert.strictEqual(countWords('I completed two assignments.'), 4);
  assert.strictEqual(classifyQualityScore(59.17).riskLabel, 'Needs Improvement');
  console.log('submissionScoringThreeWayRegression test passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
