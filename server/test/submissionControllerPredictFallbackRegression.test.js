const fs = require('fs');
const path = require('path');
const assert = require('assert');

const controllerContent = fs.readFileSync(
  path.join(__dirname, '..', 'controllers', 'submissionController.js'),
  'utf8'
);

assert.doesNotMatch(controllerContent, /const bodyEvaluation = scoreLetterBody\(rawLetter\);/, 'preview must not use baseline scorer for new submissions');
assert.doesNotMatch(controllerContent, /const bodyEvaluation = scoreLetterBody\(normalizedPayload\.letter_content\);/, 'submission must not use baseline scorer for new submissions');
assert.match(controllerContent, /evaluateWeightedLetter\(structural\.evaluationInput\)/);
assert.match(controllerContent, /evaluateWeightedLetter\(\s*authoritativeStructuralValidation\.evaluationInput\s*\)/);
assert.doesNotMatch(controllerContent, /const v3Evaluation = scoreLetterBodyExperimentalV3\(rawLetter\);/);
assert.match(controllerContent, /ENABLE_DISTILBERT_HYBRID_V1/);
assert.doesNotMatch(
  controllerContent,
  /predictLetterWithMl/,
  'active submission and preview classification must not call XLM-RoBERTa'
);

console.log('submissionController rule-based body scoring regression test passed');
