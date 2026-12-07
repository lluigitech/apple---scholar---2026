const INVALID_LETTER_MESSAGE = 'This looks like instructions or a task prompt, not a Monthly Letter. Please replace it with your monthly update before submitting.';
const UNRELATED_LETTER_MESSAGE = 'This text does not appear to contain a monthly progress update. Please add information about your studies, progress, family situation, or challenges before submitting.';

const SECTION_HEADING = /^\s*(?:#{1,6}\s*)?(?:objective|task|instructions?|strict safety rules|after implementation|output)\s*:?\s*$/imu;
const DIRECTIVE_PATTERN = /\b(?:do not|don't|must not|preserve|remove only|update only|run (?:the )?(?:relevant )?tests|report (?:the exact|any remaining)|after implementation)\b/giu;
const LIST_ITEM_PATTERN = /^\s*(?:[-*]\s+|\d+[.)]\s+)/gm;

function inspectMonthlyLetterSubmission(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) {
        return { blocked: false, reason: null };
    }

    const hasPromptHeading = SECTION_HEADING.test(text);
    SECTION_HEADING.lastIndex = 0;
    const directiveCount = [...text.matchAll(DIRECTIVE_PATTERN)].length;
    DIRECTIVE_PATTERN.lastIndex = 0;
    const listItemCount = [...text.matchAll(LIST_ITEM_PATTERN)].length;
    LIST_ITEM_PATTERN.lastIndex = 0;

    const looksLikeInstructions = (
        hasPromptHeading && (directiveCount >= 2 || listItemCount >= 3)
    ) || (directiveCount >= 4 && listItemCount >= 3);

    if (looksLikeInstructions) {
        return { blocked: true, reason: INVALID_LETTER_MESSAGE };
    }

    const monthlyUpdatePatterns = [
        /\b(?:stud(y|ies|ied|ying)|school|class|course|assignment|exam|grade|learning|progress)\b/i,
        /\b(?:family|mother|father|parent|sibling|brother|sister|home|household)\b/i,
        /\b(?:challenge|difficulty|problem|struggle|hardship|obstacle|improv(e|ed|ement)|practice|goal)\b/i,
    ];
    const updateMatchCount = monthlyUpdatePatterns.filter(pattern => pattern.test(text)).length;
    const reportingPeriodPattern =
        /\b(?:this month|current month|last month|this week|this term|this semester|month of|monthy|monthly|recently|lately|on \d{1,2}[/-]\d{1,2}|in (?:january|february|march|april|may|june|july|august|september|october|november|december))\b/i;
    const hasReportingPeriod = reportingPeriodPattern.test(text);
    const clearlyNonReport = (
        /^(?:hello|hi|test|hi there)[.!]?$/i.test(text)
        || (text.split(/\s+/).length < 3 && !updateMatchCount)
        || (updateMatchCount === 0)
        || (!hasReportingPeriod && updateMatchCount > 0 && !/\b(?:this month|month)\b/i.test(text))
    );

    return {
        blocked: clearlyNonReport,
        reason: clearlyNonReport ? UNRELATED_LETTER_MESSAGE : null,
    };
}

module.exports = {
    INVALID_LETTER_MESSAGE,
    UNRELATED_LETTER_MESSAGE,
    inspectMonthlyLetterSubmission,
};
