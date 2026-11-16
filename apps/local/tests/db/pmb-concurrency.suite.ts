import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import bcrypt from "bcryptjs";
import { Prisma, SubmissionStatus, UserRole } from "@prisma/client";
import { fgFieldLabel } from "@/lib/constants/defect-loss-report";
import {
  HEADER_FIELD_LABELS as PMB_LABELS,
  getSlotFieldLabel,
  type SlotFieldKey as SlotField,
} from "@/lib/constants/management-board";
import { ensureActiveManagementBoardWith } from "@/lib/services/active-management-board.service";
import { lockActiveBoardRow } from "@/lib/services/production-count-lock";
import { buildDefectReportCapture } from "@/lib/services/defect-report-capture";
import {
  createProductionCountDeps,
  recordProductionCountWith,
  toProductionCountErrorResponse,
  type ProductionCountDeps,
} from "@/lib/services/device-production-count.service";
import { createProjectionDeps, submitDefectReport } from "@/lib/services/pmb-defect-projection.service";
import {
  PmbFieldConflictError,
  createPmbUpdateDeps,
  updateManagementBoard,
} from "@/lib/services/pmb-update.service";
import {
  createDisposableDatabase,
  type AnyPrismaClient,
  type DisposableDatabase,
  type Provider,
} from "./disposable-db";
import { TEST_DAY, TEST_NOW, createFixtures, insertBoard, readCell, type Fixtures } from "./fixtures";

const TABLES = ["AuditLog", "SubmissionValue", "ProductionCountEvent", "FormSubmission"];
/** Synthetic token for the disposable database's test device only. */
const TEST_DEVICE_TOKEN = "disposable-db-test-device-token";
const SLOT = "8:15-9:00";
const OTHER_SLOTS = ["6:15-7:00", "7:00-8:00", "9:00-10:00", "10:00-10:30"];
const EVENT_AT = `${TEST_DAY}T08:30:00+08:00`;
const noSleep = { sleep: async () => undefined };

const lockTimeout = () =>
  new Prisma.PrismaClientKnownRequestError("Transaction failed due to a write conflict or a deadlock", {
    code: "P2034",
    clientVersion: "test",
  });

export function definePmbConcurrencySuite(provider: Provider): void {
  describe(`PMB and Pi concurrency on a real engine (${provider})`, () => {
    let db: DisposableDatabase;
    let clients: AnyPrismaClient[];
    let fixtures: Fixtures;
    let boardId: string;

    const client = (i: number) => clients[i % clients.length]!;
    const fieldId = (label: string) => fixtures.fieldIdOf(fixtures.pmbVersion, label);
    const slotField = (slot: string, field: SlotField) => fieldId(getSlotFieldLabel(slot, field));

    const piDeps = (i: number, overrides: Partial<ProductionCountDeps> = {}): ProductionCountDeps =>
      createProductionCountDeps({
        db: client(i) as ProductionCountDeps["db"],
        ensureActiveManagementBoard: (userId, options) =>
          ensureActiveManagementBoardWith(client(i), userId, options, { databaseUrl: db.url }),
        lockActiveBoardRow,
        logEvent: async () => undefined,
        now: () => TEST_NOW,
        ...overrides,
      });
    const count = (i: number, eventId = randomUUID(), overrides: Partial<ProductionCountDeps> = {}) =>
      recordProductionCountWith(
        piDeps(i, overrides),
        { deviceCode: fixtures.devices.device1.deviceCode, eventId, quantity: 1, timestamp: EVENT_AT },
        TEST_DEVICE_TOKEN,
        undefined,
      );

    const savePmb = (
      i: number,
      changes: Array<{ fieldId: string; value: string; base: string }>,
      actorId = fixtures.users.userA.id,
    ) =>
      updateManagementBoard(
        {
          submissionId: boardId,
          fields: fixtures.pmbVersion.fields,
          incoming: changes.map(({ fieldId, value }) => ({ fieldId, value })),
          base: changes.map(({ fieldId, base }) => ({ fieldId, value: base })),
          status: SubmissionStatus.PENDING,
          baseStatus: SubmissionStatus.PENDING,
          derivedDefects: true,
          actorId,
          actorRole: UserRole.STANDARD_USER,
        },
        createPmbUpdateDeps(client(i), { databaseUrl: db.url, now: () => TEST_NOW, retry: noSleep }),
      );

    const cell = async (slot: string, field: SlotField) => {
      const row = await db.client().submissionValue.findUnique({
        where: { submissionId_fieldId: { submissionId: boardId, fieldId: slotField(slot, field) } },
        select: { value: true },
      });
      return row?.value ?? "";
    };
    const events = () => db.client().productionCountEvent.count();

    before(async () => {
      db = await createDisposableDatabase(provider);
      clients = [db.client(), db.newClient(), db.newClient()];
      fixtures = await createFixtures(db.client());
      await db.client().device.update({
        where: { id: fixtures.devices.device1.id },
        data: { tokenHash: bcrypt.hashSync(TEST_DEVICE_TOKEN, 4) },
      });
    });

    after(async () => {
      await db?.cleanup();
    });

    beforeEach(async () => {
      for (const table of TABLES) {
        await db.client().$executeRawUnsafe(`DELETE FROM \`${table}\``);
      }
      const board = await insertBoard(db.client(), fixtures, {
        dayKey: TEST_DAY,
        lineKey: "1",
        createdBy: fixtures.users.owner.id,
        values: { [PMB_LABELS.date]: TEST_DAY, [PMB_LABELS.lineNo]: "1" },
      });
      boardId = board.id;
    });

    it("parallel Pi counts on one slot are all counted exactly once", async () => {
      const results = await Promise.all(Array.from({ length: 10 }, (_, i) => count(i)));
      assert.ok(results.every((r) => r.success && !r.duplicate));
      assert.equal(await cell(SLOT, "Actual Quantity"), "10");
      assert.equal(await cell(SLOT, "Actual Sum"), "10");
      assert.equal(await events(), 10);
    });

    it("Pi counts interleaved with operator Plan Qty saves keep both", async () => {
      await Promise.all([
        ...Array.from({ length: 6 }, (_, i) => count(i)),
        ...OTHER_SLOTS.map((slot, i) =>
          savePmb(i + 1, [{ fieldId: slotField(slot, "Plan Quantity"), value: String(i + 1), base: "" }]),
        ),
        savePmb(0, [{ fieldId: slotField(SLOT, "Plan Quantity"), value: "4", base: "" }]),
      ]);
      assert.equal(await cell(SLOT, "Actual Quantity"), "6");
      assert.equal(await cell(SLOT, "Plan Quantity"), "4");
      for (const [i, slot] of OTHER_SLOTS.entries()) {
        assert.equal(await cell(slot, "Plan Quantity"), String(i + 1), slot);
      }
      assert.equal(await cell(SLOT, "Difference"), "2");
      assert.equal(await events(), 6);
    });

    it("an operator save from a snapshot taken before Pi counts keeps the counts", async () => {
      const snapshotActual = await cell(SLOT, "Actual Quantity");
      for (let i = 0; i < 3; i++) await count(i);
      await savePmb(1, [
        { fieldId: slotField(SLOT, "Plan Quantity"), value: "5", base: "" },
        { fieldId: slotField(SLOT, "Actual Quantity"), value: snapshotActual, base: snapshotActual },
        { fieldId: slotField(SLOT, "Actual Sum"), value: snapshotActual, base: snapshotActual },
      ]);
      assert.equal(await cell(SLOT, "Actual Quantity"), "3");
      assert.equal(await cell(SLOT, "Actual Sum"), "3");
      assert.equal(await cell(SLOT, "Plan Quantity"), "5");
      assert.equal(await cell(SLOT, "Difference"), "-2");
    });

    it("two operators changing the same field from the same snapshot: exactly one conflict", async () => {
      const results = await Promise.allSettled([
        savePmb(0, [{ fieldId: slotField(SLOT, "Plan Quantity"), value: "30", base: "" }], fixtures.users.userA.id),
        savePmb(1, [{ fieldId: slotField(SLOT, "Plan Quantity"), value: "35", base: "" }], fixtures.users.userB.id),
      ]);
      const fulfilled = results.findIndex((r) => r.status === "fulfilled");
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
      assert.equal(rejected.length, 1);
      assert.ok(rejected[0]!.reason instanceof PmbFieldConflictError);
      assert.equal(await cell(SLOT, "Plan Quantity"), fulfilled === 0 ? "30" : "35");
    });

    describe("Pi count while the board lock is busy", () => {
      it("fails cleanly on a lock timeout with no writes; a later Pi submit counts once", async () => {
        const eventId = randomUUID();
        const failure = await count(0, eventId, {
          lockActiveBoardRow: async () => {
            throw lockTimeout();
          },
        }).then(
          () => null,
          (error: unknown) => error,
        );
        const response = toProductionCountErrorResponse(failure);
        assert.equal(response.status, 500);
        assert.equal(response.body.code, "INTERNAL_ERROR");
        assert.equal(await cell(SLOT, "Actual Quantity"), "");
        assert.equal(await events(), 0);

        const retried = await count(1, eventId);
        assert.equal(retried.newActualQty, 1);
        const again = await count(2, eventId);
        assert.equal(again.duplicate, true);
        assert.equal(await cell(SLOT, "Actual Quantity"), "1");
        assert.equal(await events(), 1);
      });

      if (provider === "mysql") {
        it("waits on a real row lock held by another transaction, then counts once", async () => {
          let release!: () => void;
          const held = new Promise<void>((resolve) => {
            release = resolve;
          });
          let locked!: () => void;
          const isLocked = new Promise<void>((resolve) => {
            locked = resolve;
          });
          const holder = client(2).$transaction(
            async (tx) => {
              await lockActiveBoardRow(tx, boardId, db.url);
              locked();
              await held;
            },
            { timeout: 30_000 },
          );
          await isLocked;

          // Release shortly after the Pi count starts waiting on the row lock.
          setTimeout(() => release(), 200);
          const result = await count(0, randomUUID(), {
            lockActiveBoardRow: async (tx, id, url) => lockActiveBoardRow(tx, id, url),
          });
          await holder;
          assert.equal(result.newActualQty, 1);
          assert.equal(await cell(SLOT, "Actual Quantity"), "1");
          assert.equal(await events(), 1);
        });
      }
    });

    it("DLR submits concurrent with Pi counts keep both the counts and the defects", async () => {
      const actor = { id: fixtures.users.userA.id, name: "A", role: "STANDARD_USER" as const };
      await Promise.all([
        ...Array.from({ length: 5 }, (_, i) => count(i)),
        ...Array.from({ length: 3 }, (_, i) =>
          submitDefectReport(
            {
              capture: buildDefectReportCapture({ now: new Date(EVENT_AT), lineKey: "1", reportId: randomUUID() }),
              valuesByLabel: { [fgFieldLabel(1, "defectQty")]: "1" },
            },
            actor,
            createProjectionDeps({ client: client(i + 1), databaseUrl: db.url, now: () => TEST_NOW, retry: noSleep }),
          ),
        ),
      ]);
      assert.equal(await cell(SLOT, "Actual Quantity"), "5");
      assert.equal(await readCell(db.client(), fixtures, boardId, SLOT), "3");
      assert.equal(await events(), 5);
    });
  });
}
