import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, beforeEach } from "node:test";
import {
  installComplementaryShutdownHandlers,
  resetComplementaryShutdownStateForTests,
  runComplementaryShutdown,
} from "./process-shutdown";

describe("process-shutdown complementary cleanup", () => {
  beforeEach(() => {
    resetComplementaryShutdownStateForTests();
  });

  it("stops mDNS and disconnects Prisma without exiting the process", async () => {
    const calls: string[] = [];
    let exitCalled = false;
    const originalExit = process.exit;
    // Guard against accidental exit during the test.
    (process as { exit: typeof process.exit }).exit = ((code?: number) => {
      exitCalled = true;
      calls.push(`exit:${code ?? ""}`);
      return undefined as never;
    }) as typeof process.exit;

    try {
      await runComplementaryShutdown({
        stopMdns: () => {
          calls.push("mdns");
        },
        disconnectDb: async () => {
          calls.push("db");
        },
      });
      assert.deepEqual(calls, ["mdns", "db"]);
      assert.equal(exitCalled, false);
    } finally {
      process.exit = originalExit;
    }
  });

  it("is idempotent across repeated invocations", async () => {
    let mdns = 0;
    let db = 0;
    const deps = {
      stopMdns: () => {
        mdns += 1;
      },
      disconnectDb: async () => {
        db += 1;
      },
    };
    await runComplementaryShutdown(deps);
    await runComplementaryShutdown(deps);
    assert.equal(mdns, 1);
    assert.equal(db, 1);
  });

  it("continues when mDNS stop throws and still attempts disconnect", async () => {
    const calls: string[] = [];
    await runComplementaryShutdown({
      stopMdns: () => {
        calls.push("mdns");
        throw new Error("mdns boom");
      },
      disconnectDb: async () => {
        calls.push("db");
      },
      logWarn: () => {
        calls.push("warn");
      },
    });
    assert.deepEqual(calls, ["mdns", "warn", "db"]);
  });

  it("bounds Prisma disconnect with a timeout and does not exit", async () => {
    const warnings: string[] = [];
    let exitCalled = false;
    const originalExit = process.exit;
    (process as { exit: typeof process.exit }).exit = (() => {
      exitCalled = true;
      return undefined as never;
    }) as typeof process.exit;

    try {
      await runComplementaryShutdown({
        stopMdns: () => {},
        disconnectDb: () =>
          new Promise(() => {
            /* never resolves */
          }),
        disconnectTimeoutMs: 20,
        logWarn: (message) => {
          warnings.push(message);
        },
      });
      assert.equal(exitCalled, false);
      assert.ok(
        warnings.some((m) => m.includes("Prisma disconnect")),
        `expected prisma timeout warning, got ${JSON.stringify(warnings)}`,
      );
    } finally {
      process.exit = originalExit;
    }
  });

  it("registers SIGTERM and SIGINT handlers that trigger complementary cleanup once", async () => {
    const signals: NodeJS.Signals[] = [];
    const handlers: Array<() => void> = [];
    let mdns = 0;

    installComplementaryShutdownHandlers({
      stopMdns: () => {
        mdns += 1;
      },
      disconnectDb: async () => {},
      onSignal: (signal, handler) => {
        signals.push(signal);
        handlers.push(handler);
      },
    });

    assert.deepEqual(signals, ["SIGTERM", "SIGINT"]);
    assert.equal(handlers.length, 2);

    handlers[0]!();
    handlers[1]!();
    // Allow void runComplementaryShutdown microtasks to settle.
    await new Promise((r) => setImmediate(r));
    assert.equal(mdns, 1);
  });

  it("does not set NEXT_MANUAL_SIG_HANDLE", () => {
    delete process.env.NEXT_MANUAL_SIG_HANDLE;
    installComplementaryShutdownHandlers({
      stopMdns: () => {},
      disconnectDb: async () => {},
      onSignal: () => {},
    });
    assert.equal(process.env.NEXT_MANUAL_SIG_HANDLE, undefined);
  });
});

describe("installProcessErrorHandlers signal hygiene", () => {
  it("does not register SIGTERM or SIGINT listeners", async () => {
    const beforeTerm = process.listenerCount("SIGTERM");
    const beforeInt = process.listenerCount("SIGINT");
    const { installProcessErrorHandlers } = await import("./logger");
    installProcessErrorHandlers();
    assert.equal(process.listenerCount("SIGTERM"), beforeTerm);
    assert.equal(process.listenerCount("SIGINT"), beforeInt);
  });
});

describe("instrumentation shutdown wiring", () => {
  it("installs complementary shutdown and does not assign NEXT_MANUAL_SIG_HANDLE", () => {
    const instrumentation = readFileSync(
      path.join(__dirname, "..", "instrumentation.ts"),
      "utf8",
    );
    const shutdown = readFileSync(
      path.join(__dirname, "process-shutdown.ts"),
      "utf8",
    );
    assert.match(instrumentation, /installDefaultComplementaryShutdownHandlers/);
    // Comments may mention the flag; code must not assign/enable it.
    assert.doesNotMatch(
      instrumentation,
      /NEXT_MANUAL_SIG_HANDLE\s*=/,
    );
    assert.doesNotMatch(shutdown, /NEXT_MANUAL_SIG_HANDLE\s*=/);
    assert.doesNotMatch(shutdown, /process\.exit\s*\(/);
  });
});
