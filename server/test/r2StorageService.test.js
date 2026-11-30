const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const Module = require('module');

const objects = new Map();
const objectId = ({ Bucket, Key }) => `${Bucket}/${Key}`;
const missingObjectError = () => {
    const error = new Error('Object not found.');
    error.name = 'NotFound';
    error.$metadata = { httpStatusCode: 404 };
    return error;
};

class MockCommand {
    constructor(input) {
        this.input = input;
    }
}

class GetObjectCommand extends MockCommand {}
class PutObjectCommand extends MockCommand {}
class DeleteObjectCommand extends MockCommand {}
class HeadObjectCommand extends MockCommand {}

class MockS3Client {
    async send(command) {
        const id = objectId(command.input);
        if (command instanceof PutObjectCommand) {
            const chunks = [];
            for await (const chunk of command.input.Body) chunks.push(Buffer.from(chunk));
            objects.set(id, Buffer.concat(chunks));
            return {};
        }
        if (command instanceof GetObjectCommand) {
            const object = objects.get(id);
            if (!object) throw missingObjectError();
            return { Body: Readable.from([object]) };
        }
        if (command instanceof HeadObjectCommand) {
            const object = objects.get(id);
            if (!object) throw missingObjectError();
            return { ContentLength: object.length };
        }
        if (command instanceof DeleteObjectCommand) {
            objects.delete(id);
            return {};
        }
        throw new Error('Unexpected S3 command.');
    }
}

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === '@aws-sdk/client-s3' && parent.filename.endsWith('r2StorageService.js')) {
        return {
            DeleteObjectCommand,
            GetObjectCommand,
            HeadObjectCommand,
            PutObjectCommand,
            S3Client: MockS3Client,
        };
    }
    return originalLoad.call(this, request, parent, isMain);
};
const r2Storage = require('../services/r2StorageService');
Module._load = originalLoad;

test('R2 references round-trip encoded object keys', () => {
    const uri = r2Storage.makeR2Uri('scholar-files', 'apple-scholar/report-cards/Student 1.pdf');

    assert.equal(uri, 'r2://scholar-files/apple-scholar/report-cards/Student%201.pdf');
    assert.deepEqual(r2Storage.parseR2Uri(uri), {
        bucket: 'scholar-files',
        key: 'apple-scholar/report-cards/Student 1.pdf',
    });
});

test('R2 references reject malformed encoding and unsafe path segments', () => {
    assert.throws(() => r2Storage.parseR2Uri('r2://scholar-files/folder/%E0%A4%A'), /Invalid R2 object reference/);
    assert.throws(() => r2Storage.parseR2Uri('r2://scholar-files/folder/%2E%2E/file.pdf'), /Invalid R2 object reference/);
    assert.throws(() => r2Storage.parseR2Uri('r2://scholar-files/folder/file.pdf?download=1'), /Invalid R2 object reference/);
});

test('R2 object keys use a sanitized category and original filename', () => {
    const key = r2Storage.createObjectKey({
        folder: 'report-cards',
        scholarId: 'scholar/123',
        originalName: 'First Semester Report Card.PDF',
    });

    assert.match(key, /^apple-scholar\/report-cards\/scholar-123\/[0-9a-f-]+-First-Semester-Report-Card\.pdf$/);
});

test('R2 configuration requires an account-level HTTPS endpoint', () => {
    const originalConfig = {
        endpoint: process.env.R2_ENDPOINT,
        bucket: process.env.R2_BUCKET_NAME,
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    };

    try {
        process.env.R2_ENDPOINT = 'https://account.r2.cloudflarestorage.com/bucket';
        process.env.R2_BUCKET_NAME = 'scholar-files';
        process.env.R2_ACCESS_KEY_ID = 'test-key';
        process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
        assert.throws(() => r2Storage.getR2Config(), /account-level HTTPS endpoint/);

        process.env.R2_ENDPOINT = 'https://account.r2.cloudflarestorage.com';
        assert.deepEqual(r2Storage.getR2Config(), {
            endpoint: 'https://account.r2.cloudflarestorage.com',
            bucket: 'scholar-files',
            accessKeyId: 'test-key',
            secretAccessKey: 'test-secret',
        });
    } finally {
        for (const [key, value] of Object.entries({
            R2_ENDPOINT: originalConfig.endpoint,
            R2_BUCKET_NAME: originalConfig.bucket,
            R2_ACCESS_KEY_ID: originalConfig.accessKeyId,
            R2_SECRET_ACCESS_KEY: originalConfig.secretAccessKey,
        })) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
});

test('R2 stores, checks, downloads, and deletes streamed backup files', async () => {
    const originalConfig = {
        endpoint: process.env.R2_ENDPOINT,
        bucket: process.env.R2_BUCKET_NAME,
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    };
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'scholar-r2-test-'));
    const sourcePath = path.join(directory, 'backup.zip');
    const targetPath = path.join(directory, 'downloaded.zip');
    const content = Buffer.from('backup archive contents');
    const key = 'apple-scholar/backups/manual/backup.zip';
    const uri = 'r2://scholar-files/apple-scholar/backups/manual/backup.zip';

    try {
        process.env.R2_ENDPOINT = 'https://account.r2.cloudflarestorage.com';
        process.env.R2_BUCKET_NAME = 'scholar-files';
        process.env.R2_ACCESS_KEY_ID = 'test-key';
        process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
        await fs.writeFile(sourcePath, content);

        await r2Storage.uploadFile({ filePath: sourcePath, key, contentType: 'application/zip' });

        assert.equal(await r2Storage.getObjectSize(uri), content.length);
        await r2Storage.downloadObject(uri, targetPath);
        assert.deepEqual(await fs.readFile(targetPath), content);

        await r2Storage.deleteObject(uri);
        await assert.rejects(r2Storage.getObjectSize(uri), { name: 'NotFound' });
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
        for (const [keyName, value] of Object.entries({
            R2_ENDPOINT: originalConfig.endpoint,
            R2_BUCKET_NAME: originalConfig.bucket,
            R2_ACCESS_KEY_ID: originalConfig.accessKeyId,
            R2_SECRET_ACCESS_KEY: originalConfig.secretAccessKey,
        })) {
            if (value === undefined) delete process.env[keyName];
            else process.env[keyName] = value;
        }
    }
});