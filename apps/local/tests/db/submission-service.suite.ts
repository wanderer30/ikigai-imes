import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { SubmissionStatus, UserRole } from "@prisma/client";
import {
  HEADER_FIELD_LABELS as DLR_LABELS,
  fgFieldLabel,
} from "@/lib/constants/defect-loss-report";
import { HEADER_FIELD_LABELS as PMB_LABELS, getSlotFieldLabel } from "@/lib/constants/management-board";
import {
  ASSEMBLY_PROCESSES,
  DAY_SUMMARY_FIELD_LABELS,
  PCR_ASSEMBLY_FIELD_LABELS,
  getProcessFieldLabel,
} from "@/lib/constants/production-control-record-assembly";
import { buildDefectReportCapture } from "@/lib/services/defect-report-capture";
import { createProjectionDeps, submitDefectReport } from "@/lib/services/pmb-defect-projection.service";
import {
  PmbCreateBlockedError,
  createSubmission,
  createSubmissionServiceDeps,
  updateSubmission,
} from "@/lib/services/submission.service";
import { StatusConflictError } from "@/lib/submission-access";
import {
  createDisposableDatabase,
  type AnyPrismaClient,
  type DisposableDatabase,
  type Provider,
} from "./disposable-db";
import { TEST_DAY, TEST_NOW, createFixtures, insertBoard, type Fixtures } from "./fixtures";

const TABLES = ["AuditLog", "SubmissionValue", "ProductionCountEvent", "FormSubmission"];
const SLOT = "8:15-9:00";
const NEXT = "9:00-10:00";

async function resetTables(client: AnyPrismaClient) {
  for (const table of TABLES) await client.$executeRawUnsafe(`DELETE FROM \`${table}\``);
}

async function valuesByLabel(client: AnyPrismaClient, submissionId: string) {
  const rows = await client.submissionValue.findMany({
    where: { submissionId },
    select: { value: true, field: { select: { label: true } } },
  });
  return new Map(rows.map((r) => [r.field.label, r.value ?? ""]));
}

export function defineSubmissionServiceSuite(provider: Provider): void {
  describe(`submission service on a real engine (${provider})`, () => {
    let db: DisposableDatabase;
    let fixtures: Fixtures;

    const deps = () =>
      createSubmissionServiceDeps({
        client: db.client(),
        databaseUrl: db.url,
        now: () => TEST_NOW,
        retry: { sleep: async () => undefined },
      });
    const pmbField = (label: string) => fixtures.fieldIdOf(fixtures.pmbVersion, label);
    const slot = (s: string, field: Parameters<typeof getSlotFieldLabel>[1]) => pmbField(getSlotFieldLabel(s, field));
    const pmbBoards = () => db.client().formSubmission.findMany({ where: { formVersionId: fixtures.pmbVersion.id } });

    before(async () => {
      db = await createDisposableDatabase(provider);
      fixtures = await createFixtures(db.client());
    });

    after(async () => {
      await db?.cleanup();
    });

    beforeEach(async () => {
      await resetTables(db.client());
    });

    describe("PCR edit", () => {
      it("keeps the saved Production Date and source line, and saves other fields", async () => {
        const pcr = await db.client().formSubmission.create({
          data: {
            formVersionId: fixtures.pcrVersion.id,
            productionDayKey: TEST_DAY,
            productionLineKey: "1",
            createdBy: fixtures.users.userA.id,
            updatedBy: fixtures.users.userA.id,
            values: {
              create: [
                { fieldId: fixtures.fieldIdOf(fixtures.pcrVersion, PCR_ASSEMBLY_FIELD_LABELS.productionDate), value: TEST_DAY },
                { fieldId: fixtures.fieldIdOf(fixtures.pcrVersion, "Remarks"), value: "" },
              ],
            },
          },
        });
        for (const [userId, role] of [
          [fixtures.users.userB.id, UserRole.STANDARD_USER],
          [fixtures.users.admin.id, UserRole.ADMIN],
        ] as const) {
          await updateSubmission(
            pcr.id,
            {
              status: SubmissionStatus.PENDING,
              baseStatus: SubmissionStatus.PENDING,
              values: [
                { fieldId: fixtures.fieldIdOf(fixtures.pcrVersion, PCR_ASSEMBLY_FIELD_LABELS.productionDate), value: "2026-10-01" },
                { fieldId: fixtures.fieldIdOf(fixtures.pcrVersion, "Remarks"), value: `by ${role}` },
              ],
            },
            userId,
            role,
            deps(),
          );
          const values = await valuesByLabel(db.client(), pcr.id);
          assert.equal(values.get(PCR_ASSEMBLY_FIELD_LABELS.productionDate), TEST_DAY);
          assert.equal(values.get("Remarks"), `by ${role}`);
          const row = await db.client().formSubmission.findUniqueOrThrow({ where: { id: pcr.id } });
          assert.equal(row.productionLineKey, "1");
          assert.equal(row.productionDayKey, TEST_DAY);
        }
      });

      it("validates counts, keeps a decimal Break Time and recalculates totals on the server", async () => {
        const pcrField = (label: string) => fixtures.fieldIdOf(fixtures.pcrVersion, label);
        const [p1, p2] = ASSEMBLY_PROCESSES;
        const L = {
          s1Completed: getProcessFieldLabel(p1, "completedQuantity"),
          s1Total: getProcessFieldLabel(p1, "totalCompletedQuantity"),
          s1Break: getProcessFieldLabel(p1, "breakTimeMinutes"),
          s2Completed: getProcessFieldLabel(p2, "completedQuantity"),
          s2Defect: getProcessFieldLabel(p2, "defectQuantity"),
          plan: PCR_ASSEMBLY_FIELD_LABELS.productionPlanQuantity,
        };
        const pcr = await db.client().formSubmission.create({
          data: {
            formVersionId: fixtures.pcrVersion.id,
            productionDayKey: TEST_DAY,
            productionLineKey: "1",
            createdBy: fixtures.users.userA.id,
            updatedBy: fixtures.users.userA.id,
            values: {
              create: [
                { fieldId: pcrField(PCR_ASSEMBLY_FIELD_LABELS.productionDate), value: TEST_DAY },
                { fieldId: pcrField(L.s1Completed), value: "30" },
              ],
            },
          },
        });
        const save = (values: Record<string, string>) =>
          updateSubmission(
            pcr.id,
            {
              status: SubmissionStatus.PENDING,
              baseStatus: SubmissionStatus.PENDING,
              values: Object.entries(values).map(([label, value]) => ({ fieldId: pcrField(label), value })),
            },
            fixtures.users.userA.id,
            UserRole.STANDARD_USER,
            deps(),
          );

        await save({
          [L.s2Completed]: "020",
          [L.s2Defect]: "2",
          [L.s1Break]: "7.5",
          [L.plan]: "100",
          [L.s1Total]: "999",
          [DAY_SUMMARY_FIELD_LABELS.totalCompleted]: "1.5",
        });
        let values = await valuesByLabel(db.client(), pcr.id);
        assert.equal(values.get(L.s2Completed), "20");
        assert.equal(values.get(L.s1Break), "7.5");
        assert.equal(values.get(L.plan), "100");
        assert.equal(values.get(L.s1Total), "30");
        assert.equal(values.get(DAY_SUMMARY_FIELD_LABELS.totalCompleted), "50");
        assert.equal(values.get(DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity), "2");

        for (const raw of ["1.5", "-1", "1e3", "0x10"]) {
          await assert.rejects(save({ [L.s2Completed]: raw }), /must be a whole number/, raw);
        }
        values = await valuesByLabel(db.client(), pcr.id);
        assert.equal(values.get(L.s2Completed), "20");
        assert.equal(values.get(DAY_SUMMARY_FIELD_LABELS.totalCompleted), "50");
      });
    });

    describe("PMB generic create", () => {
      const createPmb = (values: Record<string, string>, userId: string, role: UserRole) =>
        createSubmission(
          {
            formVersionId: fixtures.pmbVersion.id,
            values: Object.entries(values).map(([fieldId, value]) => ({ fieldId, value })),
          },
          userId,
          role,
          deps(),
        );

      it("strips forged server-owned fields and recalculates sums", async () => {
        const created = await createPmb(
          {
            [pmbField(PMB_LABELS.date)]: TEST_DAY,
            [pmbField(PMB_LABELS.lineNo)]: "1",
            [slot(SLOT, "Plan Quantity")]: "10",
            [slot(NEXT, "Plan Quantity")]: "5",
            [slot(SLOT, "Actual Quantity")]: "999",
            [slot(SLOT, "Actual Sum")]: "999",
            [slot(SLOT, "Difference")]: "999",
            [slot(SLOT, "Difference Sum")]: "999",
          },
          fixtures.users.userA.id,
          UserRole.STANDARD_USER,
        );
        const values = await valuesByLabel(db.client(), created.id);
        assert.equal(values.get(getSlotFieldLabel(SLOT, "Actual Quantity")) ?? "", "");
        assert.equal(values.get(getSlotFieldLabel(SLOT, "Plan Sum")), "10");
        assert.equal(values.get(getSlotFieldLabel(NEXT, "Plan Sum")), "15");
        assert.notEqual(values.get(getSlotFieldLabel(SLOT, "Actual Sum")), "999");
        assert.notEqual(values.get(getSlotFieldLabel(SLOT, "Difference")), "999");
        const row = await db.client().formSubmission.findUniqueOrThrow({ where: { id: created.id } });
        assert.equal(row.productionDayKey, TEST_DAY);
        assert.equal(row.productionLineKey, "1");
      });

      it("rejects any date other than the current production day", async () => {
        for (const date of ["2026-10-04", "2026-10-06", "2025-01-01"]) {
          await assert.rejects(
            createPmb({ [pmbField(PMB_LABELS.date)]: date, [pmbField(PMB_LABELS.lineNo)]: "1" }, fixtures.users.admin.id, UserRole.ADMIN),
            PmbCreateBlockedError,
            date,
          );
        }
        assert.equal((await pmbBoards()).length, 0);
      });

      it("rejects an unknown line for standard users; admins may add a valid new line", async () => {
        await assert.rejects(
          createPmb({ [pmbField(PMB_LABELS.date)]: TEST_DAY, [pmbField(PMB_LABELS.lineNo)]: "L9" }, fixtures.users.userA.id, UserRole.STANDARD_USER),
          PmbCreateBlockedError,
        );
        for (const bad of ["<script>", "a/b", " -x", "x".repeat(33)]) {
          await assert.rejects(
            createPmb({ [pmbField(PMB_LABELS.date)]: TEST_DAY, [pmbField(PMB_LABELS.lineNo)]: bad }, fixtures.users.admin.id, UserRole.ADMIN),
            PmbCreateBlockedError,
            bad,
          );
        }
        assert.equal((await pmbBoards()).length, 0);

        const created = await createPmb(
          { [pmbField(PMB_LABELS.date)]: TEST_DAY, [pmbField(PMB_LABELS.lineNo)]: " L9 " },
          fixtures.users.admin.id,
          UserRole.ADMIN,
        );
        const row = await db.client().formSubmission.findUniqueOrThrow({ where: { id: created.id } });
        assert.equal(row.productionLineKey, "L9");
      });
    });

    describe("PMB edit", () => {
      it("saves a default-line board whose Line No. is blank", async () => {
        const board = await insertBoard(db.client(), fixtures, {
          dayKey: TEST_DAY,
          lineKey: null,
          createdBy: fixtures.users.userA.id,
          values: { [PMB_LABELS.date]: TEST_DAY, [PMB_LABELS.lineNo]: "" },
        });
        await updateSubmission(
          board.id,
          {
            status: SubmissionStatus.PENDING,
            baseStatus: SubmissionStatus.PENDING,
            values: [
              { fieldId: pmbField(PMB_LABELS.lineNo), value: "" },
              { fieldId: slot(SLOT, "Plan Quantity"), value: "12" },
            ],
            baseValues: [
              { fieldId: pmbField(PMB_LABELS.lineNo), value: "" },
              { fieldId: slot(SLOT, "Plan Quantity"), value: "" },
            ],
          },
          fixtures.users.userB.id,
          UserRole.STANDARD_USER,
          deps(),
        );
        const values = await valuesByLabel(db.client(), board.id);
        assert.equal(values.get(getSlotFieldLabel(SLOT, "Plan Quantity")), "12");
        assert.equal(values.get(getSlotFieldLabel(SLOT, "Plan Sum")), "12");
      });

      it("rejects a non-whole Plan Quantity and stores a normalized one", async () => {
        const board = await insertBoard(db.client(), fixtures, {
          dayKey: TEST_DAY,
          lineKey: "1",
          createdBy: fixtures.users.userA.id,
          values: { [PMB_LABELS.date]: TEST_DAY, [PMB_LABELS.lineNo]: "1" },
        });
        const save = (value: string) =>
          updateSubmission(
            board.id,
            {
              status: SubmissionStatus.PENDING,
              baseStatus: SubmissionStatus.PENDING,
              values: [{ fieldId: slot(SLOT, "Plan Quantity"), value }],
              baseValues: [{ fieldId: slot(SLOT, "Plan Quantity"), value: "" }],
            },
            fixtures.users.userA.id,
            UserRole.STANDARD_USER,
            deps(),
          );
        for (const raw of ["1.5", "-1", "1e3", "0x10"]) {
          await assert.rejects(save(raw), /must be a whole number/, raw);
        }
        assert.equal((await valuesByLabel(db.client(), board.id)).get(getSlotFieldLabel(SLOT, "Plan Quantity")) ?? "", "");
        await save("007");
        const values = await valuesByLabel(db.client(), board.id);
        assert.equal(values.get(getSlotFieldLabel(SLOT, "Plan Quantity")), "7");
        assert.equal(values.get(getSlotFieldLabel(SLOT, "Plan Sum")), "7");
      });

      it("a stale save never overwrites a newer status (admin and standard user)", async () => {
        const board = await insertBoard(db.client(), fixtures, {
          dayKey: TEST_DAY,
          lineKey: "1",
          createdBy: fixtures.users.userA.id,
          values: { [PMB_LABELS.date]: TEST_DAY, [PMB_LABELS.lineNo]: "1" },
        });
        const save = (userId: string, role: UserRole, status: SubmissionStatus, value: string) =>
          updateSubmission(
            board.id,
            {
              status,
              baseStatus: SubmissionStatus.PENDING,
              values: [{ fieldId: pmbField(PMB_LABELS.partName), value }],
              baseValues: [{ fieldId: pmbField(PMB_LABELS.partName), value: "" }],
            },
            userId,
            role,
            deps(),
          );

        await db.client().formSubmission.update({ where: { id: board.id }, data: { status: SubmissionStatus.NEEDS_REVISION } });
        const result = await save(fixtures.users.admin.id, UserRole.ADMIN, SubmissionStatus.PENDING, "A");
        assert.equal(result.status, SubmissionStatus.NEEDS_REVISION);
        assert.equal(result.previousStatus, SubmissionStatus.NEEDS_REVISION);

        await assert.rejects(
          save(fixtures.users.admin.id, UserRole.ADMIN, SubmissionStatus.DONE, "A"),
          StatusConflictError,
        );

        const asUser = await updateSubmission(
          board.id,
          {
            status: SubmissionStatus.DONE,
            baseStatus: SubmissionStatus.NEEDS_REVISION,
            values: [{ fieldId: pmbField(PMB_LABELS.partName), value: "B" }],
            baseValues: [{ fieldId: pmbField(PMB_LABELS.partName), value: "A" }],
          },
          fixtures.users.userB.id,
          UserRole.STANDARD_USER,
          deps(),
        );
        assert.equal(asUser.status, SubmissionStatus.NEEDS_REVISION);
        assert.equal((await valuesByLabel(db.client(), board.id)).get(PMB_LABELS.partName), "B");
      });
    });

    describe("DLR v2 edit through the Records path", () => {
      it("does not create a board when today's board does not exist", async () => {
        const created = await submitDefectReport(
          {
            capture: buildDefectReportCapture({
              now: new Date(`${TEST_DAY}T08:30:00+08:00`),
              lineKey: "1",
              reportId: randomUUID(),
            }),
            valuesByLabel: { [fgFieldLabel(1, "defectQty")]: "3" },
          },
          { id: fixtures.users.userA.id, name: "A", role: "STANDARD_USER" },
          createProjectionDeps({ client: db.client(), databaseUrl: db.url, now: () => TEST_NOW }),
        );
        await db.client().submissionValue.deleteMany({ where: { submission: { formVersionId: fixtures.pmbVersion.id } } });
        await db.client().formSubmission.deleteMany({ where: { formVersionId: fixtures.pmbVersion.id } });

        await updateSubmission(
          created.submissionId,
          {
            status: SubmissionStatus.PENDING,
            baseStatus: SubmissionStatus.PENDING,
            values: [{ fieldId: fixtures.fieldIdOf(fixtures.dlrV2!, fgFieldLabel(1, "defectQty")), value: "5" }],
          },
          fixtures.users.userB.id,
          UserRole.STANDARD_USER,
          deps(),
        );
        assert.equal((await pmbBoards()).length, 0);
        const values = await valuesByLabel(db.client(), created.submissionId);
        assert.equal(values.get(fgFieldLabel(1, "defectQty")), "5");
        assert.equal(values.get(DLR_LABELS.fgOverallTotal), "5");
      });
    });
  });

  describe(`legacy (v1) DLR on a real engine (${provider})`, () => {
    let db: DisposableDatabase;
    let fixtures: Fixtures;

    const deps = () =>
      createSubmissionServiceDeps({
        client: db.client(),
        databaseUrl: db.url,
        now: () => TEST_NOW,
        retry: { sleep: async () => undefined },
      });
    const field = (label: string) => fixtures.fieldIdOf(fixtures.dlrV1, label);
    const header = () => [
      { fieldId: field(DLR_LABELS.datePrepared), value: TEST_DAY },
      { fieldId: field(DLR_LABELS.partName), value: "Bracket" },
      { fieldId: field(DLR_LABELS.partNumber), value: "P-1" },
      { fieldId: field(DLR_LABELS.lineNo), value: "1" },
      { fieldId: field(DLR_LABELS.productionDate), value: TEST_DAY },
      { fieldId: field(DLR_LABELS.shift), value: "1st" },
    ];

    before(async () => {
      db = await createDisposableDatabase(provider);
      fixtures = await createFixtures(db.client(), { dlrV2PublishedAt: null });
    });

    after(async () => {
      await db?.cleanup();
    });

    beforeEach(async () => {
      await resetTables(db.client());
    });

    const createV1 = (quantities: Record<string, string>, extra: Array<{ fieldId: string; value: string }> = []) =>
      createSubmission(
        {
          formVersionId: fixtures.dlrV1.id,
          values: [
            ...header(),
            ...Object.entries(quantities).map(([label, value]) => ({ fieldId: field(label), value })),
            ...extra,
          ],
        },
        fixtures.users.userA.id,
        UserRole.STANDARD_USER,
        deps(),
      );

    it("create recalculates Totals on the server and normalizes quantities", async () => {
      const created = await createV1(
        { [fgFieldLabel(1, "defectQty")]: "007", [fgFieldLabel(2, "defectQty")]: "3" },
        [
          { fieldId: field(fgFieldLabel(1, "total")), value: "999" },
          { fieldId: field(DLR_LABELS.fgOverallTotal), value: "999" },
        ],
      );
      const values = await valuesByLabel(db.client(), created.id);
      assert.equal(values.get(fgFieldLabel(1, "defectQty")), "7");
      assert.equal(values.get(fgFieldLabel(1, "total")), "7");
      assert.equal(values.get(fgFieldLabel(2, "total")), "3");
      assert.equal(values.get(DLR_LABELS.fgOverallTotal), "10");
    });

    it("create rejects non-whole-number quantities", async () => {
      for (const raw of ["1.5", "1e3", "0x10", "-1", "+1"]) {
        await assert.rejects(createV1({ [fgFieldLabel(1, "defectQty")]: raw }), /whole numbers/, raw);
      }
      assert.equal(await db.client().formSubmission.count(), 0);
    });

    it("edit validates every submitted quantity and recalculates Totals", async () => {
      const created = await createV1({ [fgFieldLabel(1, "defectQty")]: "2" });

      const edit = (fg1: string, fg2: string) =>
        updateSubmission(
          created.id,
          {
            status: SubmissionStatus.PENDING,
            baseStatus: SubmissionStatus.PENDING,
            values: [
              ...header(),
              { fieldId: field(fgFieldLabel(1, "defectQty")), value: fg1 },
              { fieldId: field(fgFieldLabel(2, "defectQty")), value: fg2 },
              { fieldId: field(DLR_LABELS.fgOverallTotal), value: "999" },
            ],
          },
          fixtures.users.userA.id,
          UserRole.STANDARD_USER,
          deps(),
        );

      await edit("04", "1");
      let values = await valuesByLabel(db.client(), created.id);
      assert.equal(values.get(fgFieldLabel(1, "defectQty")), "4");
      assert.equal(values.get(fgFieldLabel(2, "defectQty")), "1");
      assert.equal(values.get(fgFieldLabel(1, "total")), "4");
      assert.equal(values.get(DLR_LABELS.fgOverallTotal), "5");

      for (const raw of ["2.5", "1.0", "-1", "1e3", "0x10"]) {
        await assert.rejects(edit("4", raw), /whole numbers/, raw);
      }
      values = await valuesByLabel(db.client(), created.id);
      assert.equal(values.get(fgFieldLabel(2, "defectQty")), "1");
      assert.equal(values.get(DLR_LABELS.fgOverallTotal), "5");
    });

    it("a standard user's edit is rejected once the record is Done", async () => {
      const created = await createV1({ [fgFieldLabel(1, "defectQty")]: "2" });
      await db.client().formSubmission.update({ where: { id: created.id }, data: { status: SubmissionStatus.DONE } });
      await assert.rejects(
        updateSubmission(
          created.id,
          {
            status: SubmissionStatus.PENDING,
            baseStatus: SubmissionStatus.PENDING,
            values: [...header(), { fieldId: field(fgFieldLabel(1, "defectQty")), value: "9" }],
          },
          fixtures.users.userA.id,
          UserRole.STANDARD_USER,
          deps(),
        ),
        /permission to edit/,
      );
      const values = await valuesByLabel(db.client(), created.id);
      assert.equal(values.get(fgFieldLabel(1, "defectQty")), "2");
    });
  });
}
