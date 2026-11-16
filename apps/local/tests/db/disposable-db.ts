/**
 * Disposable databases for the real-engine tests (`test:db`, `test:db:mysql`).
 *
 * Safety guards, enforced before any connection:
 * - Test URLs are built here, never read from .env files or DATABASE_URL.
 *   A run aborts if a test URL equals any configured app DATABASE_URL.
 * - This module replaces DATABASE_URL in this process with an unreachable
 *   sentinel, so any code path that falls back to the app's `db` fails closed.
 *   Import it before anything that imports `@/lib/db`.
 * - SQLite: a fresh file under os.tmpdir()/mes-db-test-<random>/, deleted afterwards.
 *   The Prisma client is generated into the temp directory from a copy of
 *   prisma-sqlite/schema.prisma, so the dev client in node_modules is untouched.
 * - MySQL (opt-in): a new throwaway `mysql:8.0` container on a random localhost
 *   port with tmpfs storage and no volumes; the database name starts with
 *   `mes_test_`; the container is stopped in `cleanup` and removed by `--rm`.
 */
import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;
process.env.DATABASE_URL = "mysql://db-test-disabled@127.0.0.1:1/db_test_disabled";

export const APP_ROOT = path.resolve(__dirname, "..", "..");
const MIGRATION_UNDER_TEST = "20261001000000_add_submission_idempotency_key";
const TMP_ROOT = fs.realpathSync(os.tmpdir());

/** The SQLite client generated from the same models is used through the app's client type. */
export type AnyPrismaClient = PrismaClient;

export type QueryEvent = { query: string; params: string };

export function onQuery(client: AnyPrismaClient, listener: (event: QueryEvent) => void): void {
  (client as unknown as { $on(event: "query", cb: (event: QueryEvent) => void): void }).$on(
    "query",
    listener,
  );
}

export type Provider = "sqlite" | "mysql";

function randomSuffix(bytes = 6): string {
  return randomBytes(bytes).toString("hex");
}

function readConfiguredUrls(): string[] {
  const urls = new Set<string>();
  if (ORIGINAL_DATABASE_URL) urls.add(ORIGINAL_DATABASE_URL.trim());
  for (const file of [".env", ".env.local"]) {
    const full = path.join(APP_ROOT, file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const match = /^\s*DATABASE_URL\s*=\s*(.*)\s*$/.exec(line);
      if (match) urls.add(match[1]!.replace(/^["']|["']$/g, "").trim());
    }
  }
  return [...urls].filter(Boolean);
}

function normalizeUrl(url: string): string {
  return url.split("?")[0]!.replace(/\\/g, "/").toLowerCase();
}

export function assertNotAppDatabase(testUrl: string): void {
  const test = normalizeUrl(testUrl);
  for (const configured of readConfiguredUrls()) {
    if (normalizeUrl(configured) === test) {
      throw new Error("Refusing to run: the test database URL equals the app's configured DATABASE_URL.");
    }
  }
}

function assertInsideTmp(target: string): void {
  const resolved = path.resolve(target);
  const relative = path.relative(TMP_ROOT, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Refusing to use a path outside the temp directory: ${resolved}`);
  }
  if (!path.basename(resolved).startsWith("mes-db-test-") && !resolved.includes(`${path.sep}mes-db-test-`)) {
    throw new Error(`Refusing to use a temp path without the mes-db-test- prefix: ${resolved}`);
  }
}

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, "mes-db-test-"));
  assertInsideTmp(dir);
  return dir;
}

/** Linear backoff (100ms, 200ms, ... 1s) for brief locks such as an antivirus scan of a closed file. */
function removeTempDir(dir: string, options: { retry?: boolean } = {}): void {
  assertInsideTmp(dir);
  const retry = options.retry ?? true;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: retry ? 10 : 0, retryDelay: 100 });
}

let sessionDirPath: string | null = null;

/**
 * Per-process temp directory for the generated client and the Prisma CLI's working
 * directory. On Windows the query engine library stays locked until this process
 * exits, and the CLI's engine process can hold its working directory for seconds
 * after the CLI returns, so neither may live inside a database directory that
 * `cleanup` deletes. Removed at exit; a later run sweeps it if that fails.
 */
function sessionDir(): string {
  if (sessionDirPath) return sessionDirPath;
  sweepStaleTempDirs();
  const dir = makeTempDir();
  fs.mkdirSync(path.join(dir, "cli"));
  sessionDirPath = dir;
  process.once("exit", () => {
    try {
      // The loaded engine usually keeps this locked until exit; retrying here only stalls the run.
      removeTempDir(dir, { retry: false });
    } catch {
      removeAfterExit(dir);
    }
  });
  return dir;
}

/**
 * The loaded query engine library keeps the session directory locked until this
 * process has exited, so a detached helper waits for the exit and deletes it.
 */
function removeAfterExit(dir: string): void {
  assertInsideTmp(dir);
  const script = [
    "const fs = require('node:fs');",
    "const [dir, pid] = process.argv.slice(1);",
    "const alive = () => { try { process.kill(Number(pid), 0); return true; } catch { return false; } };",
    "const deadline = Date.now() + 60000;",
    "(function tick() {",
    "  if (alive() && Date.now() < deadline) return setTimeout(tick, 200);",
    "  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }",
    "  catch (e) { process.exitCode = 1; }",
    "})();",
  ].join("\n");
  try {
    spawn(process.execPath, ["-e", script, dir, String(process.pid)], {
      cwd: TMP_ROOT,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();
  } catch (error) {
    process.stderr.write(
      `db tests: could not schedule removal of ${dir} (${(error as Error).message}); the next run sweeps it.\n`,
    );
  }
}

/** Working directory for Prisma CLI runs: empty (no .env) and never a database directory. */
function cliWorkDir(): string {
  return path.join(sessionDir(), "cli");
}

/** Disconnect every client, then delete the directory; reports every failure instead of hiding it. */
async function disconnectAndRemove(clients: AnyPrismaClient[], dir: string, extra?: () => void): Promise<void> {
  const errors: unknown[] = [];
  const results = await Promise.allSettled(clients.map((c) => c.$disconnect()));
  for (const result of results) if (result.status === "rejected") errors.push(result.reason);
  for (const step of [extra, () => removeTempDir(dir)]) {
    if (!step) continue;
    try {
      step();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, `Disposable database cleanup failed for ${dir}`);
}

/**
 * Remove `mes-db-test-*` directories left by earlier runs. On Windows the
 * generated client's query engine stays locked until its process exits, so
 * those directories can only be removed by a later run.
 */
function sweepStaleTempDirs(maxAgeMs = 60 * 60 * 1000): void {
  const cutoff = Date.now() - maxAgeMs;
  for (const entry of fs.readdirSync(TMP_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith("mes-db-test-")) continue;
    const dir = path.join(TMP_ROOT, entry.name);
    try {
      if (fs.statSync(dir).mtimeMs < cutoff) removeTempDir(dir);
    } catch {
      // still in use by another run
    }
  }
}

function prismaCli(): string {
  return require.resolve("prisma/build/index.js", { paths: [APP_ROOT] });
}

/** Run the Prisma CLI with an explicit DATABASE_URL and no .env in the working directory. */
export function runPrisma(
  args: string[],
  options: { cwd: string; databaseUrl?: string },
): SpawnSyncReturns<string> {
  const env: NodeJS.ProcessEnv = { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: "1" };
  delete env.DATABASE_URL;
  if (options.databaseUrl) env.DATABASE_URL = options.databaseUrl;
  return spawnSync(process.execPath, [prismaCli(), ...args], {
    cwd: options.cwd,
    env,
    encoding: "utf8",
    timeout: 180_000,
  });
}

function runPrismaOrThrow(args: string[], options: { cwd: string; databaseUrl?: string }): string {
  const result = runPrisma(args, options);
  if (result.status !== 0) {
    throw new Error(
      `prisma ${args.slice(0, 2).join(" ")} failed (exit ${result.status}):\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result.stdout;
}

function sourceSchemaPath(provider: Provider): string {
  return path.join(APP_ROOT, provider === "sqlite" ? "prisma-sqlite" : "prisma", "schema.prisma");
}

function sourceMigrationsDir(provider: Provider): string {
  return path.join(APP_ROOT, provider === "sqlite" ? "prisma-sqlite" : "prisma", "migrations");
}

function writeSchema(dir: string, provider: Provider, clientOutput?: string): string {
  let schema = fs.readFileSync(sourceSchemaPath(provider), "utf8");
  if (clientOutput) {
    const output = clientOutput.replace(/\\/g, "/");
    schema = schema.replace(
      /generator client \{[^}]*\}/,
      `generator client {\n  provider = "prisma-client-js"\n  output   = "${output}"\n}`,
    );
  }
  const target = path.join(dir, "schema.prisma");
  fs.writeFileSync(target, schema);
  return target;
}

/** Copy the provider's migrations into `dir/migrations`, optionally without the migration under test. */
export function copyMigrations(provider: Provider, dir: string, options: { withoutLatest?: boolean } = {}): string {
  const target = path.join(dir, "migrations");
  fs.cpSync(sourceMigrationsDir(provider), target, {
    recursive: true,
    filter: (src) => !(options.withoutLatest && src.includes(MIGRATION_UNDER_TEST)),
  });
  return target;
}

export function addMigrationUnderTest(provider: Provider, dir: string): void {
  fs.cpSync(
    path.join(sourceMigrationsDir(provider), MIGRATION_UNDER_TEST),
    path.join(dir, "migrations", MIGRATION_UNDER_TEST),
    { recursive: true },
  );
}

// ---------------------------------------------------------------------------
// SQLite
// ---------------------------------------------------------------------------

let generatedSqliteClient: { dir: string; module: { PrismaClient: new (options?: unknown) => AnyPrismaClient } } | null =
  null;

function sqliteClientModule() {
  if (generatedSqliteClient) return generatedSqliteClient.module;
  const dir = sessionDir();
  const clientDir = path.join(dir, "client");
  const schemaPath = writeSchema(dir, "sqlite", clientDir);
  runPrismaOrThrow(["generate", "--schema", schemaPath], { cwd: APP_ROOT });
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- client path is only known at runtime
  const loaded = require(clientDir) as { PrismaClient: new (options?: unknown) => AnyPrismaClient };
  generatedSqliteClient = { dir, module: loaded };
  return loaded;
}

export type DisposableDatabase = {
  provider: Provider;
  url: string;
  dir: string;
  schemaPath: string;
  migrationsDir: string;
  /** Default client (created lazily). */
  client: () => AnyPrismaClient;
  /** Extra client with its own connection pool. */
  newClient: (options?: { logQueries?: boolean }) => AnyPrismaClient;
  deploy: () => string;
  /** SQL string for a shadow database used by `migrate diff`. */
  shadowUrl: () => Promise<string>;
  cleanup: () => Promise<void>;
};

export async function createSqliteDatabase(
  options: { withoutLatest?: boolean; deploy?: boolean } = {},
): Promise<DisposableDatabase> {
  const PrismaClient = sqliteClientModule().PrismaClient;
  const dir = makeTempDir();
  const dbFile = path.join(dir, "test.db").replace(/\\/g, "/");
  const url = `file:${dbFile}?connection_limit=4&socket_timeout=20`;
  assertNotAppDatabase(url);

  const schemaPath = writeSchema(dir, "sqlite");
  const migrationsDir = copyMigrations("sqlite", dir, { withoutLatest: options.withoutLatest });
  const clients: AnyPrismaClient[] = [];
  const newClient = (clientOptions: { logQueries?: boolean } = {}) => {
    const client = new PrismaClient({
      datasources: { db: { url } },
      ...(clientOptions.logQueries ? { log: [{ emit: "event", level: "query" }] } : {}),
    });
    clients.push(client);
    return client;
  };
  let defaultClient: AnyPrismaClient | null = null;

  const db: DisposableDatabase = {
    provider: "sqlite",
    url,
    dir,
    schemaPath,
    migrationsDir,
    client: () => (defaultClient ??= newClient()),
    newClient,
    deploy: () =>
      runPrismaOrThrow(["migrate", "deploy", "--schema", schemaPath], { cwd: cliWorkDir(), databaseUrl: url }),
    shadowUrl: async () => `file:${path.join(dir, "shadow.db").replace(/\\/g, "/")}`,
    cleanup: () => disconnectAndRemove(clients, dir),
  };
  if (options.deploy !== false) {
    try {
      db.deploy();
    } catch (error) {
      await disconnectAndRemove(clients, dir).catch((cleanupError: unknown) => {
        throw new AggregateError([error, cleanupError], "Disposable database setup and cleanup failed");
      });
      throw error;
    }
  }
  return db;
}

// ---------------------------------------------------------------------------
// MySQL (opt-in, throwaway container)
// ---------------------------------------------------------------------------

export function dockerAvailable(): boolean {
  const result = spawnSync("docker", ["info"], { stdio: "ignore", timeout: 20_000 });
  return result.status === 0;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function createMysqlDatabase(
  options: { withoutLatest?: boolean; deploy?: boolean } = {},
): Promise<DisposableDatabase> {
  if (!dockerAvailable()) throw new Error("Docker is not available");
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded after the DATABASE_URL sentinel is set
  const { PrismaClient } = require("@prisma/client") as { PrismaClient: new (options?: unknown) => AnyPrismaClient };

  const suffix = randomSuffix();
  const container = `mes-db-test-${suffix}`;
  const database = `mes_test_${suffix}`;
  const password = randomSuffix(16);
  const port = await freePort();
  const url = `mysql://root:${password}@127.0.0.1:${port}/${database}`;
  if (!/^mes_test_[a-z0-9]+$/.test(database)) throw new Error("Unexpected test database name");
  assertNotAppDatabase(url);

  const run = spawnSync(
    "docker",
    [
      "run", "--rm", "-d",
      "--name", container,
      "--tmpfs", "/var/lib/mysql",
      "-p", `127.0.0.1:${port}:3306`,
      "-e", `MYSQL_ROOT_PASSWORD=${password}`,
      "-e", `MYSQL_DATABASE=${database}`,
      "mysql:8.0",
    ],
    { encoding: "utf8", timeout: 600_000 },
  );
  if (run.status !== 0) throw new Error(`docker run failed: ${run.stderr}`);

  const stopContainer = () => {
    spawnSync("docker", ["stop", container], { stdio: "ignore", timeout: 60_000 });
  };

  const dir = makeTempDir();
  const clients: AnyPrismaClient[] = [];
  try {
    const deadline = Date.now() + 180_000;
    for (;;) {
      const ping = spawnSync(
        "docker",
        ["exec", container, "mysqladmin", "ping", "-h", "127.0.0.1", "-uroot", `-p${password}`, "--silent"],
        { stdio: "ignore", timeout: 20_000 },
      );
      if (ping.status === 0) break;
      if (Date.now() > deadline) throw new Error("MySQL container did not become ready");
      await sleep(1_000);
    }

    const schemaPath = writeSchema(dir, "mysql");
    const migrationsDir = copyMigrations("mysql", dir, { withoutLatest: options.withoutLatest });
    const newClient = (clientOptions: { logQueries?: boolean } = {}) => {
      const client = new PrismaClient({
        datasources: { db: { url } },
        ...(clientOptions.logQueries ? { log: [{ emit: "event", level: "query" }] } : {}),
      });
      clients.push(client);
      return client;
    };
    let defaultClient: AnyPrismaClient | null = null;

    const db: DisposableDatabase = {
      provider: "mysql",
      url,
      dir,
      schemaPath,
      migrationsDir,
      client: () => (defaultClient ??= newClient()),
      newClient,
      deploy: () =>
        runPrismaOrThrow(["migrate", "deploy", "--schema", schemaPath], { cwd: cliWorkDir(), databaseUrl: url }),
      shadowUrl: async () => {
        const shadow = `${database}_shadow`;
        await db.client().$executeRawUnsafe(`CREATE DATABASE IF NOT EXISTS \`${shadow}\``);
        return `mysql://root:${password}@127.0.0.1:${port}/${shadow}`;
      },
      cleanup: () => disconnectAndRemove(clients, dir, stopContainer),
    };
    if (options.deploy !== false) db.deploy();
    return db;
  } catch (error) {
    await disconnectAndRemove(clients, dir, stopContainer).catch((cleanupError: unknown) => {
      throw new AggregateError([error, cleanupError], "Disposable database setup and cleanup failed");
    });
    throw error;
  }
}

export async function createDisposableDatabase(
  provider: Provider,
  options: { withoutLatest?: boolean; deploy?: boolean } = {},
): Promise<DisposableDatabase> {
  return provider === "sqlite" ? createSqliteDatabase(options) : createMysqlDatabase(options);
}

/** `migrate diff` from the migrations directory to the schema; exit code 0 means no drift. */
export async function migrationDrift(db: DisposableDatabase): Promise<{ drift: boolean; output: string }> {
  const result = runPrisma(
    [
      "migrate", "diff",
      "--from-migrations", db.migrationsDir,
      "--to-schema-datamodel", db.schemaPath,
      "--shadow-database-url", await db.shadowUrl(),
      "--exit-code",
    ],
    { cwd: cliWorkDir() },
  );
  if (result.status !== 0 && result.status !== 2) {
    throw new Error(`prisma migrate diff failed (exit ${result.status}):\n${result.stdout}\n${result.stderr}`);
  }
  return { drift: result.status === 2, output: result.stdout };
}
