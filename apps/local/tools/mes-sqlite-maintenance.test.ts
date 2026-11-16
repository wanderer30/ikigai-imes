/**
 * SQLite backup/restore helper tests — temporary copies only.
 * Never touches live PackVerify or client-package databases.
 *
 * Lock/WAL cases are intended to run under packaged Node 22.20.0
 * (see tools/run-mes-sqlite-maintenance-tests-node-22.20.0.bat).
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";

// node:sqlite typings in the repo's TypeScript lib may lag Node 22.20 features
// (backup() / DatabaseSync options). Load via require for runtime + packaging tsc.
const require = createRequire(import.meta.url);
type SqliteDb = {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    run: (...args: unknown[]) => unknown;
    get: (...args: unknown[]) => unknown;
    all: (...args: unknown[]) => unknown[];
  };
  close: () => void;
};
type SqliteModule = {
  DatabaseSync: new (path: string, options?: { timeout?: number }) => SqliteDb;
  backup: (source: SqliteDb, dest: string) => Promise<number>;
};
const { DatabaseSync, backup } = require("node:sqlite") as SqliteModule;

const maintenance = require("./mes-sqlite-maintenance.cjs") as {
  BASELINE_MIGRATION: string;
  backupMes: (opts: Record<string, unknown>) => Promise<{
    backupDir: string;
    priorSuccessfulCount: number;
    retentionDeleted: string[];
  }>;
  restoreMes: (opts: Record<string, unknown>) => Promise<{
    preRestoreDir: string;
    preserved: string[];
  }>;
  assertDestinationOutsideInstall: (install: string, dest: string) => void;
  assertMigrationCompatibility: (dbPath: string, migrationsDir: string) => {
    packageNames: string[];
    appliedNames: string[];
  };
  evaluateInstallProcessRows: (
    installRoot: string,
    rows: Array<Record<string, unknown>>,
  ) => { safe: boolean; reason: string | null; matches: unknown[] };
  acquireExclusiveSession: (dbPath: string) => SqliteDb;
  checkpointAndVerifyWalDrained: (
    db: SqliteDb,
    dbPath: string,
  ) => { mode: string; checkpoint: unknown; walBytes: number };
  listSuccessfulBackups: (dest: string) => string[];
  applyRetention: (dest: string, keep: number) => { deleted: string[] };
  integrityCheck: (dbPath: string) => { ok: boolean; values: string[] };
  pathsEqual: (a: string, b: string) => boolean;
};

function openDb(dbPath: string): SqliteDb {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA busy_timeout = 0");
  return db;
}

const PACKAGE_MIGRATIONS = [
  "20260706235309_init",
  "20260825000000_department_personnel_audit",
  "20260916090000_add_device_production_count",
  "20260916110000_add_submission_lifecycle",
  "20261001000000_add_submission_idempotency_key",
  "20261015120000_add_category_defect_report",
];

const tmpRoots: string[] = [];

function makeTempRoot(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `mes-backup-test-${label}-`));
  tmpRoots.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpRoots.length) {
    const dir = tmpRoots.pop();
    if (!dir) continue;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

function writeMigrations(migrationsDir: string, names: string[] = PACKAGE_MIGRATIONS) {
  fs.mkdirSync(migrationsDir, { recursive: true });
  for (const name of names) {
    fs.mkdirSync(path.join(migrationsDir, name), { recursive: true });
    fs.writeFileSync(path.join(migrationsDir, name, "migration.sql"), "-- test\n");
  }
}

function createMesDb(
  dbPath: string,
  migrationNames: string[] = PACKAGE_MIGRATIONS.slice(0, 3),
  opts?: { wal?: boolean },
): void {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  try {
    if (opts?.wal) {
      db.exec("PRAGMA journal_mode=WAL;");
    }
    db.exec(`
      CREATE TABLE _prisma_migrations (
        id TEXT PRIMARY KEY NOT NULL,
        checksum TEXT NOT NULL,
        finished_at DATETIME,
        migration_name TEXT NOT NULL,
        logs TEXT,
        rolled_back_at DATETIME,
        started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        applied_steps_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE Dummy (id INTEGER PRIMARY KEY, note TEXT);
    `);
    const insert = db.prepare(
      `INSERT INTO _prisma_migrations
        (id, checksum, finished_at, migration_name, rolled_back_at, applied_steps_count)
       VALUES (?, 'x', CURRENT_TIMESTAMP, ?, NULL, 1)`,
    );
    for (const name of migrationNames) {
      insert.run(name, name);
    }
  } finally {
    db.close();
  }
}

function createFakeInstall(opts?: {
  migrations?: string[];
  applied?: string[];
  companions?: boolean;
  wal?: boolean;
}): { installRoot: string; dbPath: string; migrationsDir: string } {
  const installRoot = makeTempRoot("install");
  const dataDir = path.join(installRoot, "data");
  const migrationsDir = path.join(installRoot, "app", "prisma", "migrations");
  const dbPath = path.join(dataDir, "app.sqlite");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(installRoot, "launcher.exe"), "fake");
  fs.mkdirSync(path.join(installRoot, "node-runtime"), { recursive: true });
  fs.writeFileSync(path.join(installRoot, "node-runtime", "node.exe"), "fake");
  writeMigrations(migrationsDir, opts?.migrations ?? PACKAGE_MIGRATIONS);
  createMesDb(dbPath, opts?.applied ?? PACKAGE_MIGRATIONS.slice(0, 4), {
    wal: opts?.wal,
  });
  if (opts?.companions !== false) {
    fs.writeFileSync(path.join(dataDir, "auth-secret.txt"), "SECRET_VALUE_DO_NOT_LOG");
    fs.writeFileSync(path.join(dataDir, "pi-device-token.txt"), "PI_TOKEN_DO_NOT_LOG");
    fs.writeFileSync(
      path.join(dataDir, "require-password-change"),
      JSON.stringify({ version: 1, usernames: ["admin"] }),
    );
    fs.mkdirSync(path.join(installRoot, "licenses"), { recursive: true });
    fs.writeFileSync(
      path.join(installRoot, "licenses", "license.json"),
      JSON.stringify({ payload: "LICENSE_DO_NOT_LOG", signature: "sig" }),
    );
  }
  return { installRoot, dbPath, migrationsDir };
}

describe("runtime pin check", () => {
  it("records process.versions.node for the test runner", () => {
    // Validation report uses this; packaged tests must run under 22.20.0.
    assert.match(process.versions.node, /^\d+\.\d+\.\d+/);
    console.log(`TEST_RUNNER_NODE=${process.versions.node}`);
  });
});

describe("mes-sqlite-maintenance destination safety", () => {
  it("refuses backup destination inside the install directory", () => {
    const { installRoot } = createFakeInstall();
    assert.throws(
      () =>
        maintenance.assertDestinationOutsideInstall(
          installRoot,
          path.join(installRoot, "backups"),
        ),
      /outside the MES install/i,
    );
  });
});

describe("mes-sqlite-maintenance process matching", () => {
  it("matches only this install launcher/node paths", () => {
    const installRoot = makeTempRoot("proc");
    const launcher = path.join(installRoot, "launcher.exe");
    const node = path.join(installRoot, "node-runtime", "node.exe");
    fs.mkdirSync(path.dirname(node), { recursive: true });
    fs.writeFileSync(launcher, "x");
    fs.writeFileSync(node, "x");

    const unrelated = maintenance.evaluateInstallProcessRows(installRoot, [
      {
        Name: "launcher.exe",
        ProcessId: 1,
        ExecutablePath: "C:\\Other\\MES\\launcher.exe",
      },
      {
        Name: "node.exe",
        ProcessId: 2,
        ExecutablePath: "C:\\Other\\MES\\node-runtime\\node.exe",
      },
    ]);
    assert.equal(unrelated.safe, true);

    const matched = maintenance.evaluateInstallProcessRows(installRoot, [
      { Name: "launcher.exe", ProcessId: 3, ExecutablePath: launcher },
    ]);
    assert.equal(matched.safe, false);
    assert.match(String(matched.reason), /running for this install/i);

    const blank = maintenance.evaluateInstallProcessRows(installRoot, [
      { Name: "node.exe", ProcessId: 4, ExecutablePath: null },
    ]);
    assert.equal(blank.safe, false);
    assert.match(String(blank.reason), /Ambiguous|ExecutablePath/i);
  });

  it("compares Windows paths case-insensitively", () => {
    if (process.platform !== "win32") return;
    const a = "C:\\Temp\\MES\\launcher.exe";
    const b = "c:\\temp\\mes\\launcher.exe";
    assert.equal(maintenance.pathsEqual(a, b), true);
  });
});

describe("mes-sqlite-maintenance migration compatibility", () => {
  it("accepts DB migrations that are a subset of the package", () => {
    const { dbPath, migrationsDir } = createFakeInstall({
      applied: PACKAGE_MIGRATIONS.slice(0, 2),
    });
    const result = maintenance.assertMigrationCompatibility(dbPath, migrationsDir);
    assert.equal(result.appliedNames.length, 2);
    assert.ok(result.appliedNames.includes(maintenance.BASELINE_MIGRATION));
  });

  it("refuses unknown / newer migrations not in the package", () => {
    const { dbPath, migrationsDir } = createFakeInstall({
      applied: [...PACKAGE_MIGRATIONS.slice(0, 2), "20990101000000_future_unknown"],
    });
    assert.throws(
      () => maintenance.assertMigrationCompatibility(dbPath, migrationsDir),
      /unknown or newer migration/i,
    );
  });

  it("refuses missing baseline", () => {
    const { dbPath, migrationsDir } = createFakeInstall({
      applied: ["20260825000000_department_personnel_audit"],
    });
    assert.throws(
      () => maintenance.assertMigrationCompatibility(dbPath, migrationsDir),
      /baseline/i,
    );
  });

  it("refuses unfinished migration rows", () => {
    const root = makeTempRoot("unfinished");
    const dbPath = path.join(root, "app.sqlite");
    const migrationsDir = path.join(root, "migrations");
    writeMigrations(migrationsDir);
    const db = new DatabaseSync(dbPath);
    try {
      db.exec(`
        CREATE TABLE _prisma_migrations (
          id TEXT PRIMARY KEY NOT NULL,
          checksum TEXT NOT NULL,
          finished_at DATETIME,
          migration_name TEXT NOT NULL,
          logs TEXT,
          rolled_back_at DATETIME,
          started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          applied_steps_count INTEGER NOT NULL DEFAULT 0
        );
      `);
      db.prepare(
        `INSERT INTO _prisma_migrations
          (id, checksum, finished_at, migration_name, rolled_back_at, applied_steps_count)
         VALUES ('1', 'x', CURRENT_TIMESTAMP, ?, NULL, 1)`,
      ).run(maintenance.BASELINE_MIGRATION);
      db.prepare(
        `INSERT INTO _prisma_migrations
          (id, checksum, finished_at, migration_name, rolled_back_at, applied_steps_count)
         VALUES ('2', 'x', NULL, ?, NULL, 0)`,
      ).run("20260825000000_department_personnel_audit");
    } finally {
      db.close();
    }
    assert.throws(
      () => maintenance.assertMigrationCompatibility(dbPath, migrationsDir),
      /unfinished/i,
    );
  });
});

describe("mes-sqlite-maintenance exclusive lock (Node sqlite)", () => {
  it("acquires exclusive session; second connection write is blocked; works after release", () => {
    const dir = makeTempRoot("lock");
    const dbPath = path.join(dir, "app.sqlite");
    createMesDb(dbPath, PACKAGE_MIGRATIONS.slice(0, 2), { wal: true });

    const session = maintenance.acquireExclusiveSession(dbPath);
    const contender = openDb(dbPath);
    contender.exec("PRAGMA busy_timeout = 0");
    assert.throws(() => {
      contender.exec("INSERT INTO Dummy(note) VALUES ('should-fail')");
    }, /locked|busy/i);

    // sqlite.backup must NOT be required to run inside BEGIN EXCLUSIVE — that fails on 22.20.0.
    // locking_mode session (what acquireExclusiveSession returns) must allow backup AND block writers.
    const dest = path.join(dir, "out.sqlite");
    // Use sync wait via deasync-less pattern: test file is async below for backupMes;
    // here we prove contention only, and a dedicated async test covers backup under lock.

    session.close();
    contender.close();

    const again = maintenance.acquireExclusiveSession(dbPath);
    again.exec("INSERT INTO Dummy(note) VALUES ('after-release')");
    again.close();
  });

  it("sqlite.backup fails during BEGIN EXCLUSIVE and succeeds under locking_mode=EXCLUSIVE", async () => {
    const dir = makeTempRoot("backup-api-lock");
    const dbPath = path.join(dir, "app.sqlite");
    const destFail = path.join(dir, "fail.sqlite");
    const destOk = path.join(dir, "ok.sqlite");
    createMesDb(dbPath, PACKAGE_MIGRATIONS.slice(0, 2), { wal: true });

    const db = openDb(dbPath);
    db.exec("PRAGMA busy_timeout = 0");
    db.exec("BEGIN EXCLUSIVE");
    await assert.rejects(async () => backup(db, destFail), /./);
    db.exec("COMMIT");

    db.exec("PRAGMA locking_mode = EXCLUSIVE");
    db.exec("BEGIN EXCLUSIVE");
    db.exec("COMMIT");

    const other = openDb(dbPath);
    other.exec("PRAGMA busy_timeout = 0");
    assert.throws(() => {
      other.exec("INSERT INTO Dummy(note) VALUES ('blocked-during-backup')");
    }, /locked|busy/i);

    const pages = await backup(db, destOk);
    assert.ok(pages > 0);
    db.close();
    other.close();
    assert.equal(maintenance.integrityCheck(destOk).ok, true);
  });

  it("checkpoints WAL and refuses non-empty residual WAL", () => {
    const dir = makeTempRoot("ckpt");
    const dbPath = path.join(dir, "app.sqlite");
    createMesDb(dbPath, PACKAGE_MIGRATIONS.slice(0, 2), { wal: true });
    const db = openDb(dbPath);
    db.exec("PRAGMA busy_timeout = 0");
    db.exec("INSERT INTO Dummy(note) VALUES ('wal-row')");
    const walBefore = fs.existsSync(`${dbPath}-wal`) ? fs.statSync(`${dbPath}-wal`).size : 0;
    assert.ok(walBefore > 0, "expected WAL bytes after commit");

    db.exec("PRAGMA locking_mode = EXCLUSIVE");
    db.exec("BEGIN EXCLUSIVE");
    db.exec("COMMIT");
    const result = maintenance.checkpointAndVerifyWalDrained(db, dbPath);
    assert.equal(result.walBytes, 0);
    db.close();
  });
});

describe("mes-sqlite-maintenance backup", () => {
  it("creates an atomic external backup with companions and a redacted manifest", async () => {
    const { installRoot } = createFakeInstall();
    const dest = makeTempRoot("dest");
    const result = await maintenance.backupMes({
      installRoot,
      destinationRoot: dest,
      skipProcessCheck: true,
      now: new Date("2026-03-15T10:30:00"),
    });

    assert.ok(fs.existsSync(path.join(result.backupDir, "app.sqlite")));
    assert.ok(fs.existsSync(path.join(result.backupDir, "auth-secret.txt")));
    assert.ok(fs.existsSync(path.join(result.backupDir, "pi-device-token.txt")));
    assert.ok(fs.existsSync(path.join(result.backupDir, "require-password-change")));
    assert.ok(fs.existsSync(path.join(result.backupDir, "license.json")));
    const manifest = fs.readFileSync(
      path.join(result.backupDir, "BACKUP_MANIFEST.txt"),
      "utf8",
    );
    assert.match(manifest, /integrity=ok/);
    assert.match(manifest, /backupMethod=node:sqlite\.backup/);
    assert.match(manifest, /licenseJsonIncluded=yes/);
    assert.match(manifest, /reactivation/i);
    assert.doesNotMatch(manifest, /SECRET_VALUE_DO_NOT_LOG/);
    assert.doesNotMatch(manifest, /PI_TOKEN_DO_NOT_LOG/);
    assert.doesNotMatch(manifest, /LICENSE_DO_NOT_LOG/);
    assert.equal(maintenance.listSuccessfulBackups(dest).length, 1);
  });

  it("backup with WAL-committed rows includes those rows in the backup artifact", async () => {
    const { installRoot, dbPath } = createFakeInstall({ wal: true });
    // Prove sqlite.backup captures rows that still live in WAL under locking_mode
    // (before TRUNCATE), without falling back to fs.copyFileSync.
    const session = maintenance.acquireExclusiveSession(dbPath);
    session.exec("PRAGMA journal_mode=WAL;");
    session.exec("PRAGMA wal_autocheckpoint=0;");
    session.exec("INSERT INTO Dummy(note) VALUES ('committed-in-wal')");
    const walSize = fs.existsSync(`${dbPath}-wal`) ? fs.statSync(`${dbPath}-wal`).size : 0;
    assert.ok(walSize > 0, "expected non-empty WAL while exclusive session holds the DB");
    const mid = path.join(makeTempRoot("mid-wal"), "mid.sqlite");
    const pages = await backup(session, mid);
    assert.ok(pages > 0);
    session.close();
    const midCheck = new DatabaseSync(mid);
    assert.ok(
      midCheck.prepare("SELECT note FROM Dummy WHERE note = ?").get("committed-in-wal"),
      "sqlite.backup must include WAL-committed row",
    );
    midCheck.close();

    // Full backupMes path (checkpoint + backup API) must also retain the row.
    const dest = makeTempRoot("dest-wal");
    // Re-insert after prior session close may have checkpointed.
    const writer = openDb(dbPath);
    writer.exec("PRAGMA journal_mode=WAL;");
    writer.exec("INSERT INTO Dummy(note) VALUES ('committed-in-wal-2')");
    writer.close();
    const result = await maintenance.backupMes({
      installRoot,
      destinationRoot: dest,
      skipProcessCheck: true,
      now: new Date("2026-03-15T12:00:00"),
    });

    const check = new DatabaseSync(path.join(result.backupDir, "app.sqlite"));
    assert.ok(check.prepare("SELECT note FROM Dummy WHERE note = ?").get("committed-in-wal"));
    assert.ok(check.prepare("SELECT note FROM Dummy WHERE note = ?").get("committed-in-wal-2"));
    check.close();
    assert.equal(fs.existsSync(path.join(result.backupDir, "app.sqlite-wal")), false);
  });

  it("does not destroy a prior successful backup when a later backup fails", async () => {
    const { installRoot, dbPath } = createFakeInstall();
    const dest = makeTempRoot("dest-fail");
    const first = await maintenance.backupMes({
      installRoot,
      destinationRoot: dest,
      skipProcessCheck: true,
      now: new Date("2026-03-15T10:00:00"),
    });
    assert.ok(fs.existsSync(first.backupDir));

    fs.writeFileSync(dbPath, "not-a-sqlite-database");

    await assert.rejects(
      () =>
        maintenance.backupMes({
          installRoot,
          destinationRoot: dest,
          skipProcessCheck: true,
          now: new Date("2026-03-15T11:00:00"),
        }),
      /./,
    );

    assert.ok(fs.existsSync(first.backupDir), "prior successful backup must remain");
    assert.equal(maintenance.listSuccessfulBackups(dest).length, 1);
    const leftovers = fs.readdirSync(dest).filter((n) => n.endsWith(".partial"));
    assert.equal(leftovers.length, 0);
  });

  it("refuses destination inside install during backupMes", async () => {
    const { installRoot } = createFakeInstall();
    await assert.rejects(
      () =>
        maintenance.backupMes({
          installRoot,
          destinationRoot: path.join(installRoot, "nested-backups"),
          skipProcessCheck: true,
        }),
      /outside the MES install/i,
    );
  });

  it("retention never deletes the last verified backup", () => {
    const dest = makeTempRoot("retain");
    for (let i = 0; i < 3; i++) {
      const name = `MES-backup-2026031${i}-120000`;
      const dir = path.join(dest, name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "BACKUP_MANIFEST.txt"), "integrity=ok\n");
      fs.writeFileSync(path.join(dir, "app.sqlite"), "x");
    }
    const result = maintenance.applyRetention(dest, 1);
    assert.equal(result.deleted.length, 2);
    const remaining = maintenance.listSuccessfulBackups(dest);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0], "MES-backup-20260312-120000");
  });
});

describe("mes-sqlite-maintenance restore", () => {
  it("restores DB and companions while preserving pre-restore originals", async () => {
    const { installRoot, dbPath } = createFakeInstall();
    const dest = makeTempRoot("dest-restore");
    const backup = await maintenance.backupMes({
      installRoot,
      destinationRoot: dest,
      skipProcessCheck: true,
      now: new Date("2026-03-16T09:00:00"),
    });

    fs.writeFileSync(path.join(installRoot, "data", "auth-secret.txt"), "CHANGED_SECRET");
    fs.writeFileSync(
      path.join(installRoot, "data", "require-password-change"),
      JSON.stringify({ version: 1, usernames: ["other"] }),
    );

    const restored = await maintenance.restoreMes({
      installRoot,
      backupDir: backup.backupDir,
      skipProcessCheck: true,
      now: new Date("2026-03-16T09:30:00"),
    });

    assert.ok(fs.existsSync(path.join(restored.preRestoreDir, "app.sqlite")));
    assert.equal(
      fs.readFileSync(path.join(installRoot, "data", "auth-secret.txt"), "utf8"),
      "SECRET_VALUE_DO_NOT_LOG",
    );
    assert.equal(
      fs.readFileSync(path.join(installRoot, "data", "require-password-change"), "utf8"),
      JSON.stringify({ version: 1, usernames: ["admin"] }),
    );
    assert.equal(maintenance.integrityCheck(dbPath).ok, true);
  });

  it("busy exclusive holder: restore aborts with no live DB/sidecar changes and no pre-restore", async () => {
    const { installRoot, dbPath } = createFakeInstall({ wal: true });
    const dest = makeTempRoot("dest-busy");
    const backup = await maintenance.backupMes({
      installRoot,
      destinationRoot: dest,
      skipProcessCheck: true,
      now: new Date("2026-03-16T10:00:00"),
    });

    const holder = openDb(dbPath);
    holder.exec("PRAGMA busy_timeout = 0");
    holder.exec("PRAGMA journal_mode=WAL;");
    holder.exec("PRAGMA wal_autocheckpoint=0;");
    holder.exec("INSERT INTO Dummy(note) VALUES ('held-open')");
    holder.exec("BEGIN EXCLUSIVE");
    assert.ok(fs.existsSync(`${dbPath}-wal`), "expected live WAL while holder is open");
    const walBefore = fs.readFileSync(`${dbPath}-wal`);
    const dbBefore = fs.readFileSync(dbPath);
    const dataDir = path.join(installRoot, "data");

    await assert.rejects(
      () =>
        maintenance.restoreMes({
          installRoot,
          backupDir: backup.backupDir,
          skipProcessCheck: true,
          now: new Date("2026-03-16T10:05:00"),
        }),
      /lock|busy|using it/i,
    );

    assert.deepEqual(fs.readFileSync(dbPath), dbBefore);
    assert.ok(fs.existsSync(`${dbPath}-wal`));
    assert.deepEqual(fs.readFileSync(`${dbPath}-wal`), walBefore);
    const pre = fs.readdirSync(dataDir).filter((n) => n.startsWith("pre-restore-"));
    assert.equal(pre.length, 0, "failed exclusive must not create pre-restore or mutate live files");

    holder.exec("COMMIT");
    holder.close();
  });

  it("restore strips existing WAL/SHM sidecars and preserves them under pre-restore", async () => {
    const { installRoot, dbPath } = createFakeInstall({ wal: true });
    const dest = makeTempRoot("dest-sidecar");
    const backup = await maintenance.backupMes({
      installRoot,
      destinationRoot: dest,
      skipProcessCheck: true,
      now: new Date("2026-03-16T10:00:00"),
    });

    // Build a real WAL, snapshot bytes while open, then replant after close so
    // exclusive open during restore still sees sidecars (temp DB only).
    const s = openDb(dbPath);
    s.exec("PRAGMA journal_mode=WAL;");
    s.exec("PRAGMA wal_autocheckpoint=0;");
    s.exec("INSERT INTO Dummy(note) VALUES ('sidecar-row')");
    assert.ok(fs.statSync(`${dbPath}-wal`).size > 0);
    const walSnap = fs.readFileSync(`${dbPath}-wal`);
    const shmSnap = fs.existsSync(`${dbPath}-shm`)
      ? fs.readFileSync(`${dbPath}-shm`)
      : null;
    s.close();
    fs.writeFileSync(`${dbPath}-wal`, walSnap);
    if (shmSnap) fs.writeFileSync(`${dbPath}-shm`, shmSnap);

    const restored = await maintenance.restoreMes({
      installRoot,
      backupDir: backup.backupDir,
      skipProcessCheck: true,
      now: new Date("2026-03-16T10:30:00"),
    });

    assert.ok(restored.preserved.includes("app.sqlite-wal"));
    assert.ok(fs.existsSync(path.join(restored.preRestoreDir, "app.sqlite-wal")));
    assert.equal(fs.existsSync(`${dbPath}-wal`), false);
    assert.equal(fs.existsSync(`${dbPath}-shm`), false);
  });

  it("rolls back live DB and sidecars when restore fails after overwrite begins", async () => {
    const { installRoot, dbPath } = createFakeInstall({ wal: true });
    const dest = makeTempRoot("dest-rollback");
    const backup = await maintenance.backupMes({
      installRoot,
      destinationRoot: dest,
      skipProcessCheck: true,
      now: new Date("2026-03-17T09:00:00"),
    });

    const s = openDb(dbPath);
    s.exec("PRAGMA journal_mode=WAL;");
    s.exec("PRAGMA wal_autocheckpoint=0;");
    s.exec("INSERT INTO Dummy(note) VALUES ('rollback-wal')");
    const walSnap = fs.readFileSync(`${dbPath}-wal`);
    const shmSnap = fs.existsSync(`${dbPath}-shm`)
      ? fs.readFileSync(`${dbPath}-shm`)
      : null;
    s.close();
    fs.writeFileSync(`${dbPath}-wal`, walSnap);
    if (shmSnap) fs.writeFileSync(`${dbPath}-shm`, shmSnap);

    const originalDb = fs.readFileSync(dbPath);
    const originalWal = fs.readFileSync(`${dbPath}-wal`);
    const blocker = path.join(installRoot, "data", "pi-device-token.txt");
    fs.rmSync(blocker, { force: true, recursive: true });
    fs.mkdirSync(blocker, { recursive: true });

    await assert.rejects(
      () =>
        maintenance.restoreMes({
          installRoot,
          backupDir: backup.backupDir,
          skipProcessCheck: true,
          now: new Date("2026-03-17T09:30:00"),
        }),
      /./,
    );

    assert.deepEqual(fs.readFileSync(dbPath), originalDb);
    assert.ok(fs.existsSync(`${dbPath}-wal`));
    assert.deepEqual(fs.readFileSync(`${dbPath}-wal`), originalWal);
  });

  it("refuses incomplete .partial backup folders", async () => {
    const { installRoot } = createFakeInstall();
    const dest = makeTempRoot("partial");
    const partial = path.join(dest, "MES-backup-20260318-100000.partial");
    fs.mkdirSync(partial, { recursive: true });
    fs.copyFileSync(
      path.join(installRoot, "data", "app.sqlite"),
      path.join(partial, "app.sqlite"),
    );
    fs.writeFileSync(path.join(partial, "BACKUP_MANIFEST.txt"), "integrity=ok\n");

    await assert.rejects(
      () =>
        maintenance.restoreMes({
          installRoot,
          backupDir: partial,
          skipProcessCheck: true,
        }),
      /\.partial/i,
    );
  });

  it("refuses restore when backup migrations are unknown to the package", async () => {
    const { installRoot } = createFakeInstall();
    const dest = makeTempRoot("dest-newer");
    const backup = await maintenance.backupMes({
      installRoot,
      destinationRoot: dest,
      skipProcessCheck: true,
      now: new Date("2026-03-19T09:00:00"),
    });

    const migrationsDir = path.join(installRoot, "app", "prisma", "migrations");
    fs.rmSync(path.join(migrationsDir, "20261015120000_add_category_defect_report"), {
      recursive: true,
      force: true,
    });
    const backupDb = path.join(backup.backupDir, "app.sqlite");
    const db = new DatabaseSync(backupDb);
    try {
      db.prepare(
        `INSERT INTO _prisma_migrations
          (id, checksum, finished_at, migration_name, rolled_back_at, applied_steps_count)
         VALUES ('future', 'x', CURRENT_TIMESTAMP, '20990101000000_future', NULL, 1)`,
      ).run();
    } finally {
      db.close();
    }

    await assert.rejects(
      () =>
        maintenance.restoreMes({
          installRoot,
          backupDir: backup.backupDir,
          skipProcessCheck: true,
        }),
      /unknown or newer migration/i,
    );
  });
});
