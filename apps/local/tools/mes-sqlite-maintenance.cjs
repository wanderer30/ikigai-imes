/**
 * SQLite-only backup / restore helper for the packaged MES client.
 *
 * Uses Node's built-in node:sqlite (no extra dependencies). Never logs secret
 * or token file contents. Designed for a cleanly stopped MES install.
 *
 * CLI:
 *   node mes-sqlite-maintenance.cjs backup --install <root> --dest <externalDir>
 *   node mes-sqlite-maintenance.cjs restore --install <root> --from <backupDir>
 *   node mes-sqlite-maintenance.cjs integrity --db <path>
 *
 * Optional: --skip-process-check (tests only; exclusive/WAL gates still run)
 *
 * Locking note (Node 22.20.0): sqlite.backup() fails while BEGIN EXCLUSIVE is
 * open. After process gate + BEGIN EXCLUSIVE probe, we COMMIT, set
 * PRAGMA locking_mode=EXCLUSIVE (locks retained; blocks other writers), run
 * wal_checkpoint(TRUNCATE) outside a transaction, verify WAL drained, then
 * await backup(). Never falls back to fs.copyFileSync for the DB payload.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { DatabaseSync, backup } = require("node:sqlite");

const DB_NAME = "app.sqlite";
const COMPANION_NAMES = [
  "auth-secret.txt",
  "pi-device-token.txt",
  "require-password-change",
];
/** Kept as recovery reference only — machine-bound licenses may need reactivation. */
const LICENSE_REL = path.join("licenses", "license.json");
const BASELINE_MIGRATION = "20260706235309_init";
const DEFAULT_RETENTION = 10;

function fail(message) {
  const err = new Error(message);
  err.code = "MES_BACKUP";
  throw err;
}

function resolveInstallPaths(installRoot) {
  const root = path.resolve(installRoot);
  const dataDir = path.join(root, "data");
  const dbPath = path.join(dataDir, DB_NAME);
  const migrationsDir = path.join(root, "app", "prisma", "migrations");
  return { root, dataDir, dbPath, migrationsDir };
}

function isPathInside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function assertDestinationOutsideInstall(installRoot, destinationRoot) {
  const dest = path.resolve(destinationRoot);
  if (isPathInside(dest, installRoot)) {
    fail(
      `Backup destination must be outside the MES install directory.\n` +
        `  Install: ${path.resolve(installRoot)}\n` +
        `  Dest:    ${dest}`,
    );
  }
}

function normalizePathForCompare(p) {
  let resolved = path.resolve(p);
  try {
    resolved = fs.realpathSync.native(resolved);
  } catch {
    try {
      resolved = fs.realpathSync(resolved);
    } catch {
      // keep resolved
    }
  }
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function pathsEqual(a, b) {
  return normalizePathForCompare(a) === normalizePathForCompare(b);
}

/**
 * Pure matcher for unit tests: given process rows, decide if this install is busy.
 * Fail closed on blank ExecutablePath for launcher.exe / node.exe.
 */
function evaluateInstallProcessRows(installRoot, rows) {
  const root = path.resolve(installRoot);
  const launcherPath = path.join(root, "launcher.exe");
  const nodePath = path.join(root, "node-runtime", "node.exe");
  const matches = [];

  for (const row of rows) {
    const name = String(row.Name || row.name || "").toLowerCase();
    if (name !== "launcher.exe" && name !== "node.exe") continue;

    const exe = row.ExecutablePath ?? row.executablePath ?? null;
    if (exe == null || String(exe).trim() === "") {
      return {
        safe: false,
        reason:
          `Ambiguous process ${name} (PID ${row.ProcessId ?? row.processId ?? "?"}) ` +
          `has no ExecutablePath. Stop MES for this install (launcher and node-runtime\\node.exe) and retry.`,
        matches: [],
      };
    }

    if (pathsEqual(String(exe), launcherPath) || pathsEqual(String(exe), nodePath)) {
      matches.push({
        name,
        pid: row.ProcessId ?? row.processId ?? null,
        executablePath: String(exe),
      });
    }
  }

  if (matches.length > 0) {
    return {
      safe: false,
      reason:
        `MES appears to be running for this install (${matches
          .map((m) => `${m.name} PID ${m.pid}`)
          .join(", ")}). ` +
        `Stop MES completely (close the launcher console; ensure leftover node-runtime\\node.exe is gone) and try again.`,
      matches,
    };
  }

  return { safe: true, reason: null, matches: [] };
}

function queryWindowsMesProcessRows() {
  const ps = `
$ErrorActionPreference = 'Stop'
Get-CimInstance Win32_Process -Filter "Name = 'launcher.exe' OR Name = 'node.exe'" |
  Select-Object ProcessId, Name, ExecutablePath |
  ConvertTo-Json -Compress
`.trim();

  const result = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps],
    { encoding: "utf8", windowsHide: true },
  );

  if (result.error) {
    fail(
      `Cannot enumerate MES processes (PowerShell/CIM failed to start): ${result.error.message}`,
    );
  }
  if (result.status !== 0) {
    fail(
      `Cannot enumerate MES processes (CIM query failed).\n` +
        `${(result.stderr || result.stdout || "").trim() || `exit ${result.status}`}`,
    );
  }

  const raw = (result.stdout || "").trim();
  if (!raw) return [];

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    fail("Cannot enumerate MES processes: CIM output was not valid JSON (fail closed).");
  }

  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object") return [parsed];
  fail("Cannot enumerate MES processes: unexpected CIM JSON shape (fail closed).");
}

/**
 * Install-scoped process gate. Never terminates processes.
 * @returns {{ skipped: boolean, matches: Array }}
 */
function assertInstallMesProcessesStopped(installRoot, options = {}) {
  if (options.skipProcessCheck) {
    return { skipped: true, matches: [] };
  }
  if (process.platform !== "win32") {
    return { skipped: true, matches: [] };
  }

  const rows = queryWindowsMesProcessRows();
  const evaluation = evaluateInstallProcessRows(installRoot, rows);
  if (!evaluation.safe) {
    fail(evaluation.reason);
  }
  return { skipped: false, matches: evaluation.matches };
}

function openDb(dbPath) {
  return new DatabaseSync(dbPath, { timeout: 0 });
}

function closeQuietly(db) {
  try {
    db?.close();
  } catch {
    // ignore
  }
}

/**
 * Prove we can take a write lock, then enable locking_mode=EXCLUSIVE so locks
 * are retained after COMMIT (required because backup() cannot run inside BEGIN EXCLUSIVE
 * on Node 22.20.0).
 */
function acquireExclusiveSession(dbPath) {
  let db;
  try {
    db = openDb(dbPath);
    db.exec("PRAGMA busy_timeout = 0");
    // Probe: fail if another writer holds the DB.
    db.exec("BEGIN EXCLUSIVE");
    db.exec("COMMIT");
    // Retain locks after COMMIT. Required because sqlite.backup() cannot run
    // inside an open BEGIN EXCLUSIVE on Node 22.20.0; locking_mode=EXCLUSIVE
    // still blocks conflicting writers (proven by tests on that runtime).
    db.exec("PRAGMA locking_mode = EXCLUSIVE");
    db.exec("BEGIN EXCLUSIVE");
    db.exec("COMMIT");
    return db;
  } catch (error) {
    closeQuietly(db);
    const message = error instanceof Error ? error.message : String(error);
    fail(
      `Cannot lock the database exclusively — MES may still be using it.\n` +
        `Stop this install's launcher.exe / node-runtime\\node.exe, then retry.\n` +
        `(${message})`,
    );
  }
}

function readCheckpointRow(db) {
  const row = db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
  if (!row || typeof row !== "object") {
    return { busy: null, log: null, checkpointed: null };
  }
  return {
    busy: row.busy ?? row.Busy ?? null,
    log: row.log ?? row.Log ?? null,
    checkpointed: row.checkpointed ?? row.Checkpointed ?? null,
  };
}

function walSidecarSize(dbPath) {
  const wal = `${dbPath}-wal`;
  if (!fs.existsSync(wal)) return 0;
  return fs.statSync(wal).size;
}

/**
 * Run TRUNCATE checkpoint outside any transaction and verify WAL is drained.
 * Aborts if busy or residual WAL data remains.
 */
function readJournalMode(db) {
  const modeRow = db.prepare("PRAGMA journal_mode").get();
  if (!modeRow || typeof modeRow !== "object") return "unknown";
  if (modeRow.journal_mode != null) return String(modeRow.journal_mode).toLowerCase();
  const values = Object.values(modeRow);
  if (values.length > 0 && values[0] != null) return String(values[0]).toLowerCase();
  return "unknown";
}

function checkpointAndVerifyWalDrained(db, dbPath) {
  const mode = readJournalMode(db);

  let checkpoint;
  try {
    checkpoint = readCheckpointRow(db);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (mode && mode !== "wal") {
      // Non-WAL: checkpoint may be a no-op / error — require no wal sidecar with data.
      if (walSidecarSize(dbPath) > 0) {
        fail(
          `Database is not in WAL mode (${mode || "unknown"}) but a non-empty -wal sidecar exists. Aborting.`,
        );
      }
      return { mode: mode || "unknown", checkpoint: null, walBytes: 0 };
    }
    fail(`WAL checkpoint failed: ${message}`);
  }

  if (checkpoint.busy != null && Number(checkpoint.busy) !== 0) {
    fail(
      `WAL checkpoint did not complete (busy=${checkpoint.busy}). ` +
        `Another connection may still be reading the database. Stop MES and retry.`,
    );
  }

  const walBytes = walSidecarSize(dbPath);
  if (walBytes > 0) {
    fail(
      `WAL sidecar still has ${walBytes} byte(s) after TRUNCATE checkpoint. ` +
        `Refusing to continue — backup would risk omitting committed data.`,
    );
  }

  // When in WAL mode, also require log frames remaining == 0 when reported.
  if (mode === "wal" && checkpoint.log != null && Number(checkpoint.log) !== 0) {
    fail(
      `WAL checkpoint left log frames (log=${checkpoint.log}). Aborting incomplete backup.`,
    );
  }

  return { mode: mode || "unknown", checkpoint, walBytes: 0 };
}

function withDb(dbPath, fn) {
  const db = openDb(dbPath);
  try {
    return fn(db);
  } finally {
    closeQuietly(db);
  }
}

function integrityCheck(dbPath) {
  return withDb(dbPath, (db) => {
    const rows = db.prepare("PRAGMA integrity_check").all();
    const values = rows.map((row) => {
      const v = row.integrity_check ?? row["integrity_check"] ?? Object.values(row)[0];
      return String(v);
    });
    const ok = values.length === 1 && values[0].toLowerCase() === "ok";
    return { ok, values };
  });
}

function assertIntegrity(dbPath, label) {
  const result = integrityCheck(dbPath);
  if (!result.ok) {
    fail(
      `Integrity check failed for ${label}. Result: ${result.values.join("; ") || "(empty)"}`,
    );
  }
  return result;
}

function listPackageMigrationNames(migrationsDir) {
  if (!fs.existsSync(migrationsDir)) {
    fail(`Packaged migrations directory missing: ${migrationsDir}`);
  }
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

function readAppliedMigrations(dbPath) {
  return withDb(dbPath, (db) => {
    const tables = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name = '_prisma_migrations'`,
      )
      .all();
    if (tables.length === 0) {
      fail("Database is missing _prisma_migrations — not a valid MES Prisma SQLite database.");
    }
    return db
      .prepare(
        `SELECT migration_name, finished_at, rolled_back_at
         FROM _prisma_migrations
         ORDER BY finished_at ASC, migration_name ASC`,
      )
      .all()
      .map((row) => ({
        migration_name: String(row.migration_name),
        finished_at: row.finished_at,
        rolled_back_at: row.rolled_back_at,
      }));
  });
}

/**
 * Validate DB migration records against the packaged migration folders.
 * - Baseline must be applied and finished.
 * - No unfinished / rolled-back rows.
 * - Every applied name must exist in the package (refuse unknown/newer).
 * - Never treats "DB ahead of package" as OK.
 * - DB behind package (subset) is allowed; launcher migrate deploy may advance later.
 */
function assertMigrationCompatibility(dbPath, migrationsDir) {
  const packageNames = listPackageMigrationNames(migrationsDir);
  const packageSet = new Set(packageNames);
  if (!packageSet.has(BASELINE_MIGRATION)) {
    fail(
      `Packaged migrations are missing required baseline "${BASELINE_MIGRATION}".`,
    );
  }

  const applied = readAppliedMigrations(dbPath);
  if (applied.length === 0) {
    fail("Database has no applied Prisma migrations.");
  }

  for (const row of applied) {
    if (row.rolled_back_at != null) {
      fail(
        `Incompatible database: migration "${row.migration_name}" is marked rolled back.`,
      );
    }
    if (row.finished_at == null) {
      fail(
        `Incompatible database: migration "${row.migration_name}" is unfinished.`,
      );
    }
    if (!packageSet.has(row.migration_name)) {
      fail(
        `Refuse restore/backup compatibility: database has unknown or newer migration ` +
          `"${row.migration_name}" that is not in this packaged app. ` +
          `Never automatically downgrade. Use a matching MES package version.`,
      );
    }
  }

  const appliedNames = applied.map((r) => r.migration_name);
  if (!appliedNames.includes(BASELINE_MIGRATION)) {
    fail(
      `Incompatible database: required baseline migration "${BASELINE_MIGRATION}" is not applied.`,
    );
  }

  return {
    packageNames,
    appliedNames,
  };
}

function stamp(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

function copyFileIfExists(from, to) {
  if (!fs.existsSync(from)) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  return true;
}

function writeManifest(manifestPath, fields) {
  const lines = Object.entries(fields).map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(manifestPath, `${lines.join("\n")}\n`, "utf8");
}

function listSuccessfulBackups(destinationRoot) {
  if (!fs.existsSync(destinationRoot)) return [];
  return fs
    .readdirSync(destinationRoot, { withFileTypes: true })
    .filter(
      (d) =>
        d.isDirectory() &&
        /^MES-backup-\d{8}-\d{6}$/.test(d.name) &&
        fs.existsSync(path.join(destinationRoot, d.name, "BACKUP_MANIFEST.txt")),
    )
    .map((d) => d.name)
    .sort();
}

/**
 * Safe retention: remove oldest successful backups above keepCount,
 * but never delete the newest verified backup and never touch .partial folders.
 */
function applyRetention(destinationRoot, keepCount = DEFAULT_RETENTION) {
  const names = listSuccessfulBackups(destinationRoot);
  if (names.length <= keepCount) return { deleted: [] };
  const toDelete = names.slice(0, Math.max(0, names.length - keepCount));
  const newest = names[names.length - 1];
  const deleted = [];
  for (const name of toDelete) {
    if (name === newest) continue;
    const full = path.join(destinationRoot, name);
    fs.rmSync(full, { recursive: true, force: true });
    deleted.push(name);
  }
  return { deleted };
}

/**
 * Copy database via node:sqlite backup() under locking_mode=EXCLUSIVE.
 * Never uses fs.copyFileSync for the DB payload.
 */
async function backupDatabaseFile(sourceDb, destDbPath) {
  fs.mkdirSync(path.dirname(destDbPath), { recursive: true });
  if (fs.existsSync(destDbPath)) {
    fs.rmSync(destDbPath, { force: true });
  }
  try {
    const pages = await backup(sourceDb, destDbPath);
    return { pages };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    fail(
      `sqlite.backup() failed — refusing to fall back to raw file copy.\n(${message})`,
    );
  }
}

async function backupMes(options) {
  const {
    installRoot,
    destinationRoot,
    now = new Date(),
    retention = DEFAULT_RETENTION,
    skipProcessCheck = false,
  } = options;

  assertDestinationOutsideInstall(installRoot, destinationRoot);
  const { root, dataDir, dbPath, migrationsDir } = resolveInstallPaths(installRoot);

  if (!fs.existsSync(dbPath) || !fs.statSync(dbPath).isFile()) {
    fail(`Database not found: ${dbPath}`);
  }

  assertInstallMesProcessesStopped(root, { skipProcessCheck });

  let session;

  fs.mkdirSync(destinationRoot, { recursive: true });
  const priorSuccessful = listSuccessfulBackups(destinationRoot);

  const id = `MES-backup-${stamp(now instanceof Date ? now : new Date(now))}`;
  const partialDir = path.join(destinationRoot, `${id}.partial`);
  const finalDir = path.join(destinationRoot, id);

  if (fs.existsSync(partialDir)) {
    fs.rmSync(partialDir, { recursive: true, force: true });
  }
  if (fs.existsSync(finalDir)) {
    fail(`Backup folder already exists: ${finalDir}`);
  }

  try {
    session = acquireExclusiveSession(dbPath);
    const ckpt = checkpointAndVerifyWalDrained(session, dbPath);

    assertInstallMesProcessesStopped(root, { skipProcessCheck });

    // Integrity / migrations via separate short-lived connections would fight
    // locking_mode; run SQL on the exclusive session where possible, then
    // verify the backup copy after release-safe close of companions path.
    const integrityRows = session.prepare("PRAGMA integrity_check").all();
    const integrityValues = integrityRows.map((row) =>
      String(row.integrity_check ?? row["integrity_check"] ?? Object.values(row)[0]),
    );
    if (!(integrityValues.length === 1 && integrityValues[0].toLowerCase() === "ok")) {
      fail(
        `Integrity check failed for live database (pre-copy). Result: ${integrityValues.join("; ") || "(empty)"}`,
      );
    }

    fs.mkdirSync(partialDir, { recursive: true });
    const backupDb = path.join(partialDir, DB_NAME);
    const { pages } = await backupDatabaseFile(session, backupDb);

    // Release exclusive session before opening the backup copy for checks.
    closeQuietly(session);
    session = null;

    assertIntegrity(backupDb, "backup copy");
    const migrationInfo = assertMigrationCompatibility(backupDb, migrationsDir);
    // Also ensure live DB migrations were compatible (same file contents post-backup).
    assertMigrationCompatibility(dbPath, migrationsDir);

    const copied = [DB_NAME];
    for (const name of COMPANION_NAMES) {
      if (copyFileIfExists(path.join(dataDir, name), path.join(partialDir, name))) {
        copied.push(name);
      }
    }

    const licenseSrc = path.join(root, LICENSE_REL);
    let licenseIncluded = false;
    if (copyFileIfExists(licenseSrc, path.join(partialDir, "license.json"))) {
      copied.push("license.json");
      licenseIncluded = true;
    }

    const dbBytes = fs.statSync(backupDb).size;
    writeManifest(path.join(partialDir, "BACKUP_MANIFEST.txt"), {
      createdAt: (now instanceof Date ? now : new Date(now)).toISOString(),
      kind: "sqlite-mes-backup",
      dbFile: DB_NAME,
      dbBytes: String(dbBytes),
      integrity: "ok",
      backupMethod: "node:sqlite.backup",
      backupPages: String(pages),
      journalMode: ckpt.mode,
      walDrained: "yes",
      files: copied.join(","),
      licenseJsonIncluded: licenseIncluded ? "yes" : "no",
      licenseNote:
        "license.json is a recovery reference only; machine-bound licensing may require reactivation on replacement hardware",
      migrationBaseline: BASELINE_MIGRATION,
      appliedMigrationCount: String(migrationInfo.appliedNames.length),
      sensitive: "treat entire backup folder as confidential",
    });

    fs.renameSync(partialDir, finalDir);
  } catch (error) {
    closeQuietly(session);
    session = null;
    try {
      if (fs.existsSync(partialDir)) {
        fs.rmSync(partialDir, { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup errors
    }
    const after = listSuccessfulBackups(destinationRoot);
    if (after.length < priorSuccessful.length) {
      fail("Backup failed and prior backups were unexpectedly modified.");
    }
    throw error;
  } finally {
    closeQuietly(session);
  }

  const retentionResult = applyRetention(destinationRoot, retention);
  return {
    backupDir: finalDir,
    priorSuccessfulCount: priorSuccessful.length,
    retentionDeleted: retentionResult.deleted,
  };
}

function preserveLiveFilesForRestore(root, dataDir, dbPath, preRestoreDir) {
  const preserved = [];
  if (fs.existsSync(dbPath) && fs.statSync(dbPath).isFile()) {
    fs.copyFileSync(dbPath, path.join(preRestoreDir, DB_NAME));
    preserved.push(DB_NAME);
  }
  for (const name of COMPANION_NAMES) {
    const p = path.join(dataDir, name);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      fs.copyFileSync(p, path.join(preRestoreDir, name));
      preserved.push(name);
    }
  }
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    const p = path.join(dataDir, `${DB_NAME}${suffix}`);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      fs.copyFileSync(p, path.join(preRestoreDir, `${DB_NAME}${suffix}`));
      preserved.push(`${DB_NAME}${suffix}`);
    }
  }
  const liveLicense = path.join(root, LICENSE_REL);
  if (fs.existsSync(liveLicense) && fs.statSync(liveLicense).isFile()) {
    fs.mkdirSync(path.join(preRestoreDir, "licenses"), { recursive: true });
    fs.copyFileSync(liveLicense, path.join(preRestoreDir, "licenses", "license.json"));
    preserved.push("licenses/license.json");
  }
  return preserved;
}

function rollbackLiveFromPreRestore(root, dataDir, dbPath, preRestoreDir, _preserved) {
  const savedDb = path.join(preRestoreDir, DB_NAME);
  if (fs.existsSync(savedDb)) {
    fs.copyFileSync(savedDb, dbPath);
  }
  for (const name of COMPANION_NAMES) {
    const saved = path.join(preRestoreDir, name);
    const dest = path.join(dataDir, name);
    if (fs.existsSync(saved)) {
      fs.copyFileSync(saved, dest);
    }
  }
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    const saved = path.join(preRestoreDir, `${DB_NAME}${suffix}`);
    const dest = path.join(dataDir, `${DB_NAME}${suffix}`);
    if (fs.existsSync(saved)) {
      fs.copyFileSync(saved, dest);
    } else if (fs.existsSync(dest)) {
      // Original had no such sidecar — remove anything left by a partial restore.
      fs.rmSync(dest, { force: true });
    }
  }
  const savedLic = path.join(preRestoreDir, "licenses", "license.json");
  const liveLicense = path.join(root, LICENSE_REL);
  if (fs.existsSync(savedLic)) {
    fs.mkdirSync(path.join(root, "licenses"), { recursive: true });
    fs.copyFileSync(savedLic, liveLicense);
  }
}

async function restoreMes(options) {
  const {
    installRoot,
    backupDir,
    now = new Date(),
    skipProcessCheck = false,
  } = options;

  const { root, dataDir, dbPath, migrationsDir } = resolveInstallPaths(installRoot);
  const from = path.resolve(backupDir);

  if (!fs.existsSync(from) || !fs.statSync(from).isDirectory()) {
    fail(`Backup folder not found: ${from}`);
  }
  if (/\.partial$/i.test(path.basename(from))) {
    fail("Refusing to restore from an incomplete (.partial) backup folder.");
  }
  const backupDb = path.join(from, DB_NAME);
  if (!fs.existsSync(backupDb)) {
    fail(`Backup is missing ${DB_NAME}: ${backupDb}`);
  }
  if (!fs.existsSync(path.join(from, "BACKUP_MANIFEST.txt"))) {
    fail("Backup is missing BACKUP_MANIFEST.txt (not a verified MES backup).");
  }

  if (!fs.existsSync(dbPath) || !fs.statSync(dbPath).isFile()) {
    fail(`Database not found: ${dbPath}`);
  }

  // --- Safety checks only: no live DB / sidecar mutations yet ---
  assertInstallMesProcessesStopped(root, { skipProcessCheck });
  assertIntegrity(backupDb, "selected backup");
  assertMigrationCompatibility(backupDb, migrationsDir);

  // Exclusive probe WITH sidecars intact. If another process holds the DB, abort
  // without deleting -wal/-shm/-journal or otherwise changing live files.
  let probe = acquireExclusiveSession(dbPath);

  const stampId = stamp(now instanceof Date ? now : new Date(now));
  const preRestoreDir = path.join(dataDir, `pre-restore-${stampId}`);
  let preserved = [];

  try {
    // Copy-out while the exclusive session still holds the live files so -wal/-shm
    // are captured before close (last-connection close may checkpoint/drain WAL).
    fs.mkdirSync(preRestoreDir, { recursive: true });
    preserved = preserveLiveFilesForRestore(root, dataDir, dbPath, preRestoreDir);
  } finally {
    // Windows cannot replace app.sqlite while this process holds it open.
    closeQuietly(probe);
    probe = null;
  }

  assertInstallMesProcessesStopped(root, { skipProcessCheck });

  const liveLicense = path.join(root, LICENSE_REL);

  try {
    // Final process gate immediately before mutating live database files.
    assertInstallMesProcessesStopped(root, { skipProcessCheck });

    fs.copyFileSync(backupDb, dbPath);

    for (const name of COMPANION_NAMES) {
      const src = path.join(from, name);
      const dest = path.join(dataDir, name);
      if (fs.existsSync(src) && fs.statSync(src).isFile()) {
        fs.copyFileSync(src, dest);
      }
    }

    const backupLicense = path.join(from, "license.json");
    if (fs.existsSync(backupLicense) && fs.statSync(backupLicense).isFile()) {
      fs.mkdirSync(path.join(root, "licenses"), { recursive: true });
      fs.copyFileSync(backupLicense, liveLicense);
    }

    // Strip obsolete sidecars only after the replacement main DB is in place.
    for (const suffix of ["-wal", "-shm", "-journal"]) {
      const p = path.join(dataDir, `${DB_NAME}${suffix}`);
      if (fs.existsSync(p)) fs.rmSync(p, { force: true });
    }

    assertIntegrity(dbPath, "restored live database");
    assertMigrationCompatibility(dbPath, migrationsDir);
  } catch (error) {
    try {
      rollbackLiveFromPreRestore(root, dataDir, dbPath, preRestoreDir, preserved);
    } catch (rollbackError) {
      const a = error instanceof Error ? error.message : String(error);
      const b =
        rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
      fail(
        `Restore failed (${a}); rollback also failed (${b}). ` +
          `Manual recovery: copy files from ${preRestoreDir} back over data\\ ` +
          `(app.sqlite and any app.sqlite-wal / -shm / -journal), then restart MES only after verifying.`,
      );
    }
    throw error;
  }

  return { preRestoreDir, preserved };
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const value = argv[i + 1];
      args[key] = value;
      i++;
    } else {
      args._.push(a);
    }
  }
  return args;
}

async function mainAsync(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const cmd = args._[0];
  const skipProcessCheck =
    args["skip-process-check"] === "1" || args["skip-process-check"] === "true";

  try {
    if (cmd === "backup") {
      if (!args.install || !args.dest) {
        fail("Usage: backup --install <MES_ROOT> --dest <EXTERNAL_DIR>");
      }
      const result = await backupMes({
        installRoot: args.install,
        destinationRoot: args.dest,
        retention: args.retention ? Number(args.retention) : DEFAULT_RETENTION,
        skipProcessCheck,
      });
      console.log(`Backup OK: ${result.backupDir}`);
      if (result.retentionDeleted.length) {
        console.log(`Retention removed ${result.retentionDeleted.length} older backup(s).`);
      }
      return 0;
    }

    if (cmd === "restore") {
      if (!args.install || !args.from) {
        fail("Usage: restore --install <MES_ROOT> --from <BACKUP_DIR>");
      }
      const result = await restoreMes({
        installRoot: args.install,
        backupDir: args.from,
        skipProcessCheck,
      });
      console.log(`Restore OK. Previous files kept under: ${result.preRestoreDir}`);
      console.log(
        "If this is a different PC, license reactivation and Pi device reconfiguration may be required.",
      );
      console.log(
        "Do not relaunch MES until you have verified the restore. Windows must release the DB lock before replace; a residual race remains if MES is started mid-restore.",
      );
      console.log(
        "Hard crash mid-restore: do not start MES; copy app.sqlite and any sidecars from the pre-restore folder back over data\\ (see docs\\BACKUP_RESTORE.md).",
      );
      return 0;
    }

    if (cmd === "integrity") {
      if (!args.db) fail("Usage: integrity --db <path>");
      const result = assertIntegrity(args.db, args.db);
      console.log(`integrity_check: ${result.values.join(", ")}`);
      return 0;
    }

    fail(
      "Usage:\n" +
        "  backup --install <MES_ROOT> --dest <EXTERNAL_DIR>\n" +
        "  restore --install <MES_ROOT> --from <BACKUP_DIR>\n" +
        "  integrity --db <path>",
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    return 1;
  }
}

function main(argv = process.argv.slice(2)) {
  return mainAsync(argv);
}

module.exports = {
  BASELINE_MIGRATION,
  DEFAULT_RETENTION,
  COMPANION_NAMES,
  backupMes,
  restoreMes,
  integrityCheck,
  assertIntegrity,
  checkpointAndVerifyWalDrained,
  acquireExclusiveSession,
  assertInstallMesProcessesStopped,
  evaluateInstallProcessRows,
  assertMigrationCompatibility,
  assertDestinationOutsideInstall,
  listSuccessfulBackups,
  applyRetention,
  listPackageMigrationNames,
  readAppliedMigrations,
  resolveInstallPaths,
  normalizePathForCompare,
  pathsEqual,
  backupDatabaseFile,
  preserveLiveFilesForRestore,
  rollbackLiveFromPreRestore,
  main,
  mainAsync,
};

if (require.main === module) {
  mainAsync().then((code) => {
    process.exitCode = code;
  });
}
