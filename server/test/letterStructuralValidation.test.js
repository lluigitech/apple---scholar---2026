const test = require('node:test');
const assert = require('node:assert/strict');
const {
    StructuralValidationError,
    validateScholarInformation,
    validateBodyParagraphs,
    validateFinalMedia,
    validatePreviewMedia,
    toWeightedLetterInput,
    validateLetterStructure,
} = require('../services/letterStructuralValidation');

const completeSeniorHighInfo = {
    name: 'Jordan Scholar',
    age: '18',
    year: 'Grade 11',
    track_strand: 'STEM',
    school: 'North High School',
    date: '2024-02-29',
};

const jpegFile = (name, bytes, extra = {}) => ({
    fieldname: 'media',
    originalname: name,
    mimetype: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, ...bytes]),
    ...extra,
});

const finalMedia = (files, captions, extra = {}) => validateFinalMedia({
    files,
    captions,
    securityValidationPassed: true,
    ...extra,
});

test('complete scholar information counts only applicable fields and records sources', () => {
    const result = validateScholarInformation({
        reportInfo: completeSeniorHighInfo,
    });

    assert.equal(result.completedInfoFields, 6);
    assert.equal(result.totalInfoFields, 6);
    assert.deepEqual(result.missingFields, []);
    assert.deepEqual(result.invalidFields, []);
    assert.equal(result.fields.track_strand.status, 'completed');
    assert.equal(result.fields.track_strand.source, 'report_information');
    assert.equal(result.fields.course.status, 'not_applicable');
});

test('trusted profile fields take precedence while report date remains report-specific', () => {
    const result = validateScholarInformation({
        trustedProfile: {
            full_name: 'Trusted Scholar',
            age: 21,
            year_level: 'Grade 9',
            school: 'Trusted School',
        },
        reportInfo: {
            name: 'Edited Name',
            age: '1',
            year: 'Grade 11',
            school: 'Edited School',
            course: 'Not applicable',
            date: '2026-12-07',
        },
    });

    assert.equal(result.completedInfoFields, 5);
    assert.equal(result.totalInfoFields, 5);
    assert.equal(result.fields.full_name.source, 'trusted_profile');
    assert.equal(result.fields.age.source, 'trusted_profile');
    assert.equal(result.fields.year_level.educationLevel, 'junior_high');
    assert.equal(result.fields.course.status, 'not_applicable');
    assert.equal(result.fields.track_strand.status, 'not_applicable');
    assert.equal(result.fields.date.source, 'report_information');
});

test('missing required information is reported without requiring a program for an unknown level', () => {
    const result = validateScholarInformation({
        reportInfo: { year: '' },
    });

    assert.equal(result.completedInfoFields, 0);
    assert.equal(result.totalInfoFields, 5);
    assert.deepEqual(
        result.missingFields.map(field => field.field),
        ['full_name', 'age', 'year_level', 'school', 'date']
    );
    assert.equal(result.fields.course.status, 'not_applicable');
    assert.equal(result.fields.track_strand.status, 'not_applicable');
});

test('course and track requirements follow applicable education stages', () => {
    const juniorHigh = validateScholarInformation({
        reportInfo: { ...completeSeniorHighInfo, year: 'Grade 9', course: '' },
    });
    const seniorHigh = validateScholarInformation({
        reportInfo: { ...completeSeniorHighInfo, track_strand: '' },
    });
    const gradeSix = validateScholarInformation({
        reportInfo: { ...completeSeniorHighInfo, year: 'Grade 6', course: 'Elementary' },
    });
    const college = validateScholarInformation({
        reportInfo: {
            ...completeSeniorHighInfo,
            year: '2nd Year',
            course: 'Computer Science',
        },
    });

    assert.equal(juniorHigh.totalInfoFields, 5);
    assert.equal(juniorHigh.fields.course.status, 'not_applicable');
    assert.equal(seniorHigh.totalInfoFields, 6);
    assert.equal(seniorHigh.fields.track_strand.status, 'missing');
    assert.equal(seniorHigh.fields.course.status, 'not_applicable');
    assert.equal(gradeSix.educationLevel, 'other');
    assert.equal(gradeSix.fields.course.status, 'completed');
    assert.equal(college.educationLevel, 'college');
    assert.equal(college.fields.course.status, 'completed');
    assert.equal(college.fields.track_strand.status, 'not_applicable');
});

test('age must be a positive integer and date must be a valid calendar date', () => {
    const result = validateScholarInformation({
        reportInfo: {
            ...completeSeniorHighInfo,
            age: '18.5',
            date: '2026-02-29',
        },
    });

    assert.deepEqual(
        result.invalidFields.map(field => field.field),
        ['age', 'date']
    );

    const ageOne = validateScholarInformation({
        reportInfo: { ...completeSeniorHighInfo, age: '1' },
    });
    assert.equal(ageOne.fields.age.status, 'completed');
});

test('empty bodies are reported and short body paragraphs have no word-count penalty', () => {
    const empty = validateBodyParagraphs(' \r\n\t\r\n ');
    const short = validateBodyParagraphs('A short line.\n\nAnother short line.');

    assert.equal(empty.paragraphCount, 0);
    assert.equal(empty.findings[0].code, 'BODY_EMPTY');
    assert.equal(short.paragraphCount, 2);
    assert.deepEqual(short.findings, []);
});

test('paragraph counting normalizes CRLF and counts only blank-line-separated nonempty body text', () => {
    const result = validateBodyParagraphs('First.\r\n\r\nSecond.\r\n \r\nThird.');

    assert.equal(result.paragraphCount, 3);
    assert.deepEqual(result.paragraphs, ['First.', 'Second.', 'Third.']);
    assert.equal(result.scope, 'letter_body_only');
});

test('structural input counts only body text, not separate scholar information or captions', () => {
    const result = validateLetterStructure({
        mode: 'final',
        body: 'Body paragraph one.\n\nBody paragraph two.',
        reportInfo: completeSeniorHighInfo,
        files: [],
        captions: [],
        securityValidationPassed: true,
        headings: ['Dear Kalinga', 'Your scholar'],
    });

    assert.equal(result.bodyValidation.paragraphCount, 2);
    assert.equal(result.evaluationInput.body, 'Body paragraph one.\n\nBody paragraph two.');
    assert.equal(result.evaluationInput.pictureCount, 0);
});

test('valid image files are counted from server-side content after upload security checks', () => {
    const result = finalMedia(
        [jpegFile('activity.jpg', [0x01, 0x02])],
        ['Visited the community center']
    );

    assert.equal(result.authority, 'authoritative');
    assert.equal(result.pictureCount, 1);
    assert.equal(result.captionedPictureCount, 1);
    assert.equal(result.fileFindings[0].status, 'counted');
    assert.match(result.uniquePictures[0].sha256, /^[a-f0-9]{64}$/);
});

test('non-image attachments and image files outside the media field do not count as pictures', () => {
    const result = finalMedia(
        [
            {
                fieldname: 'media',
                originalname: 'report.pdf',
                mimetype: 'application/pdf',
                buffer: Buffer.from('%PDF-1.7'),
            },
            jpegFile('report-card.jpg', [0x03], { fieldname: 'report_card' }),
        ],
        ['PDF caption']
    );

    assert.equal(result.pictureCount, 0);
    assert.equal(result.captionedPictureCount, 0);
    assert.equal(result.fileFindings[0].reason, 'not_a_supported_image_attachment');
});

test('exact duplicate image bytes count once and duplicate captions cannot add points', () => {
    const result = finalMedia(
        [
            jpegFile('first.jpg', [0x01, 0x02], { resumableId: 'upload-1' }),
            jpegFile('copy.jpg', [0x01, 0x02], { resumableId: 'upload-2' }),
        ],
        ['', 'Caption on duplicate']
    );

    assert.equal(result.pictureCount, 1);
    assert.equal(result.captionedPictureCount, 1);
    assert.equal(result.fileFindings.filter(item => item.status === 'duplicate').length, 1);
    assert.equal(result.uniquePictures[0].duplicate, true);
});

test('missing, short, valid, and overlength captions are distinguished', () => {
    const files = [
        jpegFile('one.jpg', [0x01]),
        jpegFile('two.jpg', [0x02]),
        jpegFile('three.jpg', [0x03]),
        jpegFile('four.jpg', [0x04]),
        jpegFile('five.jpg', [0x05]),
        jpegFile('six.jpg', [0x06]),
    ];
    const result = finalMedia(files, [
        '',
        '  abc  ',
        'valid caption',
        'x'.repeat(301),
        'x'.repeat(300),
        `  ${'x'.repeat(299)}`,
    ]);
    const statuses = result.captionFindings.map(item => item.status);

    assert.equal(result.pictureCount, 6);
    assert.equal(result.captionedPictureCount, 2);
    assert.deepEqual(statuses, ['missing', 'invalid', 'valid', 'invalid', 'valid', 'invalid']);
    assert.match(result.captionFindings[1].reason, /more than three characters/);
    assert.match(result.captionFindings[3].reason, /300 characters/);
    assert.match(result.captionFindings[5].reason, /300 characters/);
});

test('captions may use file identifiers, and malformed ordered associations are rejected', () => {
    const files = [
        jpegFile('one.jpg', [0x01], { resumableId: 'upload-1' }),
        jpegFile('two.jpg', [0x02], { resumableId: 'upload-2' }),
    ];
    const identified = finalMedia(files, [
        { fileId: 'upload-2', description: 'Caption for second image' },
        { fileId: 'upload-1', description: 'Caption for first image' },
    ]);

    assert.equal(identified.associationMethod, 'file_identifier');
    assert.equal(identified.captionedPictureCount, 2);
    assert.equal(
        identified.uniquePictures[0].captionFindings[0].normalizedCaption,
        'Caption for first image'
    );

    assert.throws(
        () => finalMedia(files, ['Only one caption']),
        error => error instanceof StructuralValidationError
            && error.code === 'CAPTION_ASSOCIATION_MISMATCH'
    );
    assert.throws(
        () => finalMedia(files, [{ fileId: 'unknown-upload', description: 'Unknown image' }]),
        error => error instanceof StructuralValidationError
            && error.code === 'CAPTION_FILE_NOT_FOUND'
    );
});

test('preview media is explicitly provisional and ignores fabricated counts, MIME types, and hashes', () => {
    const result = validatePreviewMedia({
        descriptors: [
            { id: 'browser-id', description: 'A provisional caption', mimetype: 'image/png', sha256: 'fake' },
            { id: 'another-id', description: '' , mimetype: 'application/pdf', sha256: 'also-fake' },
        ],
        pictureCount: 900,
        captionedPictureCount: 700,
    });

    assert.equal(result.authority, 'provisional');
    assert.equal(result.isAuthoritative, false);
    assert.equal(result.pictureCount, 2);
    assert.equal(result.captionedPictureCount, 1);
    assert.equal(result.duplicateDetection, 'unavailable_without_validated_file_contents');
    assert.deepEqual(
        result.ignoredClientMetadata,
        ['mimeType', 'mimetype', 'hash', 'sha256', 'pictureCount', 'captionedPictureCount']
    );
    assert.ok(result.findings.some(item => item.code === 'CLIENT_COUNTS_IGNORED'));
});

test('provisional inputs require an explicit adapter opt-in and remain marked provisional', () => {
    const information = validateScholarInformation({ reportInfo: completeSeniorHighInfo });
    const media = validatePreviewMedia({ descriptors: [{ description: 'A caption' }] });
    const structural = { body: 'Body.', scholarInformation: information, mediaValidation: media };

    assert.throws(
        () => toWeightedLetterInput(structural),
        error => error.code === 'PROVISIONAL_MEDIA_NOT_ALLOWED'
    );
    const adapted = toWeightedLetterInput(structural, { allowProvisional: true });
    assert.equal(adapted.isProvisional, true);
    assert.equal(adapted.authority, 'provisional');
    assert.equal(adapted.input.pictureCount, 1);
});

test('authoritative counts ignore fabricated client counts and require validated file buffers', () => {
    const result = validateLetterStructure({
        mode: 'final',
        body: 'Body text.',
        reportInfo: completeSeniorHighInfo,
        files: [jpegFile('actual.jpg', [0x01])],
        captions: ['A real caption'],
        securityValidationPassed: true,
        pictureCount: 999,
        captionedPictureCount: 999,
    });

    assert.equal(result.evaluationInput.pictureCount, 1);
    assert.equal(result.evaluationInput.captionedPictureCount, 1);
    assert.ok(result.mediaValidation.findings.some(item => item.code === 'CLIENT_COUNTS_IGNORED'));

    assert.throws(
        () => validateFinalMedia({
            files: [jpegFile('missing-buffer.jpg', [0x01], { buffer: undefined })],
            securityValidationPassed: true,
        }),
        error => error.code === 'MEDIA_CONTENT_UNAVAILABLE'
    );
    assert.throws(
        () => validateFinalMedia({ files: [jpegFile('unchecked.jpg', [0x01])] }),
        error => error.code === 'UPLOAD_SECURITY_VALIDATION_REQUIRED'
    );
});
