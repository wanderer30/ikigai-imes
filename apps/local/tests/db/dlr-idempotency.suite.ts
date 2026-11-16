import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { SubmissionStatus } from "@prisma/client";
import { fgFieldLabel } from "@/lib/constants/defect-loss-report";
import { buildDefectReportCapture } from "@/lib/services/defect-report-capture";
import {
  createProjectionDeps,
  submitDefectReport,
  updateDefectReport,
  type ProjectionActor,
} from "@/lib/services/pmb-defect-projection.service";
import { DefectReportDeleteBlockedError, deleteSubmission } from "@/lib/services/submission.service";
import {
  createDisposableDatabase,
  type AnyPrismaClient,
  type DisposableDatabase,
  type Provider,
} from "./disposable-db";
import { TEST_DAY, TEST_NOW, createFixtures, readCell, type Fixtures } from "./fixtures";

const SLOT = "8:15-9:00";
const CAPTURED_AT = new Date(`${TEST_DAY}T08:30:00+08:00`);
const TABLES = ["AuditLog", "SubmissionValue", "ProductionCountEvent", "FormSubmission"];

export function defineDlrIdempotencySuite(provider: Provider): void {
  describe(`DLR idempotency on a real engine (${provider})`, () => {
    let db: DisposableDatabase;
    let clients: AnyPrismaClient[];
    let fixtures: Fixtures;
    let actorA: ProjectionActor;

    const deps = (i = 0) =>
      createProjectionDeps({ client: clients[i % clients.length], databaseUrl: db.url, now: () => TEST_NOW });
    const capture = (reportId = randomUUID()) =>
      buildDefectReportCapture({ now: CAPTURED_AT, lineKey: "1", reportId });
    const fg = (qty: number) => ({ [fgFieldLabel(1, "defectQty")]: String(qty) });
    const dlrRows = () =>
      db.client().formSubmission.findMany({ where: { formVersion: { formId: fixtures.forms.dlr.id } } });
    const board = async () => {
      const rows = await db.client().formSubmission.findMany({
        where: { formVersionId: fixtures.pmbVersion.id, productionDayKey: TEST_DAY, productionLineKey: "1" },
      });
      assert.equal(rows.length, 1);
      return rows[0]!;
    };
    const recordOf = async (id: string) => {
      const row = await db.client().formSubmission.findUniqueOrThrow({
        where: { id },
        include: { formVersion: { include: { fields: { select: { id: true, label: true } } } } },
      });
      return { ...row, formVersion: { formId: row.formVersion.formId, fields: row.formVersion.fields } };
    };

    before(async () => {
      db = await createDisposableDatabase(provider);
      clients = [db.client(), db.newClient()];
      fixtures = await createFixtures(db.client());
      const { userA } = fixtures.users;
      actorA = { id: userA.id, name: userA.fullName, role: userA.role };
    });

    after(async () => {
      await db?.cleanup();
    });

    beforeEach(async () => {
      for (const table of TABLES) {
        await db.client().$executeRawUnsafe(`DELETE FROM \`${table}\``);
      }
    });

    it("10 parallel submits with the same key create exactly one row", async () => {
      const c = capture();
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) => submitDefectReport({ capture: c, valuesByLabel: fg(3) }, actorA, deps(i))),
      );
      const rows = await dlrRows();
      assert.equal(rows.length, 1);
      assert.equal(rows[0]!.idempotencyKey, `dlr:${c.reportId}`);
      assert.ok(results.every((r) => r.submissionId === rows[0]!.id));
      assert.equal(results.filter((r) => r.status === "created").length, 1);
      assert.equal(results.filter((r) => r.status === "exists").length, 9);
      assert.equal(await readCell(db.client(), fixtures, (await board()).id, SLOT), "3");
    });

    it("different keys in parallel create N rows and the slot equals the sum", async () => {
      const quantities = [1, 2, 3, 4, 5];
      await Promise.all(
        quantities.map((qty, i) =>
          submitDefectReport({ capture: capture(), valuesByLabel: fg(qty) }, actorA, deps(i)),
        ),
      );
      assert.equal((await dlrRows()).length, quantities.length);
      assert.equal(await readCell(db.client(), fixtures, (await board()).id, SLOT), "15");
    });

    it("cancel, then a retry with the same key, returns the cancelled record", async () => {
      const c = capture();
      const first = await submitDefectReport({ capture: c, valuesByLabel: fg(4) }, actorA, deps());
      await updateDefectReport(
        { submission: await recordOf(first.submissionId), values: [], change: { mode: "cancel" } },
        actorA,
        deps(),
      );
      assert.equal(await readCell(db.client(), fixtures, (await board()).id, SLOT), "");

      const retry = await submitDefectReport({ capture: c, valuesByLabel: fg(4) }, actorA, deps());
      assert.equal(retry.status, "exists");
      assert.equal(retry.submissionId, first.submissionId);
      const rows = await dlrRows();
      assert.equal(rows.length, 1);
      assert.equal(rows[0]!.status, SubmissionStatus.CANCELLED);
      assert.equal(await readCell(db.client(), fixtures, (await board()).id, SLOT), "");
    });

    it("deleting a v2 DLR is rejected and the row remains; a v1 DLR still deletes", async () => {
      const created = await submitDefectReport({ capture: capture(), valuesByLabel: fg(2) }, actorA, deps());
      await assert.rejects(deleteSubmission(created.submissionId, db.client()), DefectReportDeleteBlockedError);
      assert.ok(await db.client().formSubmission.findUnique({ where: { id: created.submissionId } }));

      const v1 = await db.client().formSubmission.create({
        data: { formVersionId: fixtures.dlrV1.id, createdBy: actorA.id, updatedBy: actorA.id },
      });
      await deleteSubmission(v1.id, db.client());
      assert.equal(await db.client().formSubmission.findUnique({ where: { id: v1.id } }), null);
    });
  });
}
