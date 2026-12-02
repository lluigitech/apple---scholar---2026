import assert from 'node:assert/strict';
import { test } from 'node:test';
import process from 'node:process';
import { formatDateOnly, toDateInputValue } from '../src/utils/dateOnly.js';

test('date-only input remains on the selected calendar day in a positive timezone', () => {
    process.env.TZ = 'Asia/Manila';

    assert.equal(toDateInputValue('2026-12-02'), '2026-12-02');
    assert.equal(formatDateOnly('2026-12-02'), 'December 2, 2026');
});

test('legacy localized date values remain readable without shifting the day', () => {
    process.env.TZ = 'Asia/Manila';

    assert.equal(toDateInputValue('December 2, 2026'), '2026-12-02');
    assert.equal(formatDateOnly('December 2, 2026'), 'December 2, 2026');
});
