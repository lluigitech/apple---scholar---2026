const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const toDateInputValue = (value) => {
    const text = String(value || '').trim();
    if (!text) return '';

    const match = text.match(DATE_ONLY_PATTERN);
    if (match) {
        const [, year, month, day] = match;
        const check = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
        return check.getUTCFullYear() === Number(year)
            && check.getUTCMonth() === Number(month) - 1
            && check.getUTCDate() === Number(day)
            ? text
            : '';
    }

    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return '';
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
    ].join('-');
};

export const formatDateOnly = (value, locale = 'en-PH') => {
    const inputValue = toDateInputValue(value);
    if (!inputValue) return String(value || '');

    const [year, month, day] = inputValue.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString(locale, {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
    });
};
