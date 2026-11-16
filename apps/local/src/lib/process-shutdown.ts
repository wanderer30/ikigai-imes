import { createLogger } from "@/lib/logger";

/**
 * Complementary shutdown for the Next.js Node child.
 *
 * Next.js production/standalone already registers SIGTERM/SIGINT handlers that
 * call `http.Server#close()` (stop accepting connections, drain in-flight
 * requests) and then exit — unless `NEXT_MANUAL_SIG_HANDLE` is set. This module
 * must NOT set that env var, must NOT call `process.exit`, and must NOT replace
 * Next's HTTP drain with a custom server.
 *
 * On signal we only stop mDNS and attempt a bounded Prisma disconnect. Next may
 * still exit before disconnect finishes (documented residual race).
 */

export const DEFAULT_PRISMA_DISCONNECT_TIMEOUT_MS = 3_000;

export type ComplementaryShutdownDeps = {
  stopMdns: () => void;
  disconnectDb: () => Promise<void>;
  logInfo?: (message: string, context?: Record<string, unknown>) => void;
  logWarn?: (message: string, context?: Record<string, unknown>) => void;
  disconnectTimeoutMs?: number;
};

export type ComplementaryShutdownInstallerDeps = ComplementaryShutdownDeps & {
  onSignal?: (
    signal: NodeJS.Signals,
    handler: () => void,
  ) => void;
};

let complementaryShutdownStarted = false;
let complementaryHandlersInstalled = false;

/** Test helper — reset module guards between unit tests. */
export function resetComplementaryShutdownStateForTests(): void {
  complementaryShutdownStarted = false;
  complementaryHandlersInstalled = false;
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Idempotent complementary cleanup. Never calls `process.exit`.
 */
export async function runComplementaryShutdown(
  deps: ComplementaryShutdownDeps,
): Promise<void> {
  if (complementaryShutdownStarted) return;
  complementaryShutdownStarted = true;

  const timeoutMs =
    deps.disconnectTimeoutMs ?? DEFAULT_PRISMA_DISCONNECT_TIMEOUT_MS;

  deps.logInfo?.("Complementary shutdown starting", {
    disconnectTimeoutMs: timeoutMs,
  });

  try {
    deps.stopMdns();
  } catch (error) {
    deps.logWarn?.("mDNS stop during complementary shutdown failed", {
      err: error instanceof Error ? error : { message: String(error) },
    });
  }

  try {
    await withTimeout(deps.disconnectDb(), timeoutMs, "Prisma disconnect");
  } catch (error) {
    deps.logWarn?.("Prisma disconnect during complementary shutdown failed", {
      err: error instanceof Error ? error : { message: String(error) },
    });
  }

  deps.logInfo?.("Complementary shutdown finished");
}

/**
 * Register SIGTERM/SIGINT listeners that only run complementary cleanup.
 * Does not enable NEXT_MANUAL_SIG_HANDLE and does not exit the process.
 */
export function installComplementaryShutdownHandlers(
  deps: ComplementaryShutdownInstallerDeps,
): void {
  if (complementaryHandlersInstalled) return;
  complementaryHandlersInstalled = true;

  const onSignal =
    deps.onSignal ??
    ((signal, handler) => {
      process.on(signal, handler);
    });

  const handle = (signal: NodeJS.Signals) => {
    deps.logInfo?.("Received shutdown signal; running complementary cleanup", {
      signal,
    });
    void runComplementaryShutdown(deps);
  };

  onSignal("SIGTERM", () => handle("SIGTERM"));
  onSignal("SIGINT", () => handle("SIGINT"));
}

/**
 * Production wiring from instrumentation: real mDNS + Prisma, shared logger.
 */
export async function installDefaultComplementaryShutdownHandlers(): Promise<void> {
  const log = createLogger("process-shutdown");
  const { stopMesMdnsAdvertise } = await import("@/lib/mdns-advertise");
  const { db } = await import("@/lib/db");
  installComplementaryShutdownHandlers({
    stopMdns: () => {
      stopMesMdnsAdvertise();
    },
    disconnectDb: () => db.$disconnect(),
    logInfo: (message, context) => log.info(message, context),
    logWarn: (message, context) => log.warn(message, context),
  });
}
