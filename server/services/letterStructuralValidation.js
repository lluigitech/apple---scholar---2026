const crypto = require('crypto');
const path = require('path');
const { resolveEducationLevel } = require('../utils/academicGrading');
const { hasValidFileSignature } = require('../middleware/fileUploadSecurity');
const { splitBodyParagraphs } = require('./distilBertService');

const IMAGE_MIME_TYPES = Object.freeze({
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
});

const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

class StructuralValidationError extends Error {
    constructor(code, message, details = {}) {
        super(message);
        this.name = 'StructuralValidationError';
        this.code = code;
        this.details = details;
    }
}

const isProvided = (value) => (
    value !== undefined
    && value !== null
    && !(typeof value === 'string' && value.trim() === '')
);

const firstProvided = (record, keys) => {
    if (!record || typeof record !== 'object') {
        return { provided: false, value: undefined };
    }

    for (const key of keys) {
        if (hasOwn(record, key) && isProvided(record[key])) {
            return { provided: true, value: record[key] };
        }
    }

    return { provided: false, value: undefined };
};

const selectFieldValue = (trustedProfile, reportInfo, profileKeys, reportKeys = profileKeys) => {
    const profileValue = firstProvided(trustedProfile, profileKeys);
    if (profileValue.provided) {
        return { ...profileValue, source: 'trusted_profile' };
    }

    const reportValue = firstProvided(reportInfo, reportKeys);
    if (reportValue.provided) {
        return { ...reportValue, source: 'report_information' };
    }

    return { provided: false, value: undefined, source: 'missing' };
};

const validateTextField = (field, label, selected) => {
    if (!selected.provided) {
        return {
            field,
            label,
            status: 'missing',
            source: selected.source,
            reason: 'A nonempty value is required.',
        };
    }

    if (typeof selected.value !== 'string' || selected.value.trim() === '') {
        return {
            field,
            label,
            status: 'invalid',
            source: selected.source,
            reason: 'A meaningful text value is required.',
        };
    }

    return {
        field,
        label,
        status: 'completed',
        source: selected.source,
    };
};

const validateAgeField = (selected) => {
    if (!selected.provided) {
        return {
            field: 'age',
            label: 'Age',
            status: 'missing',
            source: selected.source,
            reason: 'A positive integer is required.',
        };
    }

    const age = typeof selected.value === 'number'
        ? selected.value
        : typeof selected.value === 'string' && selected.value.trim()
            ? Number(selected.value.trim())
            : NaN;

    if (!Number.isInteger(age) || age <= 0) {
        return {
            field: 'age',
            label: 'Age',
            status: 'invalid',
            source: selected.source,
            reason: 'Age must be a positive integer.',
        };
    }

    return {
        field: 'age',
        label: 'Age',
        status: 'completed',
        source: selected.source,
    };
};

const isValidCalendarDate = (value) => {
    if (typeof value !== 'string') return false;

    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!match) return false;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1 || month < 1 || month > 12 || day < 1) return false;

    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysInMonth = [
        31,
        leapYear ? 29 : 28,
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];

    return day <= daysInMonth[month - 1];
};

const validateDateField = (selected) => {
    if (!selected.provided) {
        return {
            field: 'date',
            label: 'Date',
            status: 'missing',
            source: selected.source,
            reason: 'A valid calendar date in YYYY-MM-DD format is required.',
        };
    }

    if (!isValidCalendarDate(selected.value)) {
        return {
            field: 'date',
            label: 'Date',
            status: 'invalid',
            source: selected.source,
            reason: 'Date must be a valid calendar date in YYYY-MM-DD format.',
        };
    }

    return {
        field: 'date',
        label: 'Date',
        status: 'completed',
        source: selected.source,
    };
};

const summarizeInformationFields = (fields, warnings = []) => {
    const allFields = Object.values(fields);
    const requiredFields = allFields.filter(field => field.required);
    const completedFields = requiredFields
        .filter(field => field.status === 'completed')
        .map(({ field, label, source }) => ({ field, label, source }));
    const missingFields = requiredFields
        .filter(field => field.status === 'missing')
        .map(({ field, label, source, reason }) => ({ field, label, source, reason }));
    const invalidFields = requiredFields
        .filter(field => field.status === 'invalid')
        .map(({ field, label, source, reason }) => ({ field, label, source, reason }));

    return {
        educationLevel: fields.year_level.educationLevel || null,
        completedInfoFields: completedFields.length,
        totalInfoFields: requiredFields.length,
        completedFields,
        missingFields,
        invalidFields,
        notApplicableFields: allFields
            .filter(field => field.status === 'not_applicable')
            .map(({ field, label, reason }) => ({ field, label, reason })),
        fields,
        warnings,
    };
};

const resolveLetterEducationLevel = (yearLevel) => {
    const normalized = String(yearLevel || '')
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
    if (!normalized) return null;

    const gradeMatch = /^grade_(\d+)$/.exec(normalized);
    if (gradeMatch) {
        const grade = Number(gradeMatch[1]);
        if (grade >= 7 && grade <= 10) return 'junior_high';
        if (grade === 11 || grade === 12) return 'senior_high';
        return 'other';
    }

    return resolveEducationLevel(yearLevel) || 'other';
};

const validateScholarInformation = ({
    reportInfo = {},
    trustedProfile = {},
} = {}) => {
    const selected = {
        full_name: selectFieldValue(
            trustedProfile,
            reportInfo,
            ['full_name', 'name'],
            ['full_name', 'name']
        ),
        age: selectFieldValue(trustedProfile, reportInfo, ['age']),
        year_level: selectFieldValue(
            trustedProfile,
            reportInfo,
            ['year_level', 'year'],
            ['year_level', 'year']
        ),
        school: selectFieldValue(trustedProfile, reportInfo, ['school']),
        date: selectFieldValue({}, reportInfo, ['date']),
        course: selectFieldValue(trustedProfile, reportInfo, ['course']),
        track_strand: selectFieldValue(
            trustedProfile,
            reportInfo,
            ['track_strand', 'trackStrand'],
            ['track_strand', 'trackStrand']
        ),
    };

    const fields = {
        full_name: { ...validateTextField('full_name', 'Full name', selected.full_name), required: true },
        age: { ...validateAgeField(selected.age), required: true },
        year_level: { ...validateTextField('year_level', 'Year level', selected.year_level), required: true },
        school: { ...validateTextField('school', 'School', selected.school), required: true },
        date: { ...validateDateField(selected.date), required: true },
    };

    const warnings = [];
    const yearLevel = fields.year_level.status === 'completed'
        ? selected.year_level.value.trim()
        : '';
    const educationLevel = resolveLetterEducationLevel(yearLevel);
    fields.year_level.educationLevel = educationLevel;

    let applicableProgramField = null;
    if (educationLevel === 'junior_high') {
        applicableProgramField = null;
        fields.course = {
            field: 'course',
            label: 'Course',
            status: 'not_applicable',
            source: 'not_applicable',
            required: false,
            reason: 'Course is not applicable to junior high school.',
        };
        fields.track_strand = {
            field: 'track_strand',
            label: 'Track / strand',
            status: 'not_applicable',
            source: 'not_applicable',
            required: false,
            reason: 'Track / strand is not applicable to junior high school.',
        };
    } else if (educationLevel === 'senior_high') {
        applicableProgramField = 'track_strand';
        fields.track_strand = {
            ...validateTextField('track_strand', 'Track / strand', selected.track_strand),
            required: true,
        };
        fields.course = {
            field: 'course',
            label: 'Course',
            status: 'not_applicable',
            source: 'not_applicable',
            required: false,
            reason: 'Course is not applicable to senior high school.',
        };
    } else if (educationLevel) {
        applicableProgramField = 'course';
        fields.course = {
            ...validateTextField('course', 'Course', selected.course),
            required: true,
        };
        fields.track_strand = {
            field: 'track_strand',
            label: 'Track / strand',
            status: 'not_applicable',
            source: 'not_applicable',
            required: false,
            reason: 'Track / strand is not applicable to this education level.',
        };
        if (educationLevel === 'other') {
            warnings.push({
                code: 'EDUCATION_LEVEL_UNRECOGNIZED',
                message: 'A course is required for an unrecognized but nonempty year level, matching the existing form behavior.',
            });
        }
    } else {
        fields.course = {
            field: 'course',
            label: 'Course',
            status: 'not_applicable',
            source: 'not_applicable',
            required: false,
            reason: 'Course applicability cannot be determined without a year level.',
        };
        fields.track_strand = {
            field: 'track_strand',
            label: 'Track / strand',
            status: 'not_applicable',
            source: 'not_applicable',
            required: false,
            reason: 'Track / strand applicability cannot be determined without a year level.',
        };
        warnings.push({
            code: 'EDUCATION_LEVEL_UNAVAILABLE',
            message: 'Course or track / strand applicability is unknown until a year level is provided.',
        });
    }

    const result = summarizeInformationFields(fields, warnings);
    result.applicableProgramField = applicableProgramField;
    return result;
};

const validateBodyParagraphs = (body) => {
    const paragraphs = splitBodyParagraphs(typeof body === 'string' ? body : '');
    const findings = [];

    if (typeof body !== 'string') {
        findings.push({
            code: 'BODY_NOT_STRING',
            severity: 'error',
            message: 'Letter body must be provided as text.',
        });
    } else if (paragraphs.length === 0) {
        findings.push({
            code: 'BODY_EMPTY',
            severity: 'error',
            message: 'No nonempty body paragraphs were found.',
        });
    }

    return {
        scope: 'letter_body_only',
        paragraphCount: paragraphs.length,
        paragraphs,
        findings,
    };
};

const validateCaption = (value) => {
    if (value === undefined || value === null || value === '') {
        return { status: 'missing', reason: 'No caption was provided.' };
    }
    if (typeof value !== 'string') {
        return { status: 'invalid', reason: 'Caption must be text.' };
    }
    if (value.length > 300) {
        return { status: 'invalid', reason: 'Caption must not exceed 300 characters.' };
    }

    const caption = value.trim();
    if (!caption) {
        return { status: 'missing', reason: 'No caption was provided.' };
    }
    if (caption.length <= 3) {
        return { status: 'invalid', reason: 'Caption must contain more than three characters after trimming.' };
    }
    return { status: 'valid', normalizedCaption: caption };
};

const resolveCaptionAssignments = (captions, mediaEntries) => {
    const emptyAssignments = new Map(
        mediaEntries.map(entry => [entry.fileId, undefined])
    );

    if (captions === undefined || captions === null || (Array.isArray(captions) && captions.length === 0)) {
        return { assignments: emptyAssignments, associationMethod: 'none' };
    }
    if (!Array.isArray(captions)) {
        throw new StructuralValidationError(
            'INVALID_CAPTION_ASSOCIATION',
            'Captions must be an array associated with media files.'
        );
    }

    if (captions.every(caption => typeof caption === 'string')) {
        if (captions.length !== mediaEntries.length) {
            throw new StructuralValidationError(
                'CAPTION_ASSOCIATION_MISMATCH',
                'Ordered captions must have exactly one entry per media file.',
                { captionCount: captions.length, mediaFileCount: mediaEntries.length }
            );
        }
        mediaEntries.forEach((entry, index) => {
            emptyAssignments.set(entry.fileId, captions[index]);
        });
        return { assignments: emptyAssignments, associationMethod: 'validated_order' };
    }

    if (!captions.every(caption => caption && typeof caption === 'object' && !Array.isArray(caption))) {
        throw new StructuralValidationError(
            'INVALID_CAPTION_ASSOCIATION',
            'Captions must be all strings in validated order or all objects with a media file identifier.'
        );
    }

    const knownFileIds = new Set(mediaEntries.map(entry => entry.fileId));
    const seenFileIds = new Set();
    for (const caption of captions) {
        const fileId = caption.fileId || caption.mediaId;
        if (typeof fileId !== 'string' || !knownFileIds.has(fileId)) {
            throw new StructuralValidationError(
                'CAPTION_FILE_NOT_FOUND',
                'Caption refers to a media file identifier that was not received.'
            );
        }
        if (seenFileIds.has(fileId)) {
            throw new StructuralValidationError(
                'DUPLICATE_CAPTION_FILE_ID',
                'A media file may have only one caption assignment.'
            );
        }
        seenFileIds.add(fileId);
        emptyAssignments.set(fileId, caption.description ?? caption.caption);
    }

    return { assignments: emptyAssignments, associationMethod: 'file_identifier' };
};

const ignoredClientCountFinding = (input) => {
    const suppliedFields = ['pictureCount', 'captionedPictureCount']
        .filter(field => hasOwn(input, field) && input[field] !== undefined);
    return suppliedFields.length
        ? [{
            code: 'CLIENT_COUNTS_IGNORED',
            severity: 'info',
            fields: suppliedFields,
            message: 'Client-provided picture counts are ignored; counts are derived from validated files.',
        }]
        : [];
};

const validateFinalMedia = ({
    files = [],
    captions,
    securityValidationPassed = false,
    pictureCount,
    captionedPictureCount,
} = {}) => {
    if (!securityValidationPassed) {
        throw new StructuralValidationError(
            'UPLOAD_SECURITY_VALIDATION_REQUIRED',
            'Final media must be supplied only after existing signature validation and malware scanning have passed.'
        );
    }
    if (!Array.isArray(files)) {
        throw new StructuralValidationError(
            'INVALID_FINAL_FILES',
            'Final files must be an array of uploaded file objects.'
        );
    }

    const mediaEntries = files
        .map((file, index) => ({ file, index }))
        .filter(({ file }) => file?.fieldname === 'media')
        .map(({ file, index }, mediaIndex) => ({
            file,
            fileId: typeof file.resumableId === 'string' && file.resumableId
                ? file.resumableId
                : `multipart-media-${mediaIndex + 1}`,
            fileIndex: index,
            mediaIndex,
        }));

    const { assignments, associationMethod } = resolveCaptionAssignments(captions, mediaEntries);
    const findings = ignoredClientCountFinding({ pictureCount, captionedPictureCount });
    const fileFindings = [];
    const imageRecords = [];

    for (const entry of mediaEntries) {
        const extension = path.extname(entry.file.originalname || '').toLowerCase();
        const expectedMimeType = IMAGE_MIME_TYPES[extension];
        if (!expectedMimeType) {
            if (typeof entry.file.mimetype === 'string' && entry.file.mimetype.startsWith('image/')) {
                throw new StructuralValidationError(
                    'IMAGE_SIGNATURE_UNSUPPORTED',
                    'This image format cannot be verified by the existing upload signature validator.',
                    { fileId: entry.fileId, fileIndex: entry.fileIndex, extension }
                );
            }
            fileFindings.push({
                fileId: entry.fileId,
                fileIndex: entry.fileIndex,
                status: 'ignored',
                reason: 'not_a_supported_image_attachment',
            });
            continue;
        }

        if (!Buffer.isBuffer(entry.file.buffer)) {
            throw new StructuralValidationError(
                'MEDIA_CONTENT_UNAVAILABLE',
                'Validated image content is unavailable; an authoritative picture count cannot be produced.',
                { fileId: entry.fileId, fileIndex: entry.fileIndex }
            );
        }
        if (entry.file.mimetype !== expectedMimeType || !hasValidFileSignature(entry.file)) {
            throw new StructuralValidationError(
                'INVALID_IMAGE_SIGNATURE',
                'An image attachment failed the existing file type or signature validation.',
                { fileId: entry.fileId, fileIndex: entry.fileIndex }
            );
        }

        let sha256;
        try {
            sha256 = crypto.createHash('sha256').update(entry.file.buffer).digest('hex');
        } catch (error) {
            throw new StructuralValidationError(
                'MEDIA_HASH_UNAVAILABLE',
                'Could not hash validated image contents; an authoritative picture count cannot be produced.',
                { fileId: entry.fileId, cause: error.message }
            );
        }

        const captionValue = assignments.get(entry.fileId);
        imageRecords.push({
            fileId: entry.fileId,
            fileIndex: entry.fileIndex,
            sha256,
            caption: validateCaption(captionValue),
        });
    }

    const uniqueImages = new Map();
    for (const image of imageRecords) {
        let group = uniqueImages.get(image.sha256);
        if (!group) {
            group = {
                sha256: image.sha256,
                fileIds: [],
                captionFindings: [],
            };
            uniqueImages.set(image.sha256, group);
        }
        group.fileIds.push(image.fileId);
        group.captionFindings.push({
            fileId: image.fileId,
            ...image.caption,
        });
    }

    const uniquePictures = [...uniqueImages.values()].map(group => ({
        ...group,
        duplicate: group.fileIds.length > 1,
        captioned: group.captionFindings.some(caption => caption.status === 'valid'),
    }));

    for (const image of imageRecords) {
        const isDuplicate = uniqueImages.get(image.sha256).fileIds[0] !== image.fileId;
        fileFindings.push({
            fileId: image.fileId,
            fileIndex: image.fileIndex,
            status: isDuplicate ? 'duplicate' : 'counted',
            sha256: image.sha256,
            duplicateOf: isDuplicate ? uniqueImages.get(image.sha256).fileIds[0] : null,
        });
    }

    const captionFindings = uniquePictures.flatMap(picture => picture.captionFindings);
    const validatedCaptionedPictureCount = uniquePictures.filter(picture => picture.captioned).length;

    return {
        authority: 'authoritative',
        isAuthoritative: true,
        pictureCount: uniquePictures.length,
        captionedPictureCount: validatedCaptionedPictureCount,
        associationMethod,
        securityValidation: {
            signatureValidated: true,
            malwareScanPassedByUploadPipeline: true,
            imageSignaturesRechecked: true,
        },
        uniquePictures,
        fileFindings,
        captionFindings,
        findings,
    };
};

const validatePreviewMedia = ({
    descriptors = [],
    pictureCount,
    captionedPictureCount,
} = {}) => {
    if (!Array.isArray(descriptors)) {
        throw new StructuralValidationError(
            'INVALID_PREVIEW_DESCRIPTORS',
            'Preview media descriptors must be an array.'
        );
    }

    const descriptorFindings = descriptors.map((descriptor, index) => ({
        descriptorIndex: index,
        provisionalId: `preview-media-${index + 1}`,
        caption: validateCaption(
            descriptor && typeof descriptor === 'object' ? descriptor.description : undefined
        ),
        note: 'Descriptor and caption are unverified browser input.',
    }));
    const findings = ignoredClientCountFinding({ pictureCount, captionedPictureCount });
    findings.push({
        code: 'PREVIEW_MEDIA_UNVERIFIED',
        severity: 'warning',
        message: 'Preview counts are provisional; browser MIME types, hashes, and file counts are not authoritative.',
    });

    return {
        authority: 'provisional',
        isAuthoritative: false,
        pictureCount: descriptors.length,
        captionedPictureCount: descriptorFindings
            .filter(item => item.caption.status === 'valid')
            .length,
        associationMethod: 'descriptor_local_order',
        duplicateDetection: 'unavailable_without_validated_file_contents',
        descriptors: descriptorFindings,
        ignoredClientMetadata: ['mimeType', 'mimetype', 'hash', 'sha256', 'pictureCount', 'captionedPictureCount'],
        findings,
    };
};

const toWeightedLetterInput = ({
    body,
    scholarInformation,
    mediaValidation,
} = {}, {
    allowProvisional = false,
} = {}) => {
    if (!scholarInformation || !mediaValidation) {
        throw new StructuralValidationError(
            'STRUCTURAL_VALIDATION_REQUIRED',
            'Scholar information and media must be validated before building scoring inputs.'
        );
    }
    if (!mediaValidation.isAuthoritative && !allowProvisional) {
        throw new StructuralValidationError(
            'PROVISIONAL_MEDIA_NOT_ALLOWED',
            'Provisional preview media cannot be used for authoritative final scoring.'
        );
    }

    return {
        input: {
            body: typeof body === 'string' ? body : '',
            completedInfoFields: scholarInformation.completedInfoFields,
            totalInfoFields: scholarInformation.totalInfoFields,
            pictureCount: mediaValidation.pictureCount,
            captionedPictureCount: mediaValidation.captionedPictureCount,
        },
        authority: mediaValidation.authority,
        isProvisional: !mediaValidation.isAuthoritative,
    };
};

const validateLetterStructure = ({
    mode = 'final',
    body,
    reportInfo,
    trustedProfile,
    files,
    captions,
    mediaDescriptors,
    securityValidationPassed,
    pictureCount,
    captionedPictureCount,
} = {}) => {
    const scholarInformation = validateScholarInformation({ reportInfo, trustedProfile });
    const bodyValidation = validateBodyParagraphs(body);
    const mediaValidation = mode === 'preview'
        ? validatePreviewMedia({
            descriptors: mediaDescriptors,
            pictureCount,
            captionedPictureCount,
        })
        : mode === 'final'
            ? validateFinalMedia({
                files,
                captions,
                securityValidationPassed,
                pictureCount,
                captionedPictureCount,
            })
            : null;

    if (!mediaValidation) {
        throw new StructuralValidationError(
            'INVALID_VALIDATION_MODE',
            'Validation mode must be either preview or final.'
        );
    }

    const adapted = toWeightedLetterInput(
        { body, scholarInformation, mediaValidation },
        { allowProvisional: mode === 'preview' }
    );

    return {
        evaluationInput: adapted.input,
        authority: adapted.authority,
        isProvisional: adapted.isProvisional,
        scholarInformation,
        bodyValidation,
        mediaValidation,
        findings: {
            information: scholarInformation,
            body: bodyValidation,
            media: mediaValidation.findings,
        },
    };
};

module.exports = {
    StructuralValidationError,
    validateScholarInformation,
    validateBodyParagraphs,
    validateFinalMedia,
    validatePreviewMedia,
    toWeightedLetterInput,
    validateLetterStructure,
};
