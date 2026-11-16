import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaClient } from "@prisma/client";
import { SystemBusyError, type lockFormRow } from "@/lib/services/assembly-record-lock";
import { createFakeAssemblyWorld } from "@/test-support/fake-assembly-db";
import {
  createManagementBoardGuarded,
  createPcrGuarded,
} from "./assembly-companion-create.service";

const DAY = "2026-10-02";

function setup() {
  const fake = createFakeAssemblyWorld();
  const client = fake.client as unknown as PrismaClient;
  let lockCalls = 0;
  const lock: typeof lockFormRow = async (tx) => {
    lockCalls++;
    await tx.$executeRaw`lock-form`;
  };
  const deps = { databaseUrl: "file:./fake.db", lockFormRow: lock, retry: { sleep: async () => undefined } };
  const pcrInput = (sourceLineKey: string | null = "1") => ({
    formId: "pcr",
    formVersionId: "pcr-v1",
    values: [{ fieldId: "pcr-v1:Date", value: DAY }],
    dayKey: DAY,
    sourceLineKey,
  });
  const pcrRows = () => fake.submissions().filter((s) => s.formId === "pcr");
  return { ...fake, client, deps, pcrInput, pcrRows, lockCalls: () => lockCalls };
}

describe("createPcrGuarded", () => {
  it("takes the lock as the first statement and re-checks after it", async () => {
    const t = setup();
    const result = await createPcrGuarded(t.pcrInput(), "user-a", t.client, t.deps);
    assert.equal(result.status, "created");
    const ops = t.world.txOps[0]!;
    assert.equal(ops[0], "executeRaw");
    assert.equal(ops[1], "formSubmission.findMany");
    assert.ok(ops.indexOf("formSubmission.create") > ops.indexOf("formSubmission.findMany"));
  });

  it("stores the assembly line as identity (canonical short key)", async () => {
    const t = setup();
    await createPcrGuarded(t.pcrInput(" 2 "), "user-a", t.client, t.deps);
    const [row] = t.pcrRows();
    assert.equal(row!.productionLineKey, "2");
    assert.equal(row!.productionDayKey, DAY);
  });

  it("allows one PCR per line on the same day", async () => {
    const t = setup();
    const first = await createPcrGuarded(t.pcrInput("1"), "user-a", t.client, t.deps);
    const second = await createPcrGuarded(t.pcrInput("2"), "user-b", t.client, t.deps);
    assert.equal(first.status, "created");
    assert.equal(second.status, "created");
    assert.notEqual(first.submissionId, second.submissionId);
    assert.equal(t.pcrRows().length, 2);
  });

  it("returns exists for a second create on the same line", async () => {
    const t = setup();
    const first = await createPcrGuarded(t.pcrInput("1"), "user-a", t.client, t.deps);
    const second = await createPcrGuarded(t.pcrInput("1"), "user-b", t.client, t.deps);
    assert.deepEqual(second, { status: "exists", submissionId: first.submissionId });
    assert.equal(t.pcrRows().length, 1);
  });

  it("reports exists when another create commits between the fast path and the lock", async () => {
    const t = setup();
    t.world.hooks.beforeTransaction = () => {
      t.world.hooks.beforeTransaction = null;
      t.insert({
        id: "other",
        formVersionId: "pcr-v1",
        productionDayKey: DAY,
        productionLineKey: "1",
        createdBy: "user-b",
      });
    };
    const result = await createPcrGuarded(t.pcrInput("1"), "user-a", t.client, t.deps);
    assert.deepEqual(result, { status: "exists", submissionId: "other" });
    assert.equal(t.pcrRows().length, 1);
  });

  it("does not claim a legacy (unkeyed / null-line) PCR for a standard line", async () => {
    const t = setup();
    t.insert({
      id: "legacy",
      formVersionId: "pcr-v1",
      productionDayKey: null,
      values: new Map([["pcr-v1:Date", DAY]]),
    });
    const result = await createPcrGuarded(t.pcrInput("1"), "user-a", t.client, t.deps);
    assert.equal(result.status, "created");
    assert.notEqual(result.submissionId, "legacy");
    assert.equal(t.pcrRows().length, 2);
  });

  it("parallel creates for the same line produce exactly one PCR", async () => {
    const t = setup();
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        createPcrGuarded(t.pcrInput("1"), "user-a", t.client, t.deps),
      ),
    );
    assert.equal(t.pcrRows().length, 1);
    assert.equal(results.filter((r) => r.status === "created").length, 1);
    assert.equal(new Set(results.map((r) => r.submissionId)).size, 1);
  });

  it("retries only lock errors, at most 3 attempts", async () => {
    const t = setup();
    let attempts = 0;
    const flaky: typeof lockFormRow = async () => {
      attempts++;
      if (attempts < 3) throw new Error("SQLITE_BUSY: database is locked");
    };
    const ok = await createPcrGuarded(t.pcrInput(), "user-a", t.client, { ...t.deps, lockFormRow: flaky });
    assert.equal(ok.status, "created");
    assert.equal(attempts, 3);

    const t2 = setup();
    let busyAttempts = 0;
    await assert.rejects(
      createPcrGuarded(t2.pcrInput(), "user-a", t2.client, {
        ...t2.deps,
        lockFormRow: async () => {
          busyAttempts++;
          throw new Error("database is locked");
        },
      }),
      SystemBusyError,
    );
    assert.equal(busyAttempts, 3);
    assert.equal(t2.pcrRows().length, 0);
  });

  it("propagates non-lock errors without retrying", async () => {
    const t = setup();
    let attempts = 0;
    await assert.rejects(
      createPcrGuarded(t.pcrInput(), "user-a", t.client, {
        ...t.deps,
        lockFormRow: async () => {
          attempts++;
          throw new Error("permission denied");
        },
      }),
      /permission denied/,
    );
    assert.equal(attempts, 1);
  });
});

describe("createManagementBoardGuarded", () => {
  it("creates one board per day and line across users", async () => {
    const t = setup();
    const input = (lineKey: string | null) => ({
      formId: "pmb",
      formVersionId: "pmb-v1",
      values: [{ fieldId: "pmb-v1:Date", value: DAY }],
      dayKey: DAY,
      lineKey,
    });
    const a = await createManagementBoardGuarded(input("1"), "user-a", t.client, t.deps);
    const b = await createManagementBoardGuarded(input(" 1"), "user-b", t.client, t.deps);
    assert.equal(a.status, "created");
    assert.deepEqual(b, { status: "exists", submissionId: a.submissionId });
  });
});
