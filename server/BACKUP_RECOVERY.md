# Backup and disaster recovery

## Deployment

The client sends backup requests to the backend configured by `VITE_API_URL`.
For separate frontend and backend deployments, set this client build-time
variable to the backend origin; do not point it at the frontend host. The Vercel
client configuration serves the app shell for unmatched paths and does not proxy
`/api` requests.

## Storage and contents

Backup ZIP archives and their JSON manifest are stored in the configured Cloudflare
R2 bucket under `apple-scholar/backups/`. Configure `R2_ENDPOINT`,
`R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` on the server.
The R2 token needs object read, write, and delete access to the bucket.

`BACKUP_DIR` (default: `server/backups`) is used for temporary archive work and
local recovery logs; it must be writable and have enough free space while a backup
is being created or restored. Existing local backups are migrated to R2 the first
time the R2 manifest is initialized, when their files are still present.

Backups are ZIP files containing a SQL database dump and, when selected, uploaded
files. Full backups include assets stored in both Cloudinary and R2, plus local
uploads. Cloudinary credentials are still required while Cloudinary-hosted assets
remain in the database; R2 credentials are required for backup archives and
R2-hosted assets.

Backup archives are **not encrypted**. Restrict access to the R2 bucket and use
the deployment's access controls.

## Schedule and retention

- Daily database-only backup: `BACKUP_TIME` (default `23:59`) in
  `BACKUP_TIMEZONE` (default `Asia/Manila`); retain 14 valid scheduled daily
  backups by default.
- Weekly full backup: Sunday at the same configured time; retain 4 valid
  scheduled full backups by default.
- `BACKUP_DAILY_RETENTION` and `BACKUP_FULL_RETENTION` configure those defaults.
  The administrator's Backup Defaults retention setting overrides the daily
  retention value.
- Failed or corrupted backups do not count toward retention. Retention is only
  applied after a newly scheduled backup has completed and passed validation.
- MySQL `GET_LOCK` prevents two application instances connected to the same
  MySQL server from running the scheduled job simultaneously.

## Restore

The Admin website requires a valid administrator token from the live database.
If MySQL is unavailable, its normal login and authenticated restore endpoint
cannot be used. An operator with shell access to the server can restore by backup
ID:

```powershell
cd server
node scripts/restore-backup.js <backup-id>
```

The command creates a safety backup first and stops if it cannot. Only when an
operator has explicitly decided that no safety backup is possible should they
use:

```powershell
node scripts/restore-backup.js <backup-id> --allow-no-safety-backup
```

For recovery when the database itself is unavailable, install the MySQL command
line client (`mysql`) and configure its host/user/password using the application's
existing `DB_HOST`, `DB_USER`, and `DB_PASSWORD` (or `DB_PASS`) environment
variables. The `mysql` client must have permission to create/use the configured
database. Do not expose recovery scripts or backup files through a public static
web path.

The UI restore operation requires explicit confirmation, validates the selected
archive and SQL checksum, creates a full safety backup, restores the database,
restores selected local/Cloudinary files, and verifies that the database responds
and contains tables. If a restore fails after the safety backup succeeds, the
service attempts to restore that safety backup. Restore outcome is recorded in
the database audit log when available and in `recovery-events.jsonl` beside the
manifest.

Database dump creation prefers `mysqldump`. If it is unavailable, a limited
mysql2 fallback can back up databases consisting only of base tables; it fails
explicitly if views, triggers, routines, or events exist. Restoring an archive
when the database is unavailable requires the `mysql` command line client.

Backups are disaster-recovery artifacts containing sensitive scholar data.
Store `BACKUP_DIR` outside the application database and preferably on separate,
access-controlled storage. The application does not currently replicate backup
archives to another host/object store.
