import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSubmissionComplianceTrend,
  getAttendanceRate,
  getAttendanceStatusBucket,
  getPercentagePointChange,
  getPercentageShare,
  getReviewOutcome,
  isPendingLetterReview,
  serializeCsvRows,
} from '../src/utils/adminAnalyticsMetrics.js';

test('attendance maps legacy excused records to absent and keeps unknown statuses separate', () => {
  assert.equal(getAttendanceStatusBucket(' EXCUSED '), 'absent');
  assert.equal(getAttendanceStatusBucket('unverified'), 'other');
  assert.equal(getAttendanceStatusBucket('absent'), 'absent');
});

test('attendance rate includes absences in its denominator', () => {
  assert.equal(getAttendanceRate({ present: 6, late: 2, absent: 2 }), 80);
  assert.equal(getAttendanceRate({ present: 0, late: 0, absent: 0 }), null);
});

test('month-over-month rate changes are reported in percentage points', () => {
  assert.equal(getPercentageShare(4, 5), 80);
  assert.equal(getPercentagePointChange(80, 72), 8);
  assert.equal(getPercentagePointChange(72, 80), -8);
  assert.equal(getPercentagePointChange(null, 80), null);
});

test('only approved and rejected submissions are review outcomes', () => {
  assert.equal(getReviewOutcome('approved'), 'approved');
  assert.equal(getReviewOutcome('rejected'), 'rejected');
  assert.equal(getReviewOutcome('archived'), null);
  assert.equal(getReviewOutcome('under_review'), null);
});

test('submission compliance counts all assigned due requirements regardless of review status', () => {
  const trend = buildSubmissionComplianceTrend({
    now: new Date('2026-12-04T12:00:00'),
    normalizeYearLevel: (value) => String(value || '').trim().toLowerCase(),
    tasks: [
      { id: 1, type: 'Monthly Report', due_date: '2026-11-30', created_at: '2026-11-01T00:00:00Z', target_year_levels: ['Grade 7'], is_active: 1 },
      { id: 2, type: 'Report Card', due_date: '2026-12-01', created_at: '2026-11-01T00:00:00Z', target_year_levels: [], is_active: 1 },
      { id: 3, type: 'COR Upload', due_date: '2026-12-02', created_at: '2026-11-01T00:00:00Z', target_year_levels: ['Grade 7'], is_active: 1 },
      { id: 4, type: 'Other Documents', due_date: '2026-12-03', created_at: '2026-11-01T00:00:00Z', target_year_levels: ['Grade 7'], is_active: 1 },
      { id: 5, type: 'Monthly Report', due_date: '2026-12-15', created_at: '2026-11-01T00:00:00Z', target_year_levels: [], is_active: 1 },
      { id: 6, type: 'Other Documents', due_date: '2026-10-31', created_at: '2026-10-01T00:00:00Z', target_year_levels: ['Grade 7'], is_active: 0 },
    ],
    scholars: [
      { scholar_id: 'S1', role: 'scholar', status: 'active', year_level: 'Grade 7', created_at: '2026-09-01' },
      { scholar_id: 'S2', role: 'scholar', status: 'active', year_level: 'Grade 8', created_at: '2026-09-01' },
      { scholar_id: 'S3', role: 'scholar', status: 'active', year_level: 'Grade 7', created_at: '2026-12-02' },
      { scholar_id: 'S4', role: 'scholar', status: 'archived', year_level: 'Grade 7', created_at: '2026-09-01' },
    ],
    submissions: [
      { scholar_id: 'S1', submission_type: 'letter', status: 'rejected', submitted_at: '2026-11-20T00:00:00Z' },
      { scholar_id: 'S1', submission_type: 'grades', status: 'pending', submitted_at: '2026-12-02T00:00:00Z' },
      { scholar_id: 'S1', submission_type: 'cor', status: 'pending', submitted_at: '2026-12-03T00:00:00Z' },
    ],
  });

  assert.deepEqual(trend.find((item) => item.monthKey === '2026-11'), {
    monthKey: '2026-11', submitted: 1, notSubmitted: 0,
  });
  assert.deepEqual(trend.find((item) => item.monthKey === '2026-12'), {
    monthKey: '2026-12', submitted: 2, notSubmitted: 4,
  });
  assert.deepEqual(trend.find((item) => item.monthKey === '2026-10'), {
    monthKey: '2026-10', submitted: 0, notSubmitted: 1,
  });
});

test('submission compliance can calculate a historical month outside the default rolling window', () => {
  const trend = buildSubmissionComplianceTrend({
    now: new Date('2025-01-01T12:00:00'),
    months: 1,
    month: '2024-12',
    tasks: [
      { id: 1, type: 'Monthly Report', due_date: '2024-12-20', created_at: '2024-12-01T00:00:00Z' },
      { id: 2, type: 'COR Upload', due_date: '2024-12-25', created_at: '2024-12-01T00:00:00Z' },
    ],
    scholars: [
      { scholar_id: 'S1', role: 'scholar', status: 'active', year_level: 'Grade 7', created_at: '2024-01-01' },
    ],
    submissions: [
      { scholar_id: 'S1', submission_type: 'letter', submitted_at: '2024-12-15T00:00:00Z' },
    ],
  });

  assert.deepEqual(trend, [{
    monthKey: '2024-12',
    submitted: 1,
    notSubmitted: 1,
  }]);
});

test('pending letter count includes under-review and excludes archived submissions', () => {
  assert.equal(isPendingLetterReview({ submission_type: 'letter', status: 'under_review' }), true);
  assert.equal(isPendingLetterReview({ submission_type: 'letter', status: 'pending', archived_at: '2026-01-01' }), false);
  assert.equal(isPendingLetterReview({ submission_type: 'grade', status: 'pending' }), false);
  assert.equal(isPendingLetterReview({ submission_type: 'letter' }), false);
});

test('CSV serialization escapes commas, quotes, and line breaks', () => {
  assert.equal(
    serializeCsvRows([['name', 'note'], ['Scholar, A', 'said "yes"\nnext']]),
    'name,note\r\n"Scholar, A","said ""yes""\nnext"',
  );
});
