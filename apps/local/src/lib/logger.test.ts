import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const logDir = mkdtempSync(path.join(tmpdir(), "mes-log-test-"));
process.env.MES_LOG_DIR = logDir;
process.env.MES_LOG_LEVEL = "DEBUG";
process.env.MES_LOG_MAX_BYTES = "5000000";
process.env.MES_LOG_MAX_FILES = "5";
process.env.MES_APP_VERSION = "test-version";

// Env must be set before loading the logger module.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- sync load after env setup under tsx CJS
const { createLogger, getLogDirectory } = require("./logger") as typeof import("./logger");

function readLog(name: string): string {
  const p = path.join(logDir, name);
  if (!existsSync(p)) return "";
  return readFileSync(p, "utf8");
}

function lastJsonLine(file: string): Record<string, unknown> {
  const lines = readLog(file)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  assert.ok(lines.length > 0, `expected lines in ${file}`);
  return JSON.parse(lines[lines.length - 1]!) as Record<string, unknown>;
}

describe("logger", () => {
  before(() => {
    assert.equal(getLogDirectory(), path.resolve(logDir));
  });

  after(() => {
    try {
      rmSync(logDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures on Windows locks
    }
  });

  it("writes INFO to app.log as JSON", () => {
    const log = createLogger("test.info");
    const marker = `info-marker-${Date.now()}`;
    log.info(marker, { submissionId: "sub-1" });

    const entry = lastJsonLine("app.log");
    assert.equal(entry.level, "INFO");
    assert.equal(entry.module, "test.info");
    assert.equal(entry.message, marker);
    assert.equal(entry.version, "test-version");
    const ctx = entry.context as Record<string, unknown>;
    assert.equal(ctx.submissionId, "sub-1");
    assert.equal(readLog("error.log").includes(marker), false);
  });

  it("mirrors WARN and ERROR to error.log", () => {
    const log = createLogger("test.warn-error");
    const warnMarker = `warn-marker-${Date.now()}`;
    const errMarker = `err-marker-${Date.now()}`;
    log.warn(warnMarker);
    log.error(errMarker);

    assert.ok(readLog("app.log").includes(warnMarker));
    assert.ok(readLog("app.log").includes(errMarker));
    assert.ok(readLog("error.log").includes(warnMarker));
    assert.ok(readLog("error.log").includes(errMarker));
  });

  it("redacts sensitive context keys", () => {
    const log = createLogger("test.redact");
    const marker = `redact-marker-${Date.now()}`;
    log.info(marker, {
      password: "secret-password",
      token: "abc",
      apiKey: "key",
      databaseUrl: "mysql://user:pass@localhost/db",
      connectionString: "file:./data.sqlite",
      nested: { authSecret: "nope" },
    });

    const entry = lastJsonLine("app.log");
    assert.equal(entry.message, marker);
    const ctx = entry.context as Record<string, unknown>;
    assert.equal(ctx.password, "[redacted]");
    assert.equal(ctx.token, "[redacted]");
    assert.equal(ctx.apiKey, "[redacted]");
    assert.equal(ctx.databaseUrl, "[redacted]");
    assert.equal(ctx.connectionString, "[redacted]");
    const nested = ctx.nested as Record<string, unknown>;
    assert.equal(nested.authSecret, "[redacted]");
  });

  it("includes stack for Error in context", () => {
    const log = createLogger("test.stack");
    const marker = `stack-marker-${Date.now()}`;
    const err = new Error("boom-for-stack");
    log.error(marker, { err });

    const entry = lastJsonLine("error.log");
    assert.equal(entry.message, marker);
    const ctx = entry.context as { err: { message: string; stack?: string } };
    assert.equal(ctx.err.message, "boom-for-stack");
    assert.ok(typeof ctx.err.stack === "string" && ctx.err.stack.includes("boom-for-stack"));
  });

  it("suppresses DEBUG when MES_LOG_LEVEL is INFO", () => {
    const prev = process.env.MES_LOG_LEVEL;
    process.env.MES_LOG_LEVEL = "INFO";
    const log = createLogger("test.debug-suppress");
    const marker = `debug-marker-${Date.now()}`;
    log.debug(marker);
    process.env.MES_LOG_LEVEL = prev ?? "DEBUG";

    assert.equal(readLog("app.log").includes(marker), false);
  });

  it("rotates app.log when over max bytes", () => {
    const prevBytes = process.env.MES_LOG_MAX_BYTES;
    process.env.MES_LOG_MAX_BYTES = "1200";
    const log = createLogger("test.rotate");
    const chunk = "x".repeat(400);
    for (let i = 0; i < 8; i++) {
      log.info(`rotate-${i}-${chunk}`);
    }
    process.env.MES_LOG_MAX_BYTES = prevBytes ?? "5000000";

    assert.ok(
      existsSync(path.join(logDir, "app.log.1")),
      "expected app.log.1 after rotation",
    );
  });
});
