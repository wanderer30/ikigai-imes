import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { SubmissionStatus } from "@prisma/client";
import { AuditAction } from "@/lib/constants/audit-actions";
import { CATEGORY_DEFECT_TEST_KEYS } from "@/lib/assembly/category-defect-report";
import { fgFieldLabel } from "@/lib/constants/defect-loss-report";
import { HEADER_FIELD_LABELS as PMB_LABELS, getSlotFieldLabel } from "@/lib/constants/management-board";
import { getDefectCategoryFieldLabel } from "@/lib/constants/production-control-record-assembly";
import { getProcessFieldLabel } from "@/lib/constants/production-control-record-assembly";
import { buildDefectReportCapture } from "@/lib/services/defect-report-capture";
import {
  selfHealDerivedBoards,
  submitDefectReport,
  updateDefectReport,
} from "@/lib/services/pmb-defect-projection.service";
import { createFakeAssemblyWorld } from "@/test-support/fake-assembly-db";
import {
  CategoryDefectRejectedError,
  cancelCategoryDefectReport,
  categoryDefectTable,
  changeCategoryDefectStatus,
  createCategoryDefectReport,
  loadCategoryDefectForm,
  updateCategoryDefectReport,
} from "./category-defect-report.service";

const DAY = "2026-10-02";
const SLOT = "8:15-9:00";
const OTHER = "9:00-10:00";
const SHIFT_2 = "19:00-20:00";
const Q = CATEGORY_DEFECT_TEST_KEYS.partsScratch;
const Q2 = CATEGORY_DEFECT_TEST_KEYS.purchaseScratch;
const Q3 = CATEGORY_DEFECT_TEST_KEYS.assemblyScratch;
const Q4 = "assembly-fg:mis-assembly" as const;
const actorA = { id: "user-a", name: "User A", role: "STANDARD_USER" };
const actorB = { id: "user-b", name: "User B", role: "STANDARD_USER" };
const admin = { id: "admin", name: "Admin", role: "ADMIN" };

function setup(options?: Parameters<typeof createFakeAssemblyWorld>[0]) {
  const fake = createFakeAssemblyWorld(options);
  return { ...fake, deps: fake.projectionDeps() };
}

function header(
  board: { values: Map<string, string> },
  values: { process?: string; lineNo?: string; partName?: string; partNo?: string },
) {
  const labels = {
    process: PMB_LABELS.process,
    lineNo: PMB_LABELS.lineNo,
    partName: PMB_LABELS.partName,
    partNo: PMB_LABELS.partNo,
  };
  for (const [key, label] of Object.entries(labels) as Array<[keyof typeof values, string]>) {
    if (values[key] !== undefined) board.values.set(`pmb-v1:${label}`, values[key]!);
  }
}

function fg(qty: number): Record<string, string> {
  return { [fgFieldLabel(1, "defectQty")]: String(qty) };
}

function capture(at = `${DAY}T08:30:00+08:00`) {
  return buildDefectReportCapture({ now: new Date(at), lineKey: "1", reportId: randomUUID() });
}

describe("category defect reports", () => {
  it("keeps a DLR-owned hour on the DLR total", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1", lineNo: "Line 1", process: "Assembly" });
    await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps);
    await assert.rejects(
      createCategoryDefectReport(
        { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 9 } },
        actorA,
        t.deps,
      ),
      (error: unknown) => error instanceof CategoryDefectRejectedError && /8:15-9:00/.test(error.message),
    );
    assert.equal(t.categoryReports().length, 0);
    assert.equal(t.cell(board.id, SLOT), "3");

    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: OTHER, quantities: { [Q]: 4 } },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "3");
    assert.equal(t.cell(board.id, OTHER), "4");
  });

  it("stores the sum of category reports and ignores another day, line, or slot", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const otherLine = t.insertBoard(DAY, "2");
    const otherDay = t.insertBoard("2026-10-01", "1");
    header(board, { partName: "Bracket", partNo: "BR-1", process: "Assembly" });
    header(otherLine, { partName: "Other", partNo: "O-1" });
    header(otherDay, { partName: "Yesterday", partNo: "Y-1" });
    t.setCell(board.id, OTHER, "7");

    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2, [Q2]: 1 } },
      actorA,
      t.deps,
    );
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q3]: 4 } },
      actorB,
      t.deps,
    );
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "2", slotLabel: SLOT, quantities: { [Q]: 8 } },
      actorA,
      t.deps,
    );
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: "2026-10-01", lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 6 } },
      actorA,
      t.deps,
    );

    assert.equal(t.cell(board.id, SLOT), "7");
    assert.equal(t.cell(board.id, OTHER), "7");
    assert.equal(t.cell(otherLine.id, SLOT), "8");
    assert.equal(
      t.categoryReports().find((report) => report.productionDayKey === "2026-10-01")?.quantities.find((row) => row.categoryKey === Q)?.quantity,
      6,
    );
    assert.equal(t.cell(otherDay.id, SLOT), "");
  });

  it("recalculates only the edited or cancelled hour and keeps a cancelled report", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    const first = await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2 } },
      actorA,
      t.deps,
    );
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: OTHER, quantities: { [Q]: 5 } },
      actorA,
      t.deps,
    );
    await updateCategoryDefectReport({ id: first.id, quantities: { [Q]: 3, [Q4]: 1 } }, actorB, t.deps);
    assert.equal(t.cell(board.id, SLOT), "4");
    assert.equal(t.cell(board.id, OTHER), "5");

    await cancelCategoryDefectReport(first.id, actorA, t.deps);
    const cancelled = t.categoryReports().find((report) => report.id === first.id);
    assert.equal(cancelled?.status, "CANCELLED");
    assert.ok((cancelled?.quantities.length ?? 0) > 0);
    assert.equal(t.cell(board.id, SLOT), "");
    assert.equal(t.cell(board.id, OTHER), "5");
  });

  it("blanks the hour when the last Defect Loss Report is cancelled and keeps that report", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    const created = await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps);
    assert.equal(t.cell(board.id, SLOT), "3");
    await updateDefectReport(
      { submission: {
          id: created.submissionId,
          idempotencyKey: t.world.store.subs.get(created.submissionId)?.idempotencyKey ?? null,
          productionDayKey: DAY,
          productionLineKey: "1",
          status: SubmissionStatus.PENDING,
          formVersion: { formId: "dlr", fields: [] },
        },
        values: [],
        change: { mode: "cancel" },
      },
      actorA,
      t.deps,
    );
    assert.equal(t.world.store.subs.get(created.submissionId)?.status, SubmissionStatus.CANCELLED);
    assert.equal(t.cell(board.id, SLOT), "");
  });

  it("uses the category sum after the last Defect Loss Report is cancelled", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2 } },
      actorA,
      t.deps,
    );
    const created = await submitDefectReport({ capture: capture(), valuesByLabel: fg(5) }, actorA, t.deps);
    assert.equal(t.cell(board.id, SLOT), "5");
    await updateDefectReport(
      {
        submission: {
          id: created.submissionId,
          idempotencyKey: t.world.store.subs.get(created.submissionId)?.idempotencyKey ?? null,
          productionDayKey: DAY,
          productionLineKey: "1",
          status: SubmissionStatus.PENDING,
          formVersion: { formId: "dlr", fields: [] },
        },
        values: [],
        change: { mode: "cancel" },
      },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "2");
    assert.equal(t.world.store.subs.get(created.submissionId)?.status, SubmissionStatus.CANCELLED);
  });

  it("splits PCR shifts and ignores a DLR-owned hour", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1", process: "Assembly", lineNo: "Line 1" });
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2 } },
      actorA,
      t.deps,
    );
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SHIFT_2, quantities: { [Q]: 3 } },
      actorA,
      t.deps,
    );
    await submitDefectReport({ capture: capture(), valuesByLabel: fg(9) }, actorA, t.deps);
    const rows = await categoryDefectTable(DAY, "1", t.deps);
    const partsScratch = rows.find((row) => row.key === Q);
    assert.equal(partsScratch?.shift1, 0);
    assert.equal(partsScratch?.shift2, 3);
    assert.equal(partsScratch?.total, 3);
    assert.equal(t.cell(board.id, SLOT), "9");
  });

  it("snapshots Part Name and Part No. from the board and ignores a client value", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1", lineNo: "", process: "Assembly" });
    const created = await createCategoryDefectReport(
      {
        reportId: randomUUID(),
        productionDayKey: DAY,
        lineKey: "1",
        slotLabel: SLOT,
        quantities: { [Q]: 1 },
        partName: "Client",
        partNo: "C-1",
      } as never,
      actorA,
      t.deps,
    );
    const report = t.categoryReports()[0];
    assert.equal(report?.partName, "Bracket");
    assert.equal(report?.partNo, "BR-1");
    assert.equal(report?.lineNo, "1");
    header(t.world.store.subs.get(board.id)!, { partName: "", partNo: "" });
    const viewed = await loadCategoryDefectForm(
      {
        productionDayKey: DAY,
        lineKey: "1",
        slotLabel: SLOT,
        reportId: created.id,
        viewerId: actorB.id,
        viewerIsAdmin: false,
      },
      t.deps,
    );
    assert.equal(viewed.partName, "Bracket");
    assert.equal(viewed.partNo, "BR-1");
    assert.match(viewed.message ?? "", /blank|kept|No Production Management Board/i);

    await assert.rejects(
      createCategoryDefectReport(
        { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: OTHER, quantities: { [Q]: 1 } },
        actorA,
        t.deps,
      ),
      CategoryDefectRejectedError,
    );
    assert.equal(t.categoryReports().length, 1);
  });

  it("rejects a new report when the board cannot fill Part Name or Part No.", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    await assert.rejects(
      createCategoryDefectReport(
        { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 1 } },
        actorA,
        t.deps,
      ),
      (error: unknown) => error instanceof CategoryDefectRejectedError && /Part Name/.test(error.message),
    );
    const missing = setup();
    await assert.rejects(
      createCategoryDefectReport(
        { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 1 } },
        actorA,
        missing.deps,
      ),
      CategoryDefectRejectedError,
    );
    assert.equal(t.categoryReports().length, 0);
    assert.equal(missing.categoryReports().length, 0);
  });

  it("returns the existing report for a duplicate idempotency key", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    const reportId = randomUUID();
    const first = await createCategoryDefectReport(
      { reportId, productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2 } },
      actorA,
      t.deps,
    );
    const retry = await createCategoryDefectReport(
      { reportId, productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 9 } },
      actorB,
      t.deps,
    );
    assert.equal(retry.status, "exists");
    assert.equal(retry.id, first.id);
    assert.equal(t.categoryReports().length, 1);
    assert.equal(t.cell(board.id, SLOT), "2");
    const audit = t.audits().find((row) => row.action === AuditAction.SUBMISSION_CREATED);
    assert.equal(audit?.entityName, "Category defect report · 8:15-9:00");
  });

  it("opens + Report onto the existing hour report quantities instead of a blank create", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    const created = await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2, [Q2]: 3 } },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "5");

    const blankHour = await loadCategoryDefectForm(
      {
        productionDayKey: DAY,
        lineKey: "1",
        slotLabel: OTHER,
        reportId: null,
        viewerId: actorA.id,
        viewerIsAdmin: false,
      },
      t.deps,
    );
    assert.equal(blankHour.report, null);

    const existing = await loadCategoryDefectForm(
      {
        productionDayKey: DAY,
        lineKey: "1",
        slotLabel: SLOT,
        reportId: null,
        viewerId: actorA.id,
        viewerIsAdmin: false,
      },
      t.deps,
    );
    assert.equal(existing.report?.id, created.id);
    assert.equal(existing.report?.quantities[Q], 2);
    assert.equal(existing.report?.quantities[Q2], 3);
    assert.equal(existing.report?.canEdit, true);
  });

  it("overwrites saved quantities and recalculates the hour without stacking", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    const created = await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2, [Q3]: 1 } },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "3");

    await updateCategoryDefectReport({ id: created.id, quantities: { [Q]: 0, [Q3]: 1 } }, actorA, t.deps);
    assert.equal(t.cell(board.id, SLOT), "1");
    assert.equal(
      t.categoryReports().find((report) => report.id === created.id)?.quantities.find((row) => row.categoryKey === Q)
        ?.quantity,
      0,
    );

    await updateCategoryDefectReport({ id: created.id, quantities: { [Q]: 5, [Q3]: 1 } }, actorA, t.deps);
    assert.equal(t.cell(board.id, SLOT), "6");

    await updateCategoryDefectReport(
      { id: created.id, quantities: { [Q]: 4, [Q2]: 2, [Q3]: 0 } },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "6");
    assert.equal(t.categoryReports().length, 1);

    await updateCategoryDefectReport(
      { id: created.id, quantities: { [Q]: 4, [Q2]: 2, [Q3]: 0 } },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "6");
    assert.equal(t.categoryReports().length, 1);
  });

  it("rejects blank and negative quantities, and allows all zeros", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    for (const quantities of [{ [Q]: "" }, { [Q]: -2 }] as const) {
      await assert.rejects(
        createCategoryDefectReport(
          { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities },
          actorA,
          t.deps,
        ),
        CategoryDefectRejectedError,
      );
    }
    const zero = await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 0 } },
      actorA,
      t.deps,
    );
    assert.ok(zero.id);
    assert.equal(t.cell(board.id, SLOT), "");
  });

  it("rejects an unauthorized edit, cancel, and status change", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    const created = await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2 } },
      actorA,
      t.deps,
    );
    await changeCategoryDefectStatus({ id: created.id, status: SubmissionStatus.DONE }, admin, t.deps);
    await assert.rejects(
      updateCategoryDefectReport({ id: created.id, quantities: { [Q]: 4 } }, actorA, t.deps),
      CategoryDefectRejectedError,
    );
    await assert.rejects(
      cancelCategoryDefectReport(created.id, actorA, t.deps),
      CategoryDefectRejectedError,
    );
    await assert.rejects(
      changeCategoryDefectStatus({ id: created.id, status: SubmissionStatus.PENDING }, actorA, t.deps),
      CategoryDefectRejectedError,
    );
    assert.equal(t.cell(board.id, SLOT), "2");
    await updateCategoryDefectReport({ id: created.id, quantities: { [Q]: 4 } }, admin, t.deps);
    assert.equal(t.cell(board.id, SLOT), "4");
    await assert.rejects(
      cancelCategoryDefectReport(created.id, actorB, t.deps),
      CategoryDefectRejectedError,
    );
    await cancelCategoryDefectReport(created.id, admin, t.deps);
    assert.equal(t.categoryReports()[0]?.status, "CANCELLED");
    assert.equal(t.cell(board.id, SLOT), "");
  });

  it("self-heals a DLR-owned hour and does not write an hour with no eligible DLR", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps);
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: OTHER, quantities: { [Q]: 2 } },
      actorA,
      t.deps,
    );
    t.setCell(board.id, SLOT, "99");
    t.setCell(board.id, OTHER, "99");
    const healed = await selfHealDerivedBoards(DAY, actorA, t.deps);
    assert.equal(healed.slotsChanged, 1);
    assert.equal(t.cell(board.id, SLOT), "3");
    assert.equal(t.cell(board.id, OTHER), "99");
  });

  it("does not change PCR fields when a category report is saved", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    const pcr = t.insert({
      formVersionId: "pcr-v1",
      productionDayKey: DAY,
      productionLineKey: "1",
      values: new Map([
        ["pcr-v1:" + getDefectCategoryFieldLabel("Mis-assembly", 1), "4"],
        ["pcr-v1:" + getProcessFieldLabel("PWB Press & Reflector", "defectQuantity"), "6"],
        ["pcr-v1:" + getProcessFieldLabel("Reflector Hand Press", "completedQuantity"), "11"],
      ]),
    });
    await createCategoryDefectReport(
      { reportId: randomUUID(), productionDayKey: DAY, lineKey: "1", slotLabel: SLOT, quantities: { [Q]: 2 } },
      actorA,
      t.deps,
    );
    const stored = t.world.store.subs.get(pcr.id)!.values;
    assert.equal(stored.get("pcr-v1:" + getDefectCategoryFieldLabel("Mis-assembly", 1)), "4");
    assert.equal(stored.get("pcr-v1:" + getProcessFieldLabel("PWB Press & Reflector", "defectQuantity")), "6");
    assert.equal(stored.get("pcr-v1:" + getProcessFieldLabel("Reflector Hand Press", "completedQuantity")), "11");
    assert.equal(
      t.world.store.subs.get(board.id)?.values.get(t.fieldId("pmb-v1", getSlotFieldLabel(OTHER, "Defective Qty"))) ?? "",
      "",
    );
    assert.equal(t.cell(board.id, SLOT), "2");
  });

  it("does not write a historical hour before report ownership", async () => {
    const t = setup({
      dlrV2PublishedAt: new Date("2026-10-14T10:39:39.110Z"),
      now: new Date("2026-10-15T09:00:00+08:00"),
    });
    const board = t.insertBoard("2026-10-13", "1");
    header(board, { partName: "Bracket", partNo: "BR-1" });
    t.setCell(board.id, SLOT, "8");
    const created = await createCategoryDefectReport(
      {
        reportId: randomUUID(),
        productionDayKey: "2026-10-13",
        lineKey: "1",
        slotLabel: SLOT,
        quantities: { [Q]: 2 },
      },
      actorA,
      t.deps,
    );
    assert.equal(created.projection, "legacy");
    assert.equal(t.cell(board.id, SLOT), "8");
    assert.equal(t.categoryReports().length, 1);
  });
});
