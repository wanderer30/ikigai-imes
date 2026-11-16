import { ZodError } from "zod";
import { createLogger, type LogContext } from "@/lib/logger";
import {
  SYSTEM_BUSY_MESSAGE,
  SystemBusyError,
  isRetryableLockError,
} from "@/lib/services/assembly-record-lock";

export type ActionSuccess<T> = { success: true; data: T };
export type ActionSuccessVoid = { success: true };
export type ActionFailure = { success: false; error: string };
export type ActionResult<T = void> = T extends void
  ? ActionSuccessVoid | ActionFailure
  : ActionSuccess<T> | ActionFailure;

export function actionOk(): ActionSuccessVoid;
export function actionOk<T>(data: T): ActionSuccess<T>;
export function actionOk<T>(data?: T): ActionSuccessVoid | ActionSuccess<T> {
  if (arguments.length === 0) return { success: true };
  return { success: true, data: data as T };
}

const TECHNICAL_MESSAGE =
  /Prisma|Invalid\s*`prisma|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|SQLITE_|P\d{4}\b|ENOENT|EPERM|EACCES|EPIPE|Error invoking|Can't reach database|Connection\s+(?:refused|reset|timed out)|at\s+\S+\s+\(/i;

/** True when a message looks like infrastructure/driver noise, not business copy. */
export function isTechnicalErrorMessage(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return true;
  if (trimmed.length > 200) return true;
  return TECHNICAL_MESSAGE.test(trimmed);
}

/**
 * User-facing message for action results.
 * Zod and short business Error messages pass through; technical errors use fallback.
 */
export function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ZodError) {
    return error.issues.map((issue) => issue.message).join("; ");
  }
  if (error instanceof SystemBusyError || isRetryableLockError(error)) return SYSTEM_BUSY_MESSAGE;
  if (error instanceof Error && error.message.trim()) {
    const message = error.message.trim();
    if (!isTechnicalErrorMessage(message)) return message;
  }
  return fallback;
}

type FailOptions = {
  module: string;
  operation: string;
  fallback: string;
  context?: LogContext;
};

/**
 * Log a server-action failure and return a safe `{ success: false, error }` payload.
 * Does not expose stack traces or driver details to the client.
 */
export function actionFailure(
  error: unknown,
  options: FailOptions,
): ActionFailure {
  const log = createLogger(options.module);
  const technicalDetail =
    error instanceof Error
      ? error.message
      : error instanceof ZodError
        ? error.issues.map((i) => i.message).join("; ")
        : String(error);
  const message = toErrorMessage(error, options.fallback);
  log.error(`${options.operation} failed`, {
    operation: options.operation,
    ...options.context,
    errorMessage: message,
    technicalDetail,
    err: error instanceof Error ? error : { message: String(error) },
  });
  return { success: false, error: message };
}
