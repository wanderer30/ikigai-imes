import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { hostname } from "node:os";
import path from "node:path";

export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";

export type LogContext = Record<string, unknown>;

const LEVEL_ORDER: Record<LogLevel, number> = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
};

const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|credential|api[_-]?key|private[_-]?key|database.?url|connection.?string|auth.?secret/i;

function resolveLogDir(): string {
  if (process.env.MES_LOG_DIR?.trim()) {
    return path.resolve(process.env.MES_LOG_DIR.trim());
  }
  // Client package: launcher sets MES_DATA_DIR to <install>/data → logs sit beside it.
  if (process.env.MES_DATA_DIR?.trim()) {
    return path.join(path.resolve(process.env.MES_DATA_DIR.trim()), "..", "logs");
  }
  // Dev / next start from apps/local
  return path.join(process.cwd(), "logs");
}

function resolveMinLevel(): LogLevel {
  const raw = (process.env.MES_LOG_LEVEL ?? "INFO").toUpperCase();
  if (raw === "DEBUG" || raw === "INFO" || raw === "WARN" || raw === "ERROR") {
    return raw;
  }
  return "INFO";
}

function maxBytes(): number {
  const n = Number(process.env.MES_LOG_MAX_BYTES ?? 5_000_000);
  return Number.isFinite(n) && n >= 1_000 ? Math.floor(n) : 5_000_000;
}

function maxFiles(): number {
  const n = Number(process.env.MES_LOG_MAX_FILES ?? 5);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 5;
}

function appVersion(): string {
  return process.env.MES_APP_VERSION ?? process.env.npm_package_version ?? "0.1.0";
}

function redactValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY.test(key)) return "[redacted]";
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactValue(k, v);
    }
    return out;
  }
  return value;
}

function redactContext(ctx?: LogContext): LogContext | undefined {
  if (!ctx) return undefined;
  const out: LogContext = {};
  for (const [k, v] of Object.entries(ctx)) {
    out[k] = redactValue(k, v);
  }
  return out;
}

function rotateIfNeeded(filePath: string): void {
  try {
    if (!existsSync(filePath)) return;
    if (statSync(filePath).size < maxBytes()) return;

    const keep = maxFiles();
    const oldest = `${filePath}.${keep}`;
    if (existsSync(oldest)) {
      try {
        unlinkSync(oldest);
      } catch {
        // ignore
      }
    }
    for (let i = keep - 1; i >= 1; i--) {
      const src = `${filePath}.${i}`;
      const dest = `${filePath}.${i + 1}`;
      if (existsSync(src)) {
        try {
          renameSync(src, dest);
        } catch {
          // ignore
        }
      }
    }
    try {
      renameSync(filePath, `${filePath}.1`);
    } catch {
      // ignore
    }
  } catch {
    // Rotation must never break the app
  }
}

let ensuredDir: string | null = null;

function ensureLogDir(dir: string): void {
  if (ensuredDir === dir) return;
  try {
    mkdirSync(dir, { recursive: true });
    ensuredDir = dir;
  } catch {
    // Fall back to console-only if disk is unavailable
  }
}

function writeLine(level: LogLevel, line: string): void {
  const dir = resolveLogDir();
  ensureLogDir(dir);
  if (ensuredDir !== dir) {
    // Disk unavailable
    return;
  }

  const appPath = path.join(dir, "app.log");
  rotateIfNeeded(appPath);
  try {
    appendFileSync(appPath, line, "utf8");
  } catch {
    // ignore
  }

  if (level === "ERROR" || level === "WARN") {
    const errPath = path.join(dir, "error.log");
    rotateIfNeeded(errPath);
    try {
      appendFileSync(errPath, line, "utf8");
    } catch {
      // ignore
    }
  }
}

function emit(
  level: LogLevel,
  moduleName: string,
  message: string,
  context?: LogContext,
): void {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[resolveMinLevel()]) return;

  const safeCtx = redactContext(context);
  const entry = {
    ts: new Date().toISOString(),
    level,
    module: moduleName,
    message,
    env: process.env.NODE_ENV ?? "unknown",
    version: appVersion(),
    host: hostname(),
    ...(safeCtx ? { context: safeCtx } : {}),
  };

  const line = `${JSON.stringify(entry)}\n`;

  // Always mirror to console for launcher stdio:inherit visibility
  if (level === "ERROR") console.error(line.trimEnd());
  else if (level === "WARN") console.warn(line.trimEnd());
  else console.log(line.trimEnd());

  if (typeof process !== "undefined" && process.versions?.node) {
    writeLine(level, line);
  }
}

export type Logger = {
  debug: (message: string, context?: LogContext) => void;
  info: (message: string, context?: LogContext) => void;
  warn: (message: string, context?: LogContext) => void;
  error: (message: string, context?: LogContext) => void;
};

export function createLogger(moduleName: string): Logger {
  return {
    debug: (message, context) => emit("DEBUG", moduleName, message, context),
    info: (message, context) => emit("INFO", moduleName, message, context),
    warn: (message, context) => emit("WARN", moduleName, message, context),
    error: (message, context) => emit("ERROR", moduleName, message, context),
  };
}

/** Resolve where logs are written (for docs / support). */
export function getLogDirectory(): string {
  return resolveLogDir();
}

let processHandlersInstalled = false;

/**
 * Install once at process start (instrumentation).
 * Logs uncaught errors only — does NOT register SIGINT/SIGTERM.
 * Signal cleanup lives in `process-shutdown.ts` so Next.js can keep its
 * built-in HTTP `server.close()` drain (do not set NEXT_MANUAL_SIG_HANDLE).
 */
export function installProcessErrorHandlers(): void {
  if (processHandlersInstalled) return;
  processHandlersInstalled = true;
  const log = createLogger("process");

  process.on("uncaughtException", (err) => {
    log.error("Uncaught exception", { err });
  });
  process.on("unhandledRejection", (reason) => {
    log.error("Unhandled promise rejection", {
      err: reason instanceof Error ? reason : { message: String(reason) },
    });
  });
}
