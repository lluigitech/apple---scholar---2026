const fs = require('fs');
const path = require('path');
const assert = require('assert');

const submissionUi = fs.readFileSync(
  path.join(__dirname, '..', '..', 'client', 'src', 'pages', 'Scholar', 'Submission.jsx'),
  'utf8'
);
const confirmModal = fs.readFileSync(
  path.join(__dirname, '..', '..', 'client', 'src', 'components', 'Scholar', 'SubmissionPage', 'ConfirmModal.jsx'),
  'utf8'
);

assert.ok(submissionUi.includes('CORRESPONDENCE EVALUATION'), 'Hybrid correspondence evaluation should be displayed');
assert.ok(submissionUi.includes('CONTENT EVALUATION'), 'Content evaluation should be displayed');
assert.ok(submissionUi.includes('STRUCTURAL EVALUATION'), 'Structural evaluation should be displayed');
assert.ok(submissionUi.includes('Academic updates'), 'Academic content category should be displayed');
assert.ok(submissionUi.includes('Difficulties or problems'), 'Difficulty content category should be displayed');
assert.ok(submissionUi.includes('Self-improvement'), 'Self-improvement category should be displayed');
assert.ok(submissionUi.includes('Family updates'), 'Family content category should be displayed');
assert.ok(!submissionUi.includes('Sentiment:'), 'Sentiment should not be shown in the hybrid correspondence preview');

console.log('submissionUiWeightRegression test passed');
