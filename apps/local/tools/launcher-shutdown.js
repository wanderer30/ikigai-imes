/**
 * Async graceful shutdown for the packaged launcher's Next.js child.
 *
 * Flow: SIGTERM the child → wait for `exit` → on timeout, Windows
 * `taskkill /PID /T /F` (or SIGKILL elsewhere). Never blocks the event loop
 * with a sync wait, and never schedules kill work only inside `process.on("exit")`.
 */

const { spawnSync } = require("node:child_process");

const DEFAULT_GRACEFUL_TIMEOUT_MS = 8_000;

/**
 * Force-kill a process tree. Synchronous spawnSync is OK here — it is the
 * kill syscall itself, not a poll-wait for the child to exit.
 */
function forceKillProcessTree(pid, log = () => {}) {
  if (pid == null || !Number.isFinite(Number(pid))) {
    log("WARN", "Force-kill skipped: missing child pid");
    return { attempted: false, ok: false };
  }
  const pidStr = String(pid);
  if (process.platform === "win32") {
    const result = spawnSync(
      "taskkill",
      ["/PID", pidStr, "/T", "/F"],
      { windowsHide: true, encoding: "utf8" },
    );
    const ok = result.status === 0;
    if (!ok) {
      log(
        "WARN",
        `taskkill /T /F pid=${pidStr} failed (status=${result.status}): ${String(result.stderr || result.stdout || "").trim() || "no output"}`,
      );
    } else {
      log("INFO", `Force-killed process tree pid=${pidStr}`);
    }
    return { attempted: true, ok };
  }

  try {
    process.kill(pid, "SIGKILL");
    log("INFO", `Sent SIGKILL to pid=${pidStr}`);
    return { attempted: true, ok: true };
  } catch (err) {
    log(
      "WARN",
      `SIGKILL pid=${pidStr} failed: ${err instanceof Error ? err.message : String(err)}`,
    );
    return { attempted: true, ok: false };
  }
}

function childHasExited(child) {
  return child.exitCode != null || child.signalCode != null;
}

/**
 * Attach shutdown coordination to a spawned child.
 *
 * @param {{
 *   child: {
 *     pid?: number | null,
 *     exitCode?: number | null,
 *     signalCode?: NodeJS.Signals | null,
 *     once: (event: "exit", listener: (code: number | null, signal: NodeJS.Signals | null) => void) => unknown,
 *     kill?: (signal?: NodeJS.Signals | number) => boolean,
 *   },
 *   log?: (level: string, message: string) => void,
 *   gracefulTimeoutMs?: number,
 *   forceKill?: (pid: number | undefined | null, log?: (level: string, message: string) => void) => { attempted: boolean, ok: boolean },
 *   sendTermSignal?: (target: { kill?: (signal?: NodeJS.Signals | number) => boolean }) => boolean | void,
 *   setTimer?: (fn: () => void, ms: number) => unknown,
 *   clearTimer?: (handle: unknown) => void,
 *   exitProcess?: (code: number) => void,
 * }} options
 * @returns {{ beginShutdown: (reason: string) => void, isShuttingDown: () => boolean }}
 */
function attachChildShutdown(options) {
  const {
    child,
    log = () => {},
    gracefulTimeoutMs = DEFAULT_GRACEFUL_TIMEOUT_MS,
    forceKill = forceKillProcessTree,
    sendTermSignal = (target) => target.kill("SIGTERM"),
    setTimer = setTimeout,
    clearTimer = clearTimeout,
    exitProcess = (code) => process.exit(code),
  } = options;

  let shuttingDown = false;
  let exitHandled = false;
  let forceTimer = null;

  function clearForceTimer() {
    if (forceTimer != null) {
      clearTimer(forceTimer);
      forceTimer = null;
    }
  }

  function finishFromChildExit(code, signal) {
    if (exitHandled) return;
    exitHandled = true;
    clearForceTimer();
    const exitCode =
      typeof code === "number" ? code : signal ? 1 : 0;
    log(
      "INFO",
      `Server process exited with code ${exitCode}${signal ? ` (signal ${signal})` : ""}`,
    );
    exitProcess(exitCode);
  }

  child.once("exit", (code, signal) => {
    finishFromChildExit(code, signal);
  });

  // Race: child may have exited before the listener was attached.
  if (childHasExited(child)) {
    finishFromChildExit(child.exitCode, child.signalCode);
  }

  function beginShutdown(reason) {
    if (shuttingDown) {
      log(
        "INFO",
        `Shutdown already in progress; ignoring duplicate signal (${reason})`,
      );
      return;
    }
    shuttingDown = true;
    log("INFO", `Shutting down application server (${reason})...`);

    if (exitHandled || childHasExited(child)) {
      finishFromChildExit(child.exitCode, child.signalCode);
      return;
    }

    let signaled = false;
    try {
      signaled = sendTermSignal(child) !== false;
    } catch (err) {
      log(
        "WARN",
        `Failed to signal child: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (!signaled && childHasExited(child)) {
      finishFromChildExit(child.exitCode, child.signalCode);
      return;
    }

    if (!signaled && !child.pid) {
      log("WARN", "Child has no pid after failed SIGTERM; exiting launcher");
      finishFromChildExit(1, null);
      return;
    }

    forceTimer = setTimer(() => {
      forceTimer = null;
      if (exitHandled || childHasExited(child)) {
        finishFromChildExit(child.exitCode, child.signalCode);
        return;
      }
      log(
        "WARN",
        `Graceful shutdown timed out after ${gracefulTimeoutMs}ms; force-killing child process tree`,
      );
      forceKill(child.pid, log);
      // Do not exitProcess here — wait for the child's `exit` event (or a
      // short secondary timeout if the OS never delivers it).
      forceTimer = setTimer(() => {
        forceTimer = null;
        if (exitHandled) return;
        log(
          "WARN",
          "Child did not emit exit after force-kill; exiting launcher anyway",
        );
        finishFromChildExit(1, null);
      }, 2_000);
    }, gracefulTimeoutMs);
  }

  return {
    beginShutdown,
    isShuttingDown: () => shuttingDown,
  };
}

/**
 * Register SIGINT/SIGTERM on the launcher process (idempotent per controller).
 *
 * @param {(reason: string) => void} beginShutdown
 * @param {(signal: string, handler: () => void) => unknown} [onSignal]
 */
function installLauncherSignalHandlers(beginShutdown, onSignal = process.on.bind(process)) {
  const wrap = (signal) => {
    onSignal(signal, () => {
      beginShutdown(signal);
    });
  };
  wrap("SIGINT");
  wrap("SIGTERM");
}

module.exports = {
  DEFAULT_GRACEFUL_TIMEOUT_MS,
  forceKillProcessTree,
  attachChildShutdown,
  installLauncherSignalHandlers,
  childHasExited,
};
