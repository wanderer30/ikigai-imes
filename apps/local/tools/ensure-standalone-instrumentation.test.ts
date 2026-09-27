import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  MISSING_INSTRUMENTATION_ERROR,
  builtInstrumentationPath,
  ensureStandaloneInstrumentation,
  standaloneInstrumentationPath,
} from "./ensure-standalone-instrumentation";

describe("ensureStandaloneInstrumentation", () => {
  it("throws when next build omitted the hook (packaged mDNS would never start)", () => {
    const root = mkdtempSync(path.join(tmpdir(), "mes-inst-"));
    try {
      const nextDir = path.join(root, ".next");
      const standaloneDir = path.join(nextDir, "standalone");
      mkdirSync(path.join(nextDir, "server"), { recursive: true });
      mkdirSync(standaloneDir, { recursive: true });
      assert.throws(
        () => ensureStandaloneInstrumentation({ nextDir, standaloneDir }),
        (err: unknown) =>
          err instanceof Error && err.message === MISSING_INSTRUMENTATION_ERROR,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("copies instrumentation.js into standalone/.next/server for startServer require()", () => {
    const root = mkdtempSync(path.join(tmpdir(), "mes-inst-"));
    try {
      const nextDir = path.join(root, ".next");
      const standaloneDir = path.join(nextDir, "standalone");
      mkdirSync(path.join(nextDir, "server"), { recursive: true });
      mkdirSync(standaloneDir, { recursive: true });
      writeFileSync(
        builtInstrumentationPath(nextDir),
        "exports.register = async () => {};\n",
      );

      const result = ensureStandaloneInstrumentation({ nextDir, standaloneDir });
      assert.equal(result.copied, true);
      assert.equal(
        result.dest,
        standaloneInstrumentationPath(standaloneDir),
      );
      assert.match(
        readFileSync(result.dest, "utf8"),
        /exports\.register/,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not overwrite an instrumentation.js already traced into standalone", () => {
    const root = mkdtempSync(path.join(tmpdir(), "mes-inst-"));
    try {
      const nextDir = path.join(root, ".next");
      const standaloneDir = path.join(nextDir, "standalone");
      const destDir = path.join(standaloneDir, ".next", "server");
      mkdirSync(path.join(nextDir, "server"), { recursive: true });
      mkdirSync(destDir, { recursive: true });
      writeFileSync(builtInstrumentationPath(nextDir), "exports.register = 'built';\n");
      writeFileSync(
        standaloneInstrumentationPath(standaloneDir),
        "exports.register = 'standalone';\n",
      );

      const result = ensureStandaloneInstrumentation({ nextDir, standaloneDir });
      assert.equal(result.copied, false);
      assert.equal(
        readFileSync(result.dest, "utf8").includes("standalone"),
        true,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
