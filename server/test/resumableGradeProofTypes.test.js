const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createSession, removeSession } = require('../services/resumableUploadService');

test('resumable grade proofs accept PDF and common image types but reject other document formats', async () => {
    const sessions = [];
    try {
        for (const [originalName, mimetype] of [
            ['report.pdf', 'application/pdf'],
            ['report.jpg', 'image/jpeg'],
            ['report.png', 'image/png'],
        ]) {
            const session = await createSession({
                scholarId: 'SCH-1',
                originalName,
                mimetype,
                size: 12,
                fieldname: 'proof',
                totalChunks: 1,
            });
            sessions.push(session.id);
        }

        await assert.rejects(createSession({
            scholarId: 'SCH-1',
            originalName: 'report.docx',
            mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            size: 12,
            fieldname: 'proof',
            totalChunks: 1,
        }), /Unsupported file type/);
    } finally {
        await Promise.all(sessions.map(removeSession));
    }
});
