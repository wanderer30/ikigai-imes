# MES SQLite Backup and Restore

**SQLite only.** This procedure backs up and restores the packaged client’s local SQLite database (`data/app.sqlite`) and selected companion files. It does **not**:

- Back up or restore Microsoft SQL Server
- Migrate SQLite data to SQL Server (or the reverse)
- Change Prisma schemas or apply new migrations (the launcher’s existing `migrate deploy` behavior is unchanged)

Use this only for SQLite deployments until a separate SQL Server backup strategy is defined.

## When to use

- Planned PC replacement or disk imaging preparation
- Admin disaster recovery of a stopped MES install
- Before risky offline maintenance (for example password recovery edits)

Do **not** run backup or restore while this install’s MES is running, and do **not** relaunch MES until the operation finishes and you have verified the result.

## What is included

| Item | Role |
|------|------|
| `app.sqlite` | Primary database (required) |
| `auth-secret.txt` | Auth secret (if present) |
| `pi-device-token.txt` | Pi device token plaintext (if present) |
| `require-password-change` | Password-change marker (if present) |
| `license.json` | Recovery **reference** only (copied from `licenses/license.json` when present) |

Treat every backup folder as **confidential**. Do not paste tokens, secrets, or license contents into tickets, chat, or logs. The backup manifest lists file **names** and sizes only — never secret values.

### Licensing and Pi after restore

- Licenses are typically **machine-bound**. Restoring onto **different hardware** may require a **new license / reactivation** even if `license.json` was restored as a reference.
- A restored `pi-device-token.txt` may not match the Pi’s configured token after hardware or install changes — **reconfigure the Pi** (device code / token) if device counting fails after restore.

## Packaged tools

In a built client package (folder that contains `launcher.exe`):

```text
tools\backup-mes.bat
tools\restore-mes.bat
tools\mes-sqlite-maintenance.cjs
docs\BACKUP_RESTORE.md
```

Run the `.bat` files from that package (they locate `node-runtime\node.exe` and the install root automatically).

### Backup

1. Close MES completely for **this** install (launcher console closed; no leftover `node-runtime\node.exe` for this folder).
2. Run `tools\backup-mes.bat`.
3. Enter a destination **outside** the MES install directory (for example `D:\MES-Backups`).
4. Confirm a new folder `MES-backup-YYYYMMDD-HHMMSS` with `BACKUP_MANIFEST.txt` and `app.sqlite`.

The helper copies the database with Node’s `sqlite.backup()` API (not a raw file copy of `app.sqlite` alone). It checkpoints WAL outside any open exclusive transaction, verifies the WAL is drained, and holds `PRAGMA locking_mode=EXCLUSIVE` during the backup so conflicting writers are blocked. If checkpointing, locking, or backup fails, the run aborts without promoting a final backup folder.

Failed backups write only to a temporary `*.partial` folder and then remove it. A failed run must **not** overwrite or delete the previous successful backup. Optional retention may remove **older** verified backups but **never** the last verified backup.

### Restore

1. Close MES completely for this install and keep it stopped for the whole restore.
2. Run `tools\restore-mes.bat`.
3. Point at a verified `MES-backup-YYYYMMDD-HHMMSS` folder (not a `*.partial` folder).
4. Type `RESTORE` to confirm.
5. On success, previous live files are kept under `data\pre-restore-YYYYMMDD-HHMMSS` until you verify the app.
6. Start `launcher.exe` only after checking login / data look correct.

**Restore safety order:** process check → validate backup → exclusive lock probe **with live sidecars still present** (abort here means no live DB/sidecar changes) → copy live `app.sqlite` and any `-wal`/`-shm`/`-journal` plus companions into `data\pre-restore-*` while the lock is held → release the lock (Windows cannot replace an open DB file) → process recheck → replace `app.sqlite` / companions → strip obsolete live sidecars → verify. That narrows risk but **does not eliminate** a race if something starts MES between unlock and replace — keep MES stopped and do not relaunch until restore completes.

If restore verification fails mid-way, the helper rolls live files back from `pre-restore-*` (including preserved `-wal` / `-shm` when present).

**Hard crash / power loss during restore:** there is no automatic rollback after a killed process. If the machine or restore stops after `pre-restore-*` was written but before a successful verify:

1. Do not start `launcher.exe` yet.
2. Copy `data\pre-restore-YYYYMMDD-HHMMSS\app.sqlite` over `data\app.sqlite`.
3. If that folder contains `app.sqlite-wal`, `app.sqlite-shm`, and/or `app.sqlite-journal`, copy those back next to `data\app.sqlite` as well (same names). If it does not contain a sidecar, delete any leftover live `app.sqlite-wal` / `-shm` / `-journal`.
4. Restore companion files from the same folder when present (`auth-secret.txt`, `pi-device-token.txt`, `require-password-change`, and `licenses\license.json` if saved).
5. Only then start MES and confirm data looks correct.

## Compatibility checks

Before backup or restore completes, the helper:

- On Windows, refuses when **this install’s** `launcher.exe` or `node-runtime\node.exe` is running (CIM `ExecutablePath` match). Unrelated MES installs do not block. Blank/ambiguous executable paths fail closed. Processes are **never** terminated automatically.
- Requires exclusive SQLite access (`busy_timeout=0`, exclusive probe, then `locking_mode=EXCLUSIVE` for backup)
- Runs `PRAGMA wal_checkpoint(TRUNCATE)` outside an open exclusive transaction and verifies WAL drainage before backup
- Runs `PRAGMA integrity_check`
- Validates `_prisma_migrations` against the packaged `app\prisma\migrations` folders:
  - Required baseline migration must be applied and finished
  - Unfinished or rolled-back rows are refused
  - Unknown or newer migration names (not in this package) are refused
  - Databases are **never** automatically downgraded

If the database is simply behind the package (subset of migrations), restore can proceed; the launcher may later advance migrations with its existing migrate behavior. This step does **not** add migrations.

## Advanced CLI

From the package root, with MES stopped:

```bat
node-runtime\node.exe tools\mes-sqlite-maintenance.cjs backup --install "%CD%" --dest "D:\MES-Backups"
node-runtime\node.exe tools\mes-sqlite-maintenance.cjs restore --install "%CD%" --from "D:\MES-Backups\MES-backup-20260101-120000"
node-runtime\node.exe tools\mes-sqlite-maintenance.cjs integrity --db "data\app.sqlite"
```

Optional retention count: `--retention 10` (default 10). Retention never deletes the newest verified backup.

## Related docs

- Licensing overview: [`LICENSING.md`](./LICENSING.md)
- Admin tooling index: [`../tools/README.md`](../tools/README.md)
