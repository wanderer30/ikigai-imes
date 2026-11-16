import { Prisma } from "@prisma/client";
import {
  isSqliteDatabaseUrl,
  type ProductionCountLockClient,
} from "@/lib/services/production-count-lock";

/**
 * Serialize creation of shared Assembly records (PMB per day and line, PCR per day)
 * by write-locking the form's `Form` row.
 *
 * Must be the first statement of the transaction. On MySQL this lock is what
 * serializes creators. Prisma's SQLite connector already opens transactions
 * with BEGIN IMMEDIATE, so there the lock is defence in depth.
 */
export async function lockFormRow(
  tx: ProductionCountLockClient,
  formId: string,
  databaseUrl: string | undefined | null = process.env.DATABASE_URL,
): Promise<void> {
  if (isSqliteDatabaseUrl(databaseUrl)) {
    await tx.$executeRaw`
      UPDATE Form SET updatedAt = updatedAt WHERE id = ${formId}
    `;
    return;
  }

  await tx.$executeRaw`
    SELECT id FROM Form WHERE id = ${formId} FOR UPDATE
  `;
}

/** Resolve an isolation level by name so SQLite-generated clients typecheck. */
function isolationLevelNamed(name: string): Prisma.TransactionIsolationLevel | undefined {
  return Object.values(Prisma.TransactionIsolationLevel).find((level) => level === name);
}

/** Interactive-transaction options for guarded creates and the defect projection. */
export function lockedTransactionOptions(
  databaseUrl: string | undefined | null = process.env.DATABASE_URL,
): {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  maxWait: number;
  timeout: number;
} {
  const base = { maxWait: 5_000, timeout: 15_000 };
  if (isSqliteDatabaseUrl(databaseUrl)) return base;
  const readCommitted = isolationLevelNamed("ReadCommitted");
  if (!readCommitted) {
    throw new Error("MySQL requires ReadCommitted, but this Prisma client does not support it.");
  }
  return { ...base, isolationLevel: readCommitted };
}

const MYSQL_LOCK_ERROR_CODES = new Set(["1205", "1213"]);

const TRANSACTION_START_TIMEOUT = /unable to start a transaction/i;

/**
 * Lock timeouts and busy errors only; everything else must propagate. P2028 is
 * retryable only when the transaction never started (nothing ran); a P2028 for
 * a transaction that expired mid-way is not.
 */
export function isRetryableLockError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2034" || error.code === "P1008") return true;
    if (error.code === "P2028") return TRANSACTION_START_TIMEOUT.test(error.message);
    const meta = error.meta as Record<string, unknown> | undefined;
    const dbCode = meta?.code != null ? String(meta.code) : null;
    if (dbCode && MYSQL_LOCK_ERROR_CODES.has(dbCode)) return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/database is locked/i.test(message)) return true;
  if (/SQLITE_BUSY/i.test(message)) return true;
  if (/Lock wait timeout exceeded/i.test(message)) return true;
  if (/Deadlock found when trying to get lock/i.test(message)) return true;
  if (/\b(1205|1213)\b/.test(message) && /mysql|lock|deadlock/i.test(message)) return true;
  return false;
}

export const SYSTEM_BUSY_MESSAGE = "The system is busy, please try again.";

export class SystemBusyError extends Error {
  constructor(cause?: unknown) {
    super(SYSTEM_BUSY_MESSAGE);
    this.name = "SystemBusyError";
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

export type LockRetryOptions = {
  attempts?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  onRetry?: (attempt: number, error: unknown) => void;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Run `operation` (which restarts from its fast path each time) up to `attempts`
 * times, retrying only on lock/busy errors with jittered backoff.
 */
export async function withLockRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: LockRetryOptions = {},
): Promise<T> {
  const attempts = options.attempts ?? 3;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await operation(attempt);
    } catch (error) {
      if (!isRetryableLockError(error)) throw error;
      lastError = error;
      if (attempt === attempts) break;
      options.onRetry?.(attempt, error);
      await sleep(Math.round(50 * attempt + random() * 100 * attempt));
    }
  }
  throw new SystemBusyError(lastError);
}
