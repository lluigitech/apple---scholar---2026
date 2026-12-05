export const PENDING_REVIEW_STATUSES = new Set(['pending', 'under_review']);

export const getAttendanceStatusBucket = (status) => {
  const normalized = String(status || '').trim().toLowerCase();
  if (normalized === 'excused') return 'absent';
  if (['present', 'late', 'absent'].includes(normalized)) return normalized;
  return 'other';
};

export const getReviewOutcome = (status) => {
  const normalized = String(status || '').trim().toLowerCase();
  if (normalized === 'approved' || normalized === 'rejected') return normalized;
  return null;
};

export const buildSubmissionComplianceTrend = ({
  tasks = [],
  scholars = [],
  submissions = [],
  selectedYearLevel = 'all',
  now = new Date(),
  months = 6,
  month = null,
  normalizeYearLevel = (value) => String(value || '').trim().toLowerCase().replace(/[_-]+/g, ' '),
}) => {
  const taskSubmissionTypes = {
    'monthly report': ['letter'],
    'report card': ['report_card', 'grades'],
    'cor upload': ['cor'],
    'other documents': ['other'],
  };
  const toDateOnly = (value) => {
    if (!value) return '';
    if (value instanceof Date) {
      return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    }
    const date = String(value).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  };
  const toTimestamp = (value) => {
    if (!value) return null;
    const timestamp = new Date(value).getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
  };
  const monthCount = Number.isInteger(months) && months > 0 ? months : 6;
  const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  const [anchorYear, anchorMonth] = /^\d{4}-\d{2}$/.test(month || '')
    ? month.split('-').map(Number)
    : [now.getFullYear(), now.getMonth() + 1];
  const anchorDate = new Date(anchorYear, anchorMonth - 1, 1);
  const firstMonth = monthKey(new Date(anchorDate.getFullYear(), anchorDate.getMonth() - monthCount + 1, 1));
  const today = toDateOnly(now);
  const activeScholars = scholars.filter((scholar) => (
    scholar.role === 'scholar'
    && String(scholar.status || '').toLowerCase() === 'active'
    && (selectedYearLevel === 'all' || normalizeYearLevel(scholar.year_level) === selectedYearLevel)
    && scholar.scholar_id
  ));
  const scholarById = new Map(activeScholars.map((scholar) => [scholar.scholar_id, scholar]));
  const supportedTasks = tasks
    .map((task) => {
      const taskType = String(task.type || '').trim().toLowerCase();
      const targetLevels = Array.isArray(task.target_year_levels)
        ? task.target_year_levels
        : (() => {
          try {
            const parsed = JSON.parse(task.target_year_levels || '[]');
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })();
      return {
        ...task,
        submissionTypes: taskSubmissionTypes[taskType] || [],
        dueDate: toDateOnly(task.due_date),
        createdAt: toTimestamp(task.created_at),
        targetLevels: targetLevels.map(normalizeYearLevel),
      };
    })
    .filter((task) => task.submissionTypes.length);
  const candidatesBySubmissionType = new Map();
  supportedTasks.forEach((task) => {
    task.submissionTypes.forEach((submissionType) => {
      const candidates = candidatesBySubmissionType.get(submissionType) || [];
      candidates.push(task);
      candidatesBySubmissionType.set(submissionType, candidates);
    });
  });
  candidatesBySubmissionType.forEach((candidates) => candidates.sort((a, b) => (
    (b.createdAt ?? Number.NEGATIVE_INFINITY) - (a.createdAt ?? Number.NEGATIVE_INFINITY)
    || Number(b.id) - Number(a.id)
  )));

  const obligationsByTask = new Map();
  const assignedRequirements = new Map();
  const dueMonthByTask = new Map();
  supportedTasks.forEach((task) => {
    if (!task.dueDate || task.dueDate >= today || task.dueDate.slice(0, 7) < firstMonth) return;
    const eligibleScholars = activeScholars.filter((scholar) => {
      const accountCreatedDate = toDateOnly(scholar.created_at);
      return (!accountCreatedDate || task.dueDate >= accountCreatedDate)
        && (!task.targetLevels.length || task.targetLevels.includes(normalizeYearLevel(scholar.year_level)));
    });
    obligationsByTask.set(task.id, eligibleScholars);
    dueMonthByTask.set(task.id, task.dueDate.slice(0, 7));
    eligibleScholars.forEach((scholar) => assignedRequirements.set(`${task.id}:${scholar.scholar_id}`, task.dueDate.slice(0, 7)));
  });

  const submittedRequirements = new Set();
  submissions.forEach((submission) => {
    const scholar = scholarById.get(submission.scholar_id);
    const submittedAt = toTimestamp(submission.submitted_at);
    const submittedDate = toDateOnly(submission.submitted_at);
    if (!scholar || submittedAt === null || !submittedDate) return;
    const candidates = candidatesBySubmissionType.get(String(submission.submission_type || '').trim().toLowerCase()) || [];
    const eligibleCandidates = candidates.filter((task) => (
      (task.createdAt === null || submittedAt >= task.createdAt)
      && (!task.targetLevels.length || task.targetLevels.includes(normalizeYearLevel(scholar.year_level)))
    ));
    const assignedTask = eligibleCandidates
      .filter((task) => task.dueDate && task.dueDate >= submittedDate)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
      || eligibleCandidates
        .filter((task) => task.dueDate && task.dueDate < submittedDate)
        .sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
    if (assignedTask && assignedRequirements.has(`${assignedTask.id}:${scholar.scholar_id}`)) {
      submittedRequirements.add(`${assignedTask.id}:${scholar.scholar_id}`);
    }
  });

  const totalsByMonth = new Map();
  obligationsByTask.forEach((eligibleScholars, taskId) => {
    const dueMonth = dueMonthByTask.get(taskId);
    if (!dueMonth) return;
    const totals = totalsByMonth.get(dueMonth) || { submitted: 0, notSubmitted: 0 };
    eligibleScholars.forEach((scholar) => {
      if (submittedRequirements.has(`${taskId}:${scholar.scholar_id}`)) totals.submitted += 1;
      else totals.notSubmitted += 1;
    });
    totalsByMonth.set(dueMonth, totals);
  });

  return Array.from({ length: monthCount }, (_, index) => {
    const date = new Date(anchorDate.getFullYear(), anchorDate.getMonth() - (monthCount - 1 - index), 1);
    const key = monthKey(date);
    const totals = totalsByMonth.get(key) || { submitted: 0, notSubmitted: 0 };
    return { monthKey: key, submitted: totals.submitted, notSubmitted: totals.notSubmitted };
  });
};

export const isPendingLetterReview = (submission) => (
  String(submission?.submission_type || '').trim().toLowerCase() === 'letter'
  && !submission.archived_at
  && !submission.archive_at
  && PENDING_REVIEW_STATUSES.has(String(submission.status || '').trim().toLowerCase())
);

export const getAttendanceRate = ({ present = 0, late = 0, absent = 0 }) => {
  const eligibleRecords = present + late + absent;
  return eligibleRecords
    ? Math.round(((present + late) / eligibleRecords) * 100)
    : null;
};

export const getPercentageShare = (value, total) => (
  total ? Number(((value / total) * 100).toFixed(1)) : null
);

export const getPercentagePointChange = (current, previous) => (
  Number.isFinite(current) && Number.isFinite(previous)
    ? Number((current - previous).toFixed(1))
    : null
);

export const serializeCsvRows = (rows) => rows
  .map((row) => row.map((value) => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(','))
  .join('\r\n');
