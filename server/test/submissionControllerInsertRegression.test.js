const fs = require('fs');
const path = require('path');
const assert = require('assert');

const controllerContent = fs.readFileSync(
  path.join(__dirname, '..', 'controllers', 'submissionController.js'),
  'utf8'
);

const match = controllerContent.match(/INSERT INTO submissions \([\s\S]*?\) VALUES \(([^)]*\?[^)]*)\)/m);
assert.ok(match, 'submission insert block should exist in the controller');

const placeholderCount = (match[1].match(/\?/g) || []).length;
assert.strictEqual(placeholderCount, 24, 'submission insert query must provide one placeholder for each insert column');
assert.doesNotMatch(controllerContent, /sentiment_score|sentiment_label|needs_followup/);
assert.doesNotMatch(
  controllerContent,
  /prediction\?\.sentiment === -1/,
  'submission insert must not reference sentiment'
);

console.log('submissionController insert placeholder regression test passed');
