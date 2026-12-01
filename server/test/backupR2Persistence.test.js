const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const Module = require('module');

const objects = new Map();
const getObjectKey = (uri) => {
    const parsed = new URL(uri);
    return `${parsed.hostname}/${parsed.pathname.slice(1).split('/').map(decodeURIComponent).join('/')}`;
};
const missingObjectError = () => {
    const error = new Error('Object not found.');
    error.name = 'NoSuchKey';
    error.$metadata = { httpStatusCode: 404 };
    return error;
};

const r2Storage = {
    getR2Config: () => ({ bucket: 'backup-test' }),
    makeR2Uri: (bucket, key) => `r2://${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`,
    readObjectBuffer: async (uri) => {
        const object = objects.get(getObjectKey(uri));
        if (!object) throw missingObjectError();
        return Buffer.from(object);
    },
    uploadBuffer: async ({ buffer, key }) => {
        objects.set(`backup-test/${key}`, Buffer.from(buffer));
    },
    uploadFile: async ({ filePath, key }) => {
        objects.set(`backup-test/${key}`, await fs.readFile(filePath));
    },
    getObjectSize: async (uri) => {
        const object = objects.get(getObjectKey(uri));
        if (!object) throw missingObjectError();
        return object.length;
    },
    downloadObject: async (uri, filePath) => {
        const object = objects.get(getObjectKey(uri));
        if (!object) throw missingObjectError();
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, object, { flag: 'wx' });
        return fs.stat(filePath);
    },
    deleteObject: async (uri) => {
        objects.delete(getObjectKey(uri));
    },
};

const backupDirectory = path.join(os.tmpdir(), `scholar-backup-r2-${process.pid}`);
const originalBackupDirectory = process.env.BACKUP_DIR;
process.env.BACKUP_DIR = backupDirectory;
const database = {
    promise: () => ({
        query: async (sql) => {
            if (sql.includes("resource_type = 'r2'")) return [[], []];
            if (sql.includes('FROM file_assets')) throw new Error('Legacy Cloudinary assets must not be queried.');
            throw new Error(`Unexpected query: ${sql}`);
        },
    }),
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (parent && parent.filename.endsWith('backupRecoveryService.js')) {
        if (request === '../config/db') return database;
        if (request === './r2StorageService') return r2Storage;
        if (request === 'child_process') {
            const childProcess = originalLoad.call(this, request, parent, isMain);
            return {
                ...childProcess,
                execFile: (_command, args, options, callback) => {
                    const done = typeof options === 'function' ? options : callback;
                    const resultPathIndex = args.indexOf('--result-file');
                    if (resultPathIndex < 0) return process.nextTick(() => done(new Error('Missing dump path.')));
                    fs.writeFile(args[resultPathIndex + 1], 'CREATE TABLE backup_test (id INT);')
                        .then(() => process.nextTick(() => done(null, '', '')))
                        .catch(done);
                    return {};
                },
            };
        }
    }
    return originalLoad.call(this, request, parent, isMain);
};
const backupService = require('../services/backupRecoveryService');
Module._load = originalLoad;

test('database backups and manifest persist in R2 and download from R2', async () => {
    try {
        const created = await backupService.createBackup({
            name: 'R2 persistence test',
            type: 'Database',
            includeDocuments: false,
            includeImages: false,
        });

        assert.equal(created.status, 'COMPLETED');
        const manifestUri = r2Storage.makeR2Uri('backup-test', 'apple-scholar/backups/index.json');
        const manifest = JSON.parse((await r2Storage.readObjectBuffer(manifestUri)).toString('utf8'));
        assert.equal(manifest.length, 1);
        assert.equal(manifest[0].storageProvider, 'r2');
        assert.equal(manifest[0].id, created.id);

        const archiveUri = r2Storage.makeR2Uri(
            'backup-test',
            `apple-scholar/backups/${manifest[0].storageName}`
        );
        assert.ok(objects.has(getObjectKey(archiveUri)));
        assert.equal((await backupService.listBackups()).length, 1);

        const download = await backupService.getFilePath(created.id);
        try {
            assert.ok((await fs.stat(download.filePath)).size > 0);
        } finally {
            await download.cleanup();
        }
        await assert.rejects(fs.stat(download.filePath), { code: 'ENOENT' });

        const second = await backupService.createBackup({
            name: 'R2 persistence second test',
            type: 'Database',
            includeDocuments: false,
            includeImages: false,
        });
        const full = await backupService.createBackup({
            name: 'R2 full backup without Cloudinary credentials',
            type: 'Full',
            includeDocuments: true,
            includeImages: true,
        });
        assert.equal(full.status, 'COMPLETED');
        const fullManifestUri = r2Storage.makeR2Uri('backup-test', 'apple-scholar/backups/index.json');
        const fullManifest = JSON.parse((await r2Storage.readObjectBuffer(fullManifestUri)).toString('utf8'));
        const fullRecord = fullManifest.find((backup) => backup.id === full.id);
        assert.deepEqual(fullRecord.contents, {
            database: true,
            documents: true,
            images: true,
            encryption: 'not implemented',
        });

        await backupService.deleteBackup(created.id);
        await backupService.deleteBackup(full.id);
        assert.equal(objects.has(getObjectKey(archiveUri)), false);
        assert.deepEqual((await backupService.listBackups()).map((backup) => backup.id), [second.id]);

        const manifestKey = 'backup-test/apple-scholar/backups/index.json';
        const currentManifest = JSON.parse((await r2Storage.readObjectBuffer(
            r2Storage.makeR2Uri('backup-test', 'apple-scholar/backups/index.json')
        )).toString('utf8'));
        const secondArchiveUri = r2Storage.makeR2Uri(
            'backup-test',
            `apple-scholar/backups/${currentManifest[0].storageName}`
        );
        objects.delete(manifestKey);
        objects.delete(getObjectKey(secondArchiveUri));
        const legacyId = 'c03f9fa2-fecf-49ac-bdb4-e2d9be4e6f61';
        const legacyStorageName = `daily/${legacyId}.zip`;
        const legacyPath = path.join(backupDirectory, 'daily', `${legacyId}.zip`);
        await fs.mkdir(path.dirname(legacyPath), { recursive: true });
        await fs.writeFile(legacyPath, Buffer.from('legacy archive'));
        await fs.writeFile(path.join(backupDirectory, 'index.json'), JSON.stringify([{
            id: legacyId,
            name: 'Legacy backup',
            type: 'Database',
            fileName: `Legacy-${legacyId}.zip`,
            storageName: legacyStorageName,
            createdAt: new Date().toISOString(),
            status: 'COMPLETED',
            backupScope: 'daily',
        }]));

        const migrated = await backupService.listBackups();
        assert.deepEqual(migrated.map((backup) => backup.id), [legacyId]);
        const migratedRecord = JSON.parse((await r2Storage.readObjectBuffer(
            r2Storage.makeR2Uri('backup-test', 'apple-scholar/backups/index.json')
        )).toString('utf8'))[0];
        assert.equal(migratedRecord.storageProvider, 'r2');
        assert.equal(objects.has(getObjectKey(r2Storage.makeR2Uri(
            'backup-test',
            `apple-scholar/backups/${legacyStorageName}`
        ))), true);
    } finally {
        await fs.rm(backupDirectory, { recursive: true, force: true });
        if (originalBackupDirectory === undefined) delete process.env.BACKUP_DIR;
        else process.env.BACKUP_DIR = originalBackupDirectory;
    }
});
