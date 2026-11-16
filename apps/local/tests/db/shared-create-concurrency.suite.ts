import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { AuditAction } from "@/lib/constants/audit-actions";
import { getSlotFieldLabel } from "@/lib/constants/management-board";
import { ensureActiveManagementBoardWith } from "@/lib/services/active-management-board.service";
import { createPcrGuarded } from "@/lib/services/assembly-companion-create.service";
import { lockFormRow } from "@/lib/services/assembly-record-lock";
import {
  createDisposableDatabase,
  onQuery,
  type AnyPrismaClient,
  type DisposableDatabase,
  type Provider,
} from "./disposable-db";
import { TEST_DAY, TEST_NOW, createFixtures, insertBoard, type Fixtures } from "./fixtures";

/**
 * Let the first `n` callers through only once all `n` have arrived, or after
 * `fallbackMs` so a participant that never arrives cannot hang the run.
 */
function barrier(n: number, fallbackMs = 5_000): () => Promise<void> {
  let arrived = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fallback = setTimeout(release, fallbackMs);
  return async () => {
    arrived++;
    if (arrived >= n) {
      clearTimeout(fallback);
      release();
    }
    if (arrived <= n) await gate;
  };
}

const TABLES = ["AuditLog", "SubmissionValue", "ProductionCountEvent", "FormSubmission"];

export function defineSharedCreateConcurrencySuite(provider: Provider): void {
  describe(`concurrent shared-record creation (${provider})`, () => {
    let db: DisposableDatabase;
    let clients: AnyPrismaClient[];
    let fixtures: Fixtures;
    let retries: number;

    const client = (i: number) => clients[i % clients.length]!;
    const deps = () => ({
      databaseUrl: db.url,
      retry: { onRetry: () => void retries++ },
    });
    const ensure = (i: number, userId: string, lineCode: string | null, referenceDate = TEST_NOW) =>
      ensureActiveManagementBoardWith(client(i), userId, { lineCode, referenceDate }, deps());
    const boards = (dayKey: string, lineKey: string | null) =>
      db.client().formSubmission.findMany({
        where: { formVersionId: fixtures.pmbVersion.id, productionDayKey: dayKey, productionLineKey: lineKey },
      });
    const pcrInput = (sourceLineKey: string | null) => ({
      formId: fixtures.forms.pcr.id,
      formVersionId: fixtures.pcrVersion.id,
      values: [{ fieldId: fixtures.fieldIdOf(fixtures.pcrVersion, "Date"), value: TEST_DAY }],
      dayKey: TEST_DAY,
      sourceLineKey,
    });

    before(async () => {
      db = await createDisposableDatabase(provider);
      clients = [db.client(), db.newClient(), db.newClient()];
      fixtures = await createFixtures(db.client());
    });

    after(async () => {
      await db?.cleanup();
    });

    beforeEach(async () => {
      retries = 0;
      for (const table of TABLES) {
        await db.client().$executeRawUnsafe(`DELETE FROM \`${table}\``);
      }
    });

    it("PMB same day and line: users A and B plus the Pi path create exactly one board", async () => {
      const { userA, userB, owner } = fixtures.users;
      const users = [userA.id, userB.id, owner.id];
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) => ensure(i, users[i % users.length]!, "1")),
      );
      const rows = await boards(TEST_DAY, "1");
      assert.equal(rows.length, 1);
      assert.equal(rows[0]!.lifecycleStatus, "ACTIVE");
      assert.ok(results.every((r) => r.id === rows[0]!.id));
      assert.ok(retries <= 10 * 2, `retries within bound (${retries})`);
    });

    it("PMB different lines at the same time: one board per line", async () => {
      const { userA, userB } = fixtures.users;
      await Promise.all(
        Array.from({ length: 10 }, (_, i) => ensure(i, i % 2 ? userA.id : userB.id, i < 5 ? "1" : "2")),
      );
      assert.equal((await boards(TEST_DAY, "1")).length, 1);
      assert.equal((await boards(TEST_DAY, "2")).length, 1);
    });

    it("PMB device-only line: a user's first open races the Pi ensure and one board results", async () => {
      const { userA, owner } = fixtures.users;
      const [a, b] = await Promise.all([ensure(0, userA.id, "2"), ensure(1, owner.id, "2")]);
      assert.equal(a.id, b.id);
      assert.equal((await boards(TEST_DAY, "2")).length, 1);
    });

    it("PCR same day: parallel guarded creates by two users produce one record", async () => {
      const { userA, userB } = fixtures.users;
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          createPcrGuarded(pcrInput(i % 2 ? "1" : "2"), i % 2 ? userA.id : userB.id, client(i), deps()),
        ),
      );
      const rows = await db.client().formSubmission.findMany({ where: { formVersionId: fixtures.pcrVersion.id } });
      assert.equal(rows.length, 1);
      assert.equal(results.filter((r) => r.status === "created").length, 1);
      assert.equal(results.filter((r) => r.status === "exists").length, 9);
      assert.ok(results.every((r) => r.submissionId === rows[0]!.id));
    });

    it("legacy duplicates: exactly one stays ACTIVE and the other is archived with values intact", async () => {
      const { userA, userB } = fixtures.users;
      const actual = getSlotFieldLabel("8:15-9:00", "Actual Quantity");
      const first = await insertBoard(db.client(), fixtures, {
        dayKey: TEST_DAY, lineKey: "1", createdBy: userA.id, values: { [actual]: "10" },
      });
      const second = await insertBoard(db.client(), fixtures, {
        dayKey: TEST_DAY, lineKey: "1", createdBy: userB.id, values: { [actual]: "20" },
      });

      await Promise.all(Array.from({ length: 6 }, (_, i) => ensure(i, i % 2 ? userA.id : userB.id, "1")));

      const rows = await boards(TEST_DAY, "1");
      assert.equal(rows.length, 2);
      assert.equal(rows.filter((r) => r.lifecycleStatus === "ACTIVE").length, 1);
      assert.equal(rows.filter((r) => r.lifecycleStatus === "ARCHIVED").length, 1);
      const values = await db.client().submissionValue.findMany({
        where: { submissionId: { in: [first.id, second.id] } },
        select: { value: true },
      });
      assert.deepEqual(values.map((v) => v.value).sort(), ["10", "20"]);
      const audits = await db.client().auditLog.findMany({ where: { action: AuditAction.PMB_DUPLICATE_ARCHIVED } });
      assert.equal(audits.length, 1);
    });

    it("rollover boundary: parallel ensures around 06:00 produce one board per production day", async () => {
      const { userA, userB } = fixtures.users;
      const before600 = new Date("2026-10-06T05:59:59.900+08:00");
      const after600 = new Date("2026-10-06T06:00:00.100+08:00");
      await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          ensure(i, i % 2 ? userA.id : userB.id, "1", i < 4 ? before600 : after600),
        ),
      );
      assert.equal((await boards("2026-10-05", "1")).length, 1);
      assert.equal((await boards("2026-10-06", "1")).length, 1);
    });

    it("the Form-row lock is the transaction's first statement", async () => {
      const logged = db.newClient({ logQueries: true });
      const queries: string[] = [];
      onQuery(logged, (event) => queries.push(event.query));
      await createPcrGuarded(pcrInput("1"), fixtures.users.userA.id, logged, deps());

      const begin = queries.findIndex((q) => /^\s*BEGIN/i.test(q));
      assert.ok(begin >= 0, `a transaction was logged:\n${queries.join("\n")}`);
      const first = queries.slice(begin + 1).find((q) => !/^\s*(SET|SELECT @@)/i.test(q)) ?? "";
      const expected =
        provider === "sqlite"
          ? /UPDATE\s+`?"?Form`?"?\s+SET/i
          : /SELECT\s+id\s+FROM\s+`?Form`?\s+WHERE[\s\S]*FOR UPDATE/i;
      assert.match(first, expected);
    });

    it("with contention the guarded create never raises an unhandled busy error", async () => {
      // Prisma opens SQLite transactions with BEGIN IMMEDIATE, so SQLite writers
      // queue before the callback runs and an in-transaction barrier cannot fill.
      const gate = provider === "mysql" ? barrier(3) : async () => undefined;
      const guardedLock: typeof lockFormRow = async (tx, formId, url) => {
        await gate();
        await lockFormRow(tx, formId, url);
      };
      const { userA, userB } = fixtures.users;
      const settled = await Promise.allSettled(
        [0, 1, 2].map((i) =>
          createPcrGuarded(pcrInput("1"), i % 2 ? userA.id : userB.id, client(i), {
            ...deps(),
            lockFormRow: guardedLock,
          }),
        ),
      );
      assert.deepEqual(
        settled.map((s) => s.status),
        ["fulfilled", "fulfilled", "fulfilled"],
      );
      const rows = await db.client().formSubmission.findMany({ where: { formVersionId: fixtures.pcrVersion.id } });
      assert.equal(rows.length, 1);
    });

    const createWithoutLock = async () => {
      const gate = provider === "mysql" ? barrier(3) : async () => undefined;
      const noLock: typeof lockFormRow = async () => {
        await gate();
      };
      const { userA, userB } = fixtures.users;
      const settled = await Promise.allSettled(
        [0, 1, 2].map((i) =>
          createPcrGuarded(pcrInput("1"), i % 2 ? userA.id : userB.id, client(i), {
            ...deps(),
            lockFormRow: noLock,
            retry: { attempts: 1 },
          }),
        ),
      );
      const rows = await db.client().formSubmission.findMany({ where: { formVersionId: fixtures.pcrVersion.id } });
      return { rows: rows.length, failures: settled.filter((s) => s.status === "rejected").length };
    };

    if (provider === "mysql") {
      it("negative control: with the lock disabled, concurrent creates produce duplicates", async () => {
        const { rows, failures } = await createWithoutLock();
        assert.ok(rows > 1, `MySQL ReadCommitted allows duplicates without the lock (rows=${rows}, failures=${failures})`);
      });
    } else {
      it("without the Form-row lock, SQLite still serializes writers at BEGIN IMMEDIATE", async () => {
        const { rows, failures } = await createWithoutLock();
        assert.equal(rows, 1, `SQLite writers serialize at transaction start (rows=${rows}, failures=${failures})`);
        assert.equal(failures, 0);
      });
    }
  });
}
