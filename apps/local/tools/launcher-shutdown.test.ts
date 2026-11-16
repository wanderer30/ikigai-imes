import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";

// Dependency-free CJS module used by launcher.js / pkg.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- mirrors launcher require
const shutdown = require("./launcher-shutdown") as typeof import("./launcher-shutdown");

type MockChild = EventEmitter & {
  pid: number | undefined;
  exitCode: number | null;
  signalCode: NodeJS.Signals | null;
  kill: (signal?: NodeJS.Signals | number) => boolean;
};

function createMockChild(pid = 4242): MockChild {
  const child = new EventEmitter() as MockChild;
  child.pid = pid;
  child.exitCode = null;
  child.signalCode = null;
  child.kill = () => true;
  return child;
}

describe("attachChildShutdown", () => {
  it("clears the force-kill timeout when the child exits after SIGTERM", async () => {
    const child = createMockChild();
    const logs: string[] = [];
    const forceKillCalls: number[] = [];
    let exitCode: number | undefined;
    const timers: Array<{ id: number; fn: () => void; ms: number }> = [];
    let nextId = 1;

    child.kill = () => {
      logs.push("sigterm");
      return true;
    };

    const { beginShutdown } = shutdown.attachChildShutdown({
      child,
      log: (_level, message) => {
        logs.push(message);
      },
      gracefulTimeoutMs: 50,
      forceKill: (pid) => {
        forceKillCalls.push(pid as number);
        return { attempted: true, ok: true };
      },
      setTimer: (fn, ms) => {
        const id = nextId++;
        timers.push({ id, fn: fn as () => void, ms: Number(ms) });
        return id as unknown as NodeJS.Timeout;
      },
      clearTimer: (handle) => {
        const id = handle as unknown as number;
        const idx = timers.findIndex((t) => t.id === id);
        if (idx >= 0) timers.splice(idx, 1);
      },
      exitProcess: (code) => {
        exitCode = code;
      },
    });

    beginShutdown("SIGINT");
    assert.ok(logs.some((l) => l.includes("sigterm") || l === "sigterm"));
    assert.equal(timers.length, 1);

    child.exitCode = 0;
    child.emit("exit", 0, null);

    assert.equal(exitCode, 0);
    assert.equal(timers.length, 0);
    assert.deepEqual(forceKillCalls, []);
  });

  it("force-kills after the graceful timeout when the child does not exit", () => {
    const child = createMockChild(9991);
    const forceKillCalls: number[] = [];
    const timers: Array<{ id: number; fn: () => void }> = [];
    let nextId = 1;
    let exitCode: number | undefined;

    const { beginShutdown } = shutdown.attachChildShutdown({
      child,
      log: () => {},
      gracefulTimeoutMs: 10,
      forceKill: (pid) => {
        forceKillCalls.push(pid as number);
        return { attempted: true, ok: true };
      },
      setTimer: (fn) => {
        const id = nextId++;
        timers.push({ id, fn: fn as () => void });
        return id as unknown as NodeJS.Timeout;
      },
      clearTimer: (handle) => {
        const id = handle as unknown as number;
        const idx = timers.findIndex((t) => t.id === id);
        if (idx >= 0) timers.splice(idx, 1);
      },
      exitProcess: (code) => {
        exitCode = code;
      },
    });

    beginShutdown("SIGTERM");
    assert.equal(timers.length, 1);
    // Fire graceful timeout → force kill
    timers[0]!.fn();
    assert.deepEqual(forceKillCalls, [9991]);
    assert.equal(exitCode, undefined);

    // Child finally exits after force-kill
    child.exitCode = 1;
    child.emit("exit", 1, null);
    assert.equal(exitCode, 1);
  });

  it("ignores duplicate shutdown signals", () => {
    const child = createMockChild();
    let termCount = 0;
    const messages: string[] = [];

    child.kill = () => {
      termCount += 1;
      return true;
    };

    const { beginShutdown, isShuttingDown } = shutdown.attachChildShutdown({
      child,
      log: (_level, message) => {
        messages.push(message);
      },
      gracefulTimeoutMs: 60_000,
      setTimer: () => 1 as unknown as NodeJS.Timeout,
      clearTimer: () => {},
      exitProcess: () => {},
    });

    beginShutdown("SIGINT");
    beginShutdown("SIGTERM");
    beginShutdown("SIGINT");

    assert.equal(termCount, 1);
    assert.equal(isShuttingDown(), true);
    assert.ok(
      messages.some((m) => m.includes("already in progress")),
      messages.join(" | "),
    );
  });

  it("handles an already-exited child without signaling or force-kill", () => {
    const child = createMockChild();
    child.exitCode = 0;
    let termCount = 0;
    const forceKillCalls: number[] = [];
    let exitCode: number | undefined;

    child.kill = () => {
      termCount += 1;
      return true;
    };

    const { beginShutdown } = shutdown.attachChildShutdown({
      child,
      log: () => {},
      forceKill: (pid) => {
        forceKillCalls.push(pid as number);
        return { attempted: true, ok: true };
      },
      setTimer: () => 1 as unknown as NodeJS.Timeout,
      clearTimer: () => {},
      exitProcess: (code) => {
        exitCode = code;
      },
    });

    // attachChildShutdown finishes immediately when child already exited
    assert.equal(exitCode, 0);

    beginShutdown("SIGINT");
    assert.equal(termCount, 0);
    assert.deepEqual(forceKillCalls, []);
    assert.equal(exitCode, 0);
  });

  it("handles failed SIGTERM when the child is already gone", () => {
    const child = createMockChild();
    let exitCode: number | undefined;
    const forceKillCalls: number[] = [];

    child.kill = () => {
      child.exitCode = 0;
      return false;
    };

    const { beginShutdown } = shutdown.attachChildShutdown({
      child,
      log: () => {},
      forceKill: (pid) => {
        forceKillCalls.push(pid as number);
        return { attempted: true, ok: true };
      },
      setTimer: () => 1 as unknown as NodeJS.Timeout,
      clearTimer: () => {},
      exitProcess: (code) => {
        exitCode = code;
      },
    });

    beginShutdown("SIGTERM");
    assert.equal(exitCode, 0);
    assert.deepEqual(forceKillCalls, []);
  });
});

describe("installLauncherSignalHandlers", () => {
  it("registers SIGINT and SIGTERM once each", () => {
    const signals: string[] = [];
    const handlers: Array<() => void> = [];
    let calls = 0;
    const beginShutdown = () => {
      calls += 1;
    };

    shutdown.installLauncherSignalHandlers(beginShutdown, (signal, handler) => {
      signals.push(signal);
      handlers.push(handler as () => void);
    });

    assert.deepEqual(signals, ["SIGINT", "SIGTERM"]);
    handlers[0]!();
    handlers[1]!();
    assert.equal(calls, 2);
  });
});

describe("launcher.js wiring", () => {
  it("uses attachChildShutdown and does not sync-wait for the child", () => {
    const fs = require("node:fs") as typeof import("node:fs");
    const path = require("node:path") as typeof import("node:path");
    const source = fs.readFileSync(
      path.join(__dirname, "launcher.js"),
      "utf8",
    );
    assert.match(source, /attachChildShutdown/);
    assert.match(source, /installLauncherSignalHandlers/);
    assert.doesNotMatch(source, /while\s*\(.*Date\.now/);
    assert.doesNotMatch(source, /process\.on\(\s*["']exit["']/);
  });
});
