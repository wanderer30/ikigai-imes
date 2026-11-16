import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import {
  SystemBusyError,
  isRetryableLockError,
  lockFormRow,
  lockedTransactionOptions,
  withLockRetry,
} from "./assembly-record-lock";

function knownError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError("known", { code, clientVersion: "test", meta });
}

const noSleep = async () => undefined;

describe("isRetryableLockError", () => {
  it("retries lock timeouts, deadlocks and SQLite busy errors", () => {
    assert.equal(isRetryableLockError(knownError("P2034")), true);
    assert.equal(isRetryableLockError(knownError("P2010", { code: "1205" })), true);
    assert.equal(isRetryableLockError(knownError("P2010", { code: "1213" })), true);
    assert.equal(isRetryableLockError(new Error("SQLITE_BUSY: database is locked")), true);
    assert.equal(isRetryableLockError(new Error("Lock wait timeout exceeded")), true);
    assert.equal(isRetryableLockError(new Error("Deadlock found when trying to get lock")), true);
  });

  it("retries P2028 only when the transaction could not start", () => {
    const p2028 = (message: string) =>
      new Prisma.PrismaClientKnownRequestError(message, { code: "P2028", clientVersion: "test" });
    assert.equal(
      isRetryableLockError(p2028("Transaction API error: Unable to start a transaction in the given time.")),
      true,
    );
    assert.equal(
      isRetryableLockError(
        p2028("Transaction API error: Transaction already closed: A commit cannot be executed on an expired transaction."),
      ),
      false,
    );
    assert.equal(isRetryableLockError(knownError("P2028")), false);
  });

  it("does not retry other errors", () => {
    assert.equal(isRetryableLockError(knownError("P2002")), false);
    assert.equal(isRetryableLockError(new Error("Validation failed")), false);
    assert.equal(isRetryableLockError(null), false);
  });
});

describe("withLockRetry", () => {
  it("returns the first successful result", async () => {
    let calls = 0;
    const result = await withLockRetry(async () => {
      calls++;
      return "ok";
    });
    assert.equal(result, "ok");
    assert.equal(calls, 1);
  });

  it("retries lock errors and succeeds within the bound", async () => {
    const attempts: number[] = [];
    const result = await withLockRetry(
      async (attempt) => {
        attempts.push(attempt);
        if (attempt < 3) throw new Error("database is locked");
        return attempt;
      },
      { sleep: noSleep },
    );
    assert.equal(result, 3);
    assert.deepEqual(attempts, [1, 2, 3]);
  });

  it("gives up after 3 attempts with SystemBusyError", async () => {
    let calls = 0;
    await assert.rejects(
      withLockRetry(
        async () => {
          calls++;
          throw knownError("P2034");
        },
        { sleep: noSleep },
      ),
      (error: unknown) => error instanceof SystemBusyError,
    );
    assert.equal(calls, 3);
  });

  it("propagates non-lock errors immediately", async () => {
    let calls = 0;
    await assert.rejects(
      withLockRetry(
        async () => {
          calls++;
          throw new Error("boom");
        },
        { sleep: noSleep },
      ),
      /boom/,
    );
    assert.equal(calls, 1);
  });
});

describe("lockFormRow", () => {
  function recorder() {
    const statements: string[] = [];
    const tx = {
      $executeRaw: async (strings: TemplateStringsArray) => {
        statements.push(strings.join("?").replace(/\s+/g, " ").trim());
        return 1;
      },
    };
    return { tx, statements };
  }

  it("uses a no-op UPDATE on SQLite to take the write lock", async () => {
    const { tx, statements } = recorder();
    await lockFormRow(tx as never, "form-1", "file:./dev.db");
    assert.deepEqual(statements, ["UPDATE Form SET updatedAt = updatedAt WHERE id = ?"]);
  });

  it("uses SELECT ... FOR UPDATE on MySQL", async () => {
    const { tx, statements } = recorder();
    await lockFormRow(tx as never, "form-1", "mysql://u:p@localhost:3306/db");
    assert.deepEqual(statements, ["SELECT id FROM Form WHERE id = ? FOR UPDATE"]);
  });

  it("uses ReadCommitted on MySQL only", () => {
    assert.equal(lockedTransactionOptions("file:./dev.db").isolationLevel, undefined);
    const levels = Object.values(Prisma.TransactionIsolationLevel);
    if (levels.includes("ReadCommitted" as (typeof levels)[number])) {
      assert.equal(
        lockedTransactionOptions("mysql://u:p@localhost:3306/db").isolationLevel,
        "ReadCommitted",
      );
    } else {
      // SQLite-generated client used by packaging: MySQL URL must fail loudly.
      assert.throws(
        () => lockedTransactionOptions("mysql://u:p@localhost:3306/db"),
        /MySQL requires ReadCommitted/,
      );
    }
  });
});
