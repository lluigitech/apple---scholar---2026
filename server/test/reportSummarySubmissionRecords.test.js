const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildReportSummaryHTML } = require('../services/reportSummaryTemplate');

test('submission records PDF uses Submitted, Pending, and Not Submitted statuses', () => {
  const html = buildReportSummaryHTML({
    roleLabel: 'Officer',
    reportTitle: 'Submission Records',
    reportType: 'Submission Records',
    periodLabel: 'December 2026',
    certifiedByName: 'Officer',
    rows: [
      { scholarName: 'Submitted Scholar', status: 'Submitted' },
      { scholarName: 'Pending Scholar', status: 'Pending' },
      { scholarName: 'Missing Scholar', status: 'Not Submitted' },
    ],
  });

  assert.match(html, /SUBMITTED<\/span>/);
  assert.match(html, /PENDING<\/span>/);
  assert.match(html, /NOT SUBMITTED<\/span>/);
  assert.match(html, /TOTAL REQUIREMENTS<\/span>/);
  assert.doesNotMatch(html, /ACCEPTED<\/span>|OFFICER REVIEW/);
});
