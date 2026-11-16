import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { SubmissionStatus } from "@prisma/client";
import { AuditAction } from "@/lib/constants/audit-actions";
import {
  DLR_V2_FIELD_LABELS,
  HEADER_FIELD_LABELS as DLR_LABELS,
  SHIFT_OPTIONS,
  fgFieldLabel,
  ipFieldLabel,
} from "@/lib/constants/defect-loss-report";
import { HEADER_FIELD_LABELS as PMB_LABELS, getSlotFieldLabel } from "@/lib/constants/management-board";
import { buildDefectReportCapture } from "@/lib/services/defect-report-capture";
import { StatusConflictError } from "@/lib/submission-access";
import { createFakeAssemblyWorld } from "@/test-support/fake-assembly-db";
import {
  DefectReportForbiddenError,
  DefectReportUnavailableError,
  DefectReportValidationError,
  INVALID_DESTINATION_SLOT_MESSAGE,
  SLOT_MOVE_UNAVAILABLE_MESSAGE,
  StaleRecordError,
  getDlrV2Context,
  isDerivedBoard,
  isLegacyDefectReportCreateBlocked,
  isV2DefectReport,
  selfHealDerivedBoards,
  submitDefectReport,
  updateDefectReport,
  type DefectReportRecord,
} from "./pmb-defect-projection.service";

const DAY = "2026-10-02";
const LEGACY_DAY = "2026-10-01";
const SLOT = "8:15-9:00";
const actorA = { id: "user-a", name: "User A", role: "STANDARD_USER" };
const actorB = { id: "user-b", name: "User B", role: "STANDARD_USER" };
const adminActor = { id: "admin", name: "Admin", role: "ADMIN" };

function capture(at = `${DAY}T08:30:00+08:00`, lineKey: string | null = "1", reportId = randomUUID()) {
  return buildDefectReportCapture({ now: new Date(at), lineKey, reportId });
}

function setPmbHeader(
  board: { values: Map<string, string> },
  header: { process?: string; lineNo?: string; partName?: string; partNo?: string },
) {
  const labels = {
    process: PMB_LABELS.process,
    lineNo: PMB_LABELS.lineNo,
    partName: PMB_LABELS.partName,
    partNo: PMB_LABELS.partNo,
  };
  for (const [key, label] of Object.entries(labels) as Array<[keyof typeof header, string]>) {
    if (header[key] !== undefined) board.values.set(`pmb-v1:${label}`, header[key]!);
  }
}

function fg(...quantities: number[]): Record<string, string> {
  const values: Record<string, string> = {};
  quantities.forEach((qty, i) => {
    values[fgFieldLabel(i + 1, "defectQty")] = String(qty);
  });
  return values;
}

function setup(options?: Parameters<typeof createFakeAssemblyWorld>[0]) {
  const fake = createFakeAssemblyWorld(options);
  const deps = fake.projectionDeps();
  const dlrFields = fake.world.forms.find((f) => f.id === "dlr")!.versions.at(-1)!.fields;
  const valueOf = (submissionId: string, label: string) =>
    fake.world.store.subs.get(submissionId)?.values.get(`dlr-v2:${label}`) ?? "";
  const record = (id: string): DefectReportRecord => {
    const sub = fake.world.store.subs.get(id)!;
    return {
      id,
      idempotencyKey: sub.idempotencyKey,
      productionDayKey: sub.productionDayKey,
      productionLineKey: sub.productionLineKey,
      status: sub.status as SubmissionStatus,
      formVersion: { formId: "dlr", fields: dlrFields },
    };
  };
  const edit = (id: string, byLabel: Record<string, string>) =>
    Object.entries(byLabel).map(([label, value]) => ({ fieldId: `dlr-v2:${label}`, value }));
  const dlrRows = () => fake.submissions().filter((s) => s.formId === "dlr");
  return { ...fake, deps, valueOf, record, edit, dlrRows };
}

describe("submitDefectReport", () => {
  it("creates one DLR with captured fields and projects its FG total onto the derived slot", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const boardUpdatedAt = board.updatedAt;
    const c = capture();

    const result = await submitDefectReport(
      {
        capture: c,
        valuesByLabel: {
          ...fg(2, 3),
          [DLR_V2_FIELD_LABELS.pmbSlot]: "tampered",
          [DLR_LABELS.lineNo]: "tampered",
          [DLR_LABELS.fgOverallTotal]: "999",
        },
      },
      actorA,
      t.deps,
    );

    assert.equal(result.status, "created");
    assert.equal(result.projection, "applied");
    assert.equal(result.slotLabel, SLOT);
    assert.equal(t.cell(board.id, SLOT), "5");
    assert.equal(t.world.store.subs.get(board.id)!.updatedAt, boardUpdatedAt);

    const id = result.submissionId;
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.reportedAt), c.reportedAt);
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
    assert.equal(t.valueOf(id, DLR_LABELS.productionDate), DAY);
    assert.equal(t.valueOf(id, DLR_LABELS.shift), SHIFT_OPTIONS[0].value);
    assert.equal(t.valueOf(id, DLR_LABELS.lineNo), "1");
    assert.equal(t.valueOf(id, DLR_LABELS.fgOverallTotal), "5");

    const audit = t.audits().find((a) => a.action === AuditAction.PMB_DEFECT_RECALCULATED);
    assert.ok(audit);
    assert.equal(audit.entityId, board.id);
  });

  it("adds a second event in the same slot", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    await submitDefectReport({ capture: capture(), valuesByLabel: fg(2) }, actorA, t.deps);
    await submitDefectReport({ capture: capture(), valuesByLabel: fg(4) }, actorB, t.deps);
    assert.equal(t.cell(board.id, SLOT), "6");
    assert.equal(t.dlrRows().length, 2);
  });

  it("returns the existing record for a repeated reportId without applying different values", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const c = capture();
    const first = await submitDefectReport({ capture: c, valuesByLabel: fg(2) }, actorA, t.deps);
    const retry = await submitDefectReport({ capture: c, valuesByLabel: fg(9) }, actorA, t.deps);
    assert.equal(retry.status, "exists");
    assert.equal(retry.submissionId, first.submissionId);
    assert.equal(t.cell(board.id, SLOT), "2");
    assert.equal(t.dlrRows().length, 1);
  });

  it("rejects another user's reportId", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    const c = capture();
    await submitDefectReport({ capture: c, valuesByLabel: fg(2) }, actorA, t.deps);
    await assert.rejects(
      submitDefectReport({ capture: c, valuesByLabel: fg(2) }, actorB, t.deps),
      DefectReportForbiddenError,
    );
  });

  it("falls back to the existing record when a racing insert hits the unique key (P2002)", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const c = capture();
    t.world.hooks.beforeTransaction = () => {
      t.world.hooks.beforeTransaction = null;
      t.insert({
        id: "racing",
        formVersionId: "dlr-v2",
        idempotencyKey: `dlr:${c.reportId}`,
        productionDayKey: DAY,
        productionLineKey: "1",
      });
    };
    t.world.hooks.hideNextTxKeyLookup = true;

    const result = await submitDefectReport({ capture: c, valuesByLabel: fg(2) }, actorA, t.deps);
    assert.equal(result.status, "exists");
    assert.equal(result.submissionId, "racing");
    assert.equal(t.dlrRows().length, 1);
    assert.equal(t.cell(board.id, SLOT), "");
  });

  it("gives a new reportId its own record", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    const a = await submitDefectReport({ capture: capture(), valuesByLabel: fg(1) }, actorA, t.deps);
    const b = await submitDefectReport({ capture: capture(), valuesByLabel: fg(1) }, actorA, t.deps);
    assert.notEqual(a.submissionId, b.submissionId);
  });

  it("requires a defect quantity and rejects negatives", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    await assert.rejects(
      submitDefectReport({ capture: capture(), valuesByLabel: {} }, actorA, t.deps),
      DefectReportValidationError,
    );
    await assert.rejects(
      submitDefectReport({ capture: capture(), valuesByLabel: fg(-1) }, actorA, t.deps),
      DefectReportValidationError,
    );
  });

  describe("required fields", () => {
    const seededRequired = [
      DLR_LABELS.datePrepared,
      DLR_LABELS.partName,
      DLR_LABELS.partNumber,
      DLR_LABELS.lineNo,
      DLR_LABELS.productionDate,
      DLR_LABELS.shift,
      DLR_V2_FIELD_LABELS.reportedAt,
      DLR_V2_FIELD_LABELS.pmbSlot,
    ];
    it("rejects a missing Part Name without creating a record or changing the board", async () => {
      const t = setup({ dlrRequiredLabels: seededRequired });
      const board = t.insertBoard(DAY, "1");
      await assert.rejects(
        submitDefectReport(
          { capture: capture(), valuesByLabel: { ...fg(2), [DLR_LABELS.partNumber]: "BR-100" } },
          actorA,
          t.deps,
        ),
        (error: unknown) =>
          error instanceof DefectReportValidationError && error.message.includes(DLR_LABELS.partName),
      );
      assert.equal(t.dlrRows().length, 0);
      assert.equal(t.cell(board.id, SLOT), "");
    });

    it("rejects a blank Part Number", async () => {
      const t = setup({ dlrRequiredLabels: seededRequired });
      t.insertBoard(DAY, "1");
      await assert.rejects(
        submitDefectReport(
          {
            capture: capture(),
            valuesByLabel: { ...fg(2), [DLR_LABELS.partName]: "Bracket", [DLR_LABELS.partNumber]: "" },
          },
          actorA,
          t.deps,
        ),
        (error: unknown) =>
          error instanceof DefectReportValidationError && error.message.includes(DLR_LABELS.partNumber),
      );
      assert.equal(t.dlrRows().length, 0);
    });

    it("stores Part Name and Part Number from the PMB, not the client, and fills Date Prepared", async () => {
      const t = setup({ dlrRequiredLabels: seededRequired });
      const board = t.insertBoard(DAY, "1");
      setPmbHeader(board, { partName: "Bracket", partNo: "BR-100", lineNo: "Line 1", process: "Assembly" });
      const result = await submitDefectReport(
        {
          capture: capture(),
          valuesByLabel: {
            ...fg(2),
            [DLR_LABELS.partName]: "Client part",
            [DLR_LABELS.partNumber]: "CLIENT",
            [DLR_LABELS.lineNo]: "Client line",
            [DLR_LABELS.datePrepared]: "",
          },
        },
        actorA,
        t.deps,
      );
      assert.equal(result.status, "created");
      assert.equal(t.valueOf(result.submissionId, DLR_LABELS.partName), "Bracket");
      assert.equal(t.valueOf(result.submissionId, DLR_LABELS.partNumber), "BR-100");
      assert.equal(t.valueOf(result.submissionId, DLR_LABELS.lineNo), "Line 1");
      assert.equal(t.valueOf(result.submissionId, DLR_LABELS.datePrepared), DAY);
      assert.equal(t.cell(board.id, SLOT), "2");
    });
  });

  describe("PMB metadata", () => {
    it("uses the report's day and line, not another board", async () => {
      const t = setup();
      const board = t.insertBoard(DAY, "1");
      setPmbHeader(board, { partName: "Bracket", partNo: "K2V", lineNo: "Line 1", process: "Test" });
      const otherDay = t.insertBoard("2026-10-03", "1");
      setPmbHeader(otherDay, { partName: "Tomorrow", partNo: "T-1" });
      const otherLine = t.insertBoard(DAY, "2");
      setPmbHeader(otherLine, { partName: "Other line", partNo: "L-2" });
      const result = await submitDefectReport(
        {
          capture: capture(),
          valuesByLabel: { ...fg(1), [DLR_LABELS.partName]: "Client", [DLR_LABELS.partNumber]: "C-1" },
        },
        actorA,
        t.deps,
      );
      assert.equal(t.valueOf(result.submissionId, DLR_LABELS.partName), "Bracket");
      assert.equal(t.valueOf(result.submissionId, DLR_LABELS.partNumber), "K2V");
      assert.equal(t.valueOf(result.submissionId, DLR_LABELS.lineNo), "Line 1");
    });

    it("keeps a historical part name when that day's board is gone", async () => {
      const t = setup();
      const board = t.insertBoard(DAY, "1");
      setPmbHeader(board, { partName: "Bracket", partNo: "K2V", lineNo: "Line 1" });
      const id = (
        await submitDefectReport({ capture: capture(), valuesByLabel: fg(2) }, actorA, t.deps)
      ).submissionId;
      t.world.store.subs.delete(board.id);
      await updateDefectReport(
        {
          submission: t.record(id),
          values: t.edit(id, { ...fg(2), [DLR_LABELS.partName]: "", [DLR_LABELS.partNumber]: "Spoof" }),
          change: { mode: "edit", status: SubmissionStatus.PENDING },
        },
        actorA,
        t.deps,
      );
      assert.equal(t.valueOf(id, DLR_LABELS.partName), "Bracket");
      assert.equal(t.valueOf(id, DLR_LABELS.partNumber), "K2V");
      assert.equal(t.valueOf(id, DLR_LABELS.lineNo), "Line 1");
    });

    it("rejects a new report when the PMB has no Part Name", async () => {
      const t = setup({
        dlrRequiredLabels: [DLR_LABELS.partName, DLR_LABELS.partNumber],
      });
      t.insertBoard(DAY, "1");
      await assert.rejects(
        submitDefectReport(
          { capture: capture(), valuesByLabel: { ...fg(1), [DLR_LABELS.partName]: "Client" } },
          actorA,
          t.deps,
        ),
        (error: unknown) =>
          error instanceof DefectReportValidationError &&
          error.message.includes("Part Name") &&
          /Production Management Board/.test(error.message),
      );
      assert.equal(t.dlrRows().length, 0);
    });
  });

  it("stores an IP-only event in the PMB cell", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const result = await submitDefectReport(
      { capture: capture(), valuesByLabel: { [ipFieldLabel(1, "defectQty")]: "7" } },
      actorA,
      t.deps,
    );
    assert.equal(result.status, "created");
    assert.equal(result.projection, "applied");
    assert.equal(t.cell(board.id, SLOT), "7");
  });

  it("never writes a legacy board", async () => {
    const t = setup();
    const board = t.insertBoard(LEGACY_DAY, "1");
    t.setCell(board.id, SLOT, "5");
    const result = await submitDefectReport(
      { capture: capture(`${LEGACY_DAY}T08:30:00+08:00`), valuesByLabel: fg(3) },
      actorA,
      t.deps,
    );
    assert.equal(result.status, "created");
    assert.equal(result.projection, "legacy");
    assert.equal(t.cell(board.id, SLOT), "5");
  });

  it("stores the event when a past day has no board", async () => {
    const t = setup();
    const result = await submitDefectReport(
      { capture: capture("2026-10-01T20:30:00+08:00"), valuesByLabel: fg(3) },
      actorA,
      t.deps,
    );
    assert.equal(result.projection, "no-board");
    assert.equal(t.dlrRows().length, 1);
    assert.equal(t.findBoard("2026-10-01", "1"), null);
  });

  it("is unavailable until the v2 form is installed", async () => {
    const t = setup({ dlrV2PublishedAt: null });
    await assert.rejects(
      submitDefectReport({ capture: capture(), valuesByLabel: fg(1) }, actorA, t.deps),
      DefectReportUnavailableError,
    );
  });

  it("rolls back the DLR and the cell when the transaction fails", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    t.world.hooks.failNextAudit = true;
    await assert.rejects(
      submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps),
      /audit write failed/,
    );
    assert.equal(t.dlrRows().length, 0);
    assert.equal(t.cell(board.id, SLOT), "");
  });

  it("uses the captured day and slot after the 06:00 rollover", async () => {
    const t = setup({ now: new Date("2026-10-03T06:05:00+08:00") });
    const dayD = t.insertBoard(DAY, "1", { lifecycleStatus: "ARCHIVED" });
    const result = await submitDefectReport(
      { capture: capture("2026-10-03T05:58:00+08:00"), valuesByLabel: fg(2) },
      actorA,
      t.deps,
    );
    assert.equal(result.productionDayKey, DAY);
    assert.equal(result.slotLabel, "5:00-6:00");
    assert.equal(t.cell(dayD.id, "5:00-6:00"), "2");
    assert.equal(t.findBoard("2026-10-03", "1"), null);
  });

  it("keeps the captured slot when submitted after the hour", async () => {
    const t = setup({ now: new Date(`${DAY}T10:20:00+08:00`) });
    const board = t.insertBoard(DAY, "1");
    await submitDefectReport(
      { capture: capture(`${DAY}T09:55:00+08:00`), valuesByLabel: fg(4) },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, "9:00-10:00"), "4");
    assert.equal(t.cell(board.id, "10:00-10:30"), "");
  });
});

describe("concurrency", () => {
  it("parallel events in one slot add up", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    await Promise.all(
      [1, 2, 3, 4, 5].map((qty) =>
        submitDefectReport({ capture: capture(), valuesByLabel: fg(qty) }, actorA, t.deps),
      ),
    );
    assert.equal(t.cell(board.id, SLOT), "15");
    assert.equal(t.dlrRows().length, 5);
  });

  it("parallel submits with the same key create one record", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const c = capture();
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        submitDefectReport({ capture: c, valuesByLabel: fg(3) }, actorA, t.deps),
      ),
    );
    assert.equal(t.dlrRows().length, 1);
    assert.equal(new Set(results.map((r) => r.submissionId)).size, 1);
    assert.equal(results.filter((r) => r.status === "created").length, 1);
    assert.equal(t.cell(board.id, SLOT), "3");
  });

  it("an event and a Pi count on the same board keep disjoint fields", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const actualField = t.fieldId("pmb-v1", getSlotFieldLabel(SLOT, "Actual Quantity"));
    await Promise.all([
      submitDefectReport({ capture: capture(), valuesByLabel: fg(2) }, actorA, t.deps),
      t.client.$transaction(async (tx) => {
        const client = tx as typeof t.client;
        await client.$executeRaw();
        await client.submissionValue.upsert({
          where: { submissionId_fieldId: { submissionId: board.id, fieldId: actualField } },
          create: { value: "40" },
          update: { value: "40" },
        });
      }),
    ]);
    assert.equal(t.cell(board.id, SLOT), "2");
    assert.equal(t.world.store.subs.get(board.id)!.values.get(actualField), "40");
  });
});

describe("updateDefectReport", () => {
  async function created(t: ReturnType<typeof setup>, qty = 3) {
    const result = await submitDefectReport({ capture: capture(), valuesByLabel: fg(qty) }, actorA, t.deps);
    return result.submissionId;
  }

  it("recalculates the slot after an edit", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = await created(t);
    const result = await updateDefectReport(
      { submission: t.record(id), values: t.edit(id, fg(8)), change: { mode: "edit", status: SubmissionStatus.PENDING } },
      actorA,
      t.deps,
    );
    assert.equal(result.projection, "applied");
    assert.equal(t.cell(board.id, SLOT), "8");
    assert.equal(t.valueOf(id, DLR_LABELS.fgOverallTotal), "8");
  });

  it("ignores edits to captured fields", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = await created(t);
    await updateDefectReport(
      {
        submission: t.record(id),
        values: t.edit(id, {
          ...fg(3),
          [DLR_V2_FIELD_LABELS.pmbSlot]: "9:00-10:00",
          [DLR_LABELS.lineNo]: "2",
          [DLR_LABELS.productionDate]: LEGACY_DAY,
          [DLR_LABELS.partName]: "Changed",
        }),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
      },
      actorA,
      t.deps,
    );
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
    assert.equal(t.valueOf(id, DLR_LABELS.lineNo), "1");
    assert.equal(t.valueOf(id, DLR_LABELS.productionDate), DAY);
    assert.equal(t.valueOf(id, DLR_LABELS.partName), "");
    assert.equal(t.cell(board.id, SLOT), "3");
  });

  it("adds an in-process edit to the finished-goods total already in the cell", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = await created(t);
    const result = await updateDefectReport(
      {
        submission: t.record(id),
        values: t.edit(id, { [ipFieldLabel(1, "defectQty")]: "12" }),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
      },
      actorA,
      t.deps,
    );
    assert.equal(result.projection, "applied");
    assert.equal(t.cell(board.id, SLOT), "15");
  });

  it("cancel removes the event from the total and un-cancel restores it; the record is kept", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const keep = await created(t, 2);
    const id = await created(t, 3);
    assert.equal(t.cell(board.id, SLOT), "5");

    await updateDefectReport(
      { submission: t.record(id), values: [], change: { mode: "cancel" } },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "2");
    assert.equal(t.world.store.subs.get(id)?.status, SubmissionStatus.CANCELLED);

    const again = await updateDefectReport(
      { submission: t.record(id), values: [], change: { mode: "cancel" } },
      actorA,
      t.deps,
    );
    assert.equal(again.noop, true);

    await updateDefectReport(
      { submission: t.record(id), values: [], change: { mode: "status", status: SubmissionStatus.PENDING } },
      adminActor,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "5");
    assert.ok(t.world.store.subs.get(keep));
  });

  it("a delayed retry after cancel returns the cancelled record", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    const c = capture();
    const first = await submitDefectReport({ capture: c, valuesByLabel: fg(2) }, actorA, t.deps);
    await updateDefectReport(
      { submission: t.record(first.submissionId), values: [], change: { mode: "cancel" } },
      actorA,
      t.deps,
    );
    const retry = await submitDefectReport({ capture: c, valuesByLabel: fg(2) }, actorA, t.deps);
    assert.equal(retry.status, "exists");
    assert.equal(retry.submissionId, first.submissionId);
    assert.equal(t.dlrRows().length, 1);
  });

  it("rejects a stale edit inside the lock but accepts an identical retry", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    const id = await created(t);
    const staleAt = t.world.store.subs.get(id)!.updatedAt.toISOString();

    t.world.now = new Date(`${DAY}T09:05:00+08:00`);
    await updateDefectReport(
      { submission: t.record(id), values: t.edit(id, fg(4)), change: { mode: "edit", status: SubmissionStatus.PENDING }, expectedUpdatedAt: staleAt },
      actorA,
      t.deps,
    );

    await assert.rejects(
      updateDefectReport(
        { submission: t.record(id), values: t.edit(id, fg(6)), change: { mode: "edit", status: SubmissionStatus.PENDING }, expectedUpdatedAt: staleAt },
        actorB,
        t.deps,
      ),
      StaleRecordError,
    );

    const retry = await updateDefectReport(
      { submission: t.record(id), values: t.edit(id, fg(4)), change: { mode: "edit", status: SubmissionStatus.PENDING }, expectedUpdatedAt: staleAt },
      actorA,
      t.deps,
    );
    assert.equal(retry.noop, true);
  });
});

describe("defect report slot correction", () => {
  const DEST = "18:00-19:00";

  function edit(
    t: ReturnType<typeof setup>,
    id: string,
    extras: { destinationSlot?: string; expectedUpdatedAt?: string; quantities?: Record<string, string> } = {},
  ) {
    return updateDefectReport(
      {
        submission: t.record(id),
        values: t.edit(id, extras.quantities ?? fg(3)),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
        ...(extras.destinationSlot ? { destinationSlot: extras.destinationSlot } : {}),
        ...(extras.expectedUpdatedAt ? { expectedUpdatedAt: extras.expectedUpdatedAt } : {}),
      },
      actorA,
      t.deps,
    );
  }

  function pmbValue(
    t: ReturnType<typeof setup>,
    boardId: string,
    slot: string,
    field: "Actual Quantity" | "Actual Sum" | "Defective Qty" | "Reason for Delay/Advance",
  ) {
    return (
      t.world.store.subs.get(boardId)?.values.get(t.fieldId("pmb-v1", getSlotFieldLabel(slot, field))) ??
      ""
    );
  }

  function setPmb(
    t: ReturnType<typeof setup>,
    boardId: string,
    slot: string,
    field: "Actual Quantity" | "Actual Sum" | "Reason for Delay/Advance",
    value: string,
  ) {
    t.world.store.subs
      .get(boardId)!
      .values.set(t.fieldId("pmb-v1", getSlotFieldLabel(slot, field)), value);
  }

  function protect(t: ReturnType<typeof setup>, boardId: string) {
    setPmb(t, boardId, SLOT, "Actual Quantity", "40");
    setPmb(t, boardId, SLOT, "Actual Sum", "40");
    setPmb(t, boardId, DEST, "Actual Quantity", "12");
    setPmb(t, boardId, DEST, "Actual Sum", "12");
    setPmb(t, boardId, SLOT, "Reason for Delay/Advance", "waiting");
  }

  function assertProtected(t: ReturnType<typeof setup>, boardId: string) {
    assert.equal(pmbValue(t, boardId, SLOT, "Actual Quantity"), "40");
    assert.equal(pmbValue(t, boardId, SLOT, "Actual Sum"), "40");
    assert.equal(pmbValue(t, boardId, DEST, "Actual Quantity"), "12");
    assert.equal(pmbValue(t, boardId, DEST, "Actual Sum"), "12");
    assert.equal(pmbValue(t, boardId, SLOT, "Reason for Delay/Advance"), "waiting");
  }

  it("moves a report and recalculates both slots", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    protect(t, board.id);
    const created = await submitDefectReport({ capture: capture(), valuesByLabel: fg(5) }, actorA, t.deps);
    const id = created.submissionId;
    const reportedAt = t.valueOf(id, DLR_V2_FIELD_LABELS.reportedAt);
    const before = t.audits().length;

    const result = await edit(t, id, { destinationSlot: DEST, quantities: fg(5) });

    assert.equal(result.projection, "applied");
    assert.equal(result.submissionAuditWritten, true);
    assert.equal(t.cell(board.id, SLOT), "");
    assert.equal(t.cell(board.id, DEST), "5");
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), DEST);
    assert.equal(t.valueOf(id, DLR_LABELS.shift), SHIFT_OPTIONS[1].value);
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.reportedAt), reportedAt);
    assert.equal(t.valueOf(id, DLR_LABELS.productionDate), DAY);
    assert.equal(t.valueOf(id, DLR_LABELS.lineNo), "1");
    const row = t.world.store.subs.get(id)!;
    assert.equal(row.productionDayKey, DAY);
    assert.equal(row.productionLineKey, "1");
    assert.match(row.idempotencyKey ?? "", /^dlr:/);
    assertProtected(t, board.id);

    const added = t.audits().slice(before);
    assert.equal(added.length, 3);
    const submissionAudit = added.find((a) => a.action === AuditAction.SUBMISSION_UPDATED);
    assert.ok(submissionAudit);
    assert.equal(submissionAudit.entityId, id);
    assert.deepEqual(submissionAudit.details, { originalSlot: SLOT, destinationSlot: DEST });
    const cellAudits = added.filter((a) => a.action === AuditAction.PMB_DEFECT_RECALCULATED);
    assert.equal(cellAudits.length, 2);
    for (const audit of cellAudits) {
      const details = audit.details as { originalSlot: string; destinationSlot: string; reason: string };
      assert.equal(details.originalSlot, SLOT);
      assert.equal(details.destinationSlot, DEST);
      assert.equal(details.reason, "slot-corrected");
    }
  });

  it("keeps the other report in the original slot", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const staying = await submitDefectReport({ capture: capture(), valuesByLabel: fg(4) }, actorA, t.deps);
    const moving = await submitDefectReport({ capture: capture(), valuesByLabel: fg(2) }, actorB, t.deps);
    await edit(t, moving.submissionId, { destinationSlot: DEST, quantities: fg(2) });
    assert.equal(t.cell(board.id, SLOT), "4");
    assert.equal(t.cell(board.id, DEST), "2");
    assert.equal(t.valueOf(staying.submissionId, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
  });

  it("still recalculates only the current slot for a quantity edit", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    t.setCell(board.id, DEST, "9");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    await edit(t, id, { quantities: fg(8) });
    assert.equal(t.cell(board.id, SLOT), "8");
    assert.equal(t.cell(board.id, DEST), "9");
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
  });

  it("keeps a legacy board's manual total when only the quantity changes", async () => {
    const t = setup();
    const board = t.insertBoard(LEGACY_DAY, "1");
    t.setCell(board.id, SLOT, "5");
    const id = (
      await submitDefectReport(
        { capture: capture(`${LEGACY_DAY}T08:30:00+08:00`), valuesByLabel: fg(3) },
        actorA,
        t.deps,
      )
    ).submissionId;
    const result = await updateDefectReport(
      {
        submission: t.record(id),
        values: t.edit(id, fg(8)),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
      },
      actorA,
      t.deps,
    );
    assert.equal(result.projection, "legacy");
    assert.equal(t.cell(board.id, SLOT), "5");
    assert.equal(t.valueOf(id, DLR_LABELS.fgOverallTotal), "8");
  });

  it("does not double-count a save that names the current slot", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    await edit(t, id, { destinationSlot: SLOT, quantities: fg(8) });
    assert.equal(t.cell(board.id, SLOT), "8");
    const again = await edit(t, id, { destinationSlot: SLOT, quantities: fg(8) });
    assert.equal(again.noop, true);
    assert.equal(t.cell(board.id, SLOT), "8");
  });

  it("treats a repeated move with the pre-move timestamp as a no-op", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    const staleAt = t.world.store.subs.get(id)!.updatedAt.toISOString();
    t.world.now = new Date(`${DAY}T09:10:00+08:00`);
    await edit(t, id, { destinationSlot: DEST, quantities: fg(3), expectedUpdatedAt: staleAt });
    const audits = t.audits().length;
    t.world.now = new Date(`${DAY}T09:20:00+08:00`);
    const retry = await edit(t, id, {
      destinationSlot: DEST,
      quantities: fg(3),
      expectedUpdatedAt: staleAt,
    });
    assert.equal(retry.noop, true);
    assert.equal(t.cell(board.id, SLOT), "");
    assert.equal(t.cell(board.id, DEST), "3");
    assert.equal(t.audits().length, audits);
  });

  it("rejects a stale request for a different slot before any write", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    protect(t, board.id);
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    const staleAt = t.world.store.subs.get(id)!.updatedAt.toISOString();
    t.world.now = new Date(`${DAY}T09:10:00+08:00`);
    await edit(t, id, { destinationSlot: DEST, quantities: fg(3), expectedUpdatedAt: staleAt });
    const audits = t.audits().length;
    await assert.rejects(
      edit(t, id, { destinationSlot: "9:00-10:00", quantities: fg(3), expectedUpdatedAt: staleAt }),
      StaleRecordError,
    );
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), DEST);
    assert.equal(t.valueOf(id, DLR_LABELS.shift), SHIFT_OPTIONS[1].value);
    assert.equal(t.cell(board.id, DEST), "3");
    assert.equal(t.cell(board.id, "9:00-10:00"), "");
    assert.equal(t.audits().length, audits);
    assertProtected(t, board.id);
  });

  it("rejects an invalid destination and an unauthorized editor", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    protect(t, board.id);
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    const audits = t.audits().length;
    await assert.rejects(
      edit(t, id, { destinationSlot: "noon", quantities: fg(3) }),
      (error: unknown) =>
        error instanceof DefectReportValidationError && error.message === INVALID_DESTINATION_SLOT_MESSAGE,
    );
    t.world.store.subs.get(id)!.status = SubmissionStatus.DONE;
    await assert.rejects(
      updateDefectReport(
        {
          submission: t.record(id),
          values: t.edit(id, fg(3)),
          change: { mode: "edit", status: SubmissionStatus.DONE },
          destinationSlot: DEST,
        },
        actorB,
        t.deps,
      ),
      DefectReportForbiddenError,
    );
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
    assert.equal(t.cell(board.id, SLOT), "3");
    assert.equal(t.audits().length, audits);
    assertProtected(t, board.id);
  });

  it("rejects a move when the board is missing or legacy", async () => {
    const missing = setup();
    const missingId = (
      await submitDefectReport(
        { capture: capture("2026-10-03T08:30:00+08:00"), valuesByLabel: fg(3) },
        actorA,
        missing.deps,
      )
    ).submissionId;
    await assert.rejects(
      edit(missing, missingId, { destinationSlot: DEST, quantities: fg(3) }),
      (error: unknown) =>
        error instanceof DefectReportValidationError && error.message === SLOT_MOVE_UNAVAILABLE_MESSAGE,
    );
    assert.equal(missing.valueOf(missingId, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
    assert.equal(missing.findBoard("2026-10-03", "1"), null);

    const legacy = setup();
    const board = legacy.insertBoard(LEGACY_DAY, "1");
    legacy.setCell(board.id, SLOT, "5");
    protect(legacy, board.id);
    const id = (
      await submitDefectReport(
        { capture: capture(`${LEGACY_DAY}T08:30:00+08:00`), valuesByLabel: fg(3) },
        actorA,
        legacy.deps,
      )
    ).submissionId;
    await assert.rejects(
      edit(legacy, id, { destinationSlot: DEST, quantities: fg(3) }),
      (error: unknown) =>
        error instanceof DefectReportValidationError && error.message === SLOT_MOVE_UNAVAILABLE_MESSAGE,
    );
    assert.equal(legacy.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
    assert.equal(legacy.valueOf(id, DLR_LABELS.shift), SHIFT_OPTIONS[0].value);
    assert.equal(legacy.cell(board.id, SLOT), "5");
    assert.equal(legacy.cell(board.id, DEST), "");
    assertProtected(legacy, board.id);
  });

  it("rolls back when a required Defective Qty field is missing", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    protect(t, board.id);
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    const version = t.world.forms.find((form) => form.id === "pmb")!.versions[0]!;
    version.fields = version.fields.filter(
      (field) => field.label !== getSlotFieldLabel(DEST, "Defective Qty"),
    );
    const audits = t.audits().length;
    await assert.rejects(
      edit(t, id, { destinationSlot: DEST, quantities: fg(3) }),
      (error: unknown) =>
        error instanceof DefectReportValidationError && error.message === SLOT_MOVE_UNAVAILABLE_MESSAGE,
    );
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
    assert.equal(t.valueOf(id, DLR_LABELS.shift), SHIFT_OPTIONS[0].value);
    assert.equal(t.cell(board.id, SLOT), "3");
    assert.equal(t.cell(board.id, DEST), "");
    assert.equal(t.audits().length, audits);
    assertProtected(t, board.id);
  });

  it("rolls back the first slot when the destination recalculation audit fails", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    protect(t, board.id);
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    const audits = t.audits().length;
    t.world.hooks.auditWritesUntilFailure = 1;
    await assert.rejects(
      edit(t, id, { destinationSlot: DEST, quantities: fg(3) }),
      /audit write failed/,
    );
    assert.equal(t.valueOf(id, DLR_V2_FIELD_LABELS.pmbSlot), SLOT);
    assert.equal(t.valueOf(id, DLR_LABELS.shift), SHIFT_OPTIONS[0].value);
    assert.equal(t.cell(board.id, SLOT), "3");
    assert.equal(t.cell(board.id, DEST), "");
    assert.equal(t.audits().length, audits);
    assertProtected(t, board.id);
  });
});

describe("DLR totals", () => {
  const fgTotal = (n: number) => fgFieldLabel(n, "total");

  it("create ignores client row Totals and stores Total = Defect Quantity", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const result = await submitDefectReport(
      { capture: capture(), valuesByLabel: { ...fg(2, 3), [fgTotal(1)]: "9", [fgTotal(2)]: "9" } },
      actorA,
      t.deps,
    );
    const id = result.submissionId;
    assert.equal(t.valueOf(id, fgTotal(1)), "2");
    assert.equal(t.valueOf(id, fgTotal(2)), "3");
    assert.equal(t.valueOf(id, fgTotal(3)), "");
    assert.equal(t.valueOf(id, DLR_LABELS.fgOverallTotal), "5");
    assert.equal(t.cell(board.id, SLOT), "5");
  });

  it("an edit recalculates the row Total, Overall Total and slot even when the client sends the old Total", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    await updateDefectReport(
      {
        submission: t.record(id),
        values: t.edit(id, { ...fg(6), [fgTotal(1)]: "3", [DLR_LABELS.fgOverallTotal]: "3" }),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
      },
      actorB,
      t.deps,
    );
    assert.equal(t.valueOf(id, fgFieldLabel(1, "defectQty")), "6");
    assert.equal(t.valueOf(id, fgTotal(1)), "6");
    assert.equal(t.valueOf(id, DLR_LABELS.fgOverallTotal), "6");
    assert.equal(t.cell(board.id, SLOT), "6");
  });

  it("edit, cancel and admin reactivation never double count or restore a stale Total", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    await submitDefectReport({ capture: capture(), valuesByLabel: fg(2) }, actorA, t.deps);
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    assert.equal(t.cell(board.id, SLOT), "5");

    await updateDefectReport(
      { submission: t.record(id), values: t.edit(id, fg(6)), change: { mode: "edit", status: SubmissionStatus.PENDING } },
      actorB,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "8");

    await updateDefectReport(
      { submission: t.record(id), values: [], change: { mode: "cancel" } },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "2");

    const admin = { id: "admin", name: "Admin", role: "ADMIN" };
    await updateDefectReport(
      { submission: t.record(id), values: [], change: { mode: "status", status: SubmissionStatus.PENDING } },
      admin,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "8");
    assert.equal(t.valueOf(id, fgTotal(1)), "6");
  });

  it("a status change also repairs a stale stored Total", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(4) }, actorA, t.deps))
      .submissionId;
    t.world.store.subs.get(id)!.values.set(`dlr-v2:${fgTotal(1)}`, "1");

    await updateDefectReport(
      { submission: t.record(id), values: [], change: { mode: "cancel" } },
      actorA,
      t.deps,
    );
    await updateDefectReport(
      { submission: t.record(id), values: [], change: { mode: "status", status: SubmissionStatus.PENDING } },
      adminActor,
      t.deps,
    );
    assert.equal(t.valueOf(id, fgTotal(1)), "4");
    assert.equal(t.cell(board.id, SLOT), "4");
  });

  it("rejects an edit that leaves every defect quantity at zero", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    for (const values of [fg(0), { [fgFieldLabel(1, "defectQty")]: "" }]) {
      await assert.rejects(
        updateDefectReport(
          { submission: t.record(id), values: t.edit(id, values), change: { mode: "edit", status: SubmissionStatus.PENDING } },
          actorA,
          t.deps,
        ),
        (error: unknown) =>
          error instanceof DefectReportValidationError && /Use Cancel/.test(error.message),
      );
    }
    assert.equal(t.valueOf(id, fgFieldLabel(1, "defectQty")), "3");
    assert.equal(t.cell(board.id, SLOT), "3");
  });

  it("allows an edit that moves the quantity from FG to IP", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    await updateDefectReport(
      {
        submission: t.record(id),
        values: t.edit(id, { ...fg(0), [ipFieldLabel(1, "defectQty")]: "2" }),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
      },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "2");
    assert.equal(t.valueOf(id, DLR_LABELS.ipOverallTotal), "2");
  });
});

describe("DLR v2 cutover", () => {
  it("is anchored to the first v2 version: a later v2 version does not move it", async () => {
    const t = setup({ dlrV3: { publishedAt: new Date("2026-10-05T09:00:00+08:00"), withV2Fields: true } });
    const context = await getDlrV2Context(t.client as never);
    assert.ok(context);
    assert.equal(context.cutoverDayKey, "2026-10-02");
    assert.equal(context.versionId, "dlr-v3");
    assert.equal(context.configurationError, null);
  });

  it("a later version without the v2 fields keeps boards derived and disables new events with an admin-visible error", async () => {
    const t = setup({ dlrV3: { publishedAt: new Date("2026-10-05T09:00:00+08:00"), withV2Fields: false } });
    const context = await getDlrV2Context(t.client as never);
    assert.ok(context);
    assert.equal(context.cutoverDayKey, "2026-10-02");
    assert.match(context.configurationError ?? "", /missing the v2 fields/);
    assert.equal(isDerivedBoard({ storedProductionDayKey: DAY }, context), true);

    await assert.rejects(
      submitDefectReport({ capture: capture(), valuesByLabel: fg(1) }, actorA, t.deps),
      (error: unknown) =>
        error instanceof DefectReportUnavailableError && /administrator/.test(error.message),
    );

    const board = t.insertBoard(DAY, "1");
    t.insert({
      formVersionId: "dlr-v2",
      idempotencyKey: "dlr:existing",
      productionDayKey: DAY,
      productionLineKey: "1",
      values: new Map([
        [`dlr-v2:${DLR_V2_FIELD_LABELS.pmbSlot}`, SLOT],
        [`dlr-v2:${fgFieldLabel(1, "defectQty")}`, "4"],
      ]),
    });
    await selfHealDerivedBoards(DAY, actorA, t.deps);
    assert.equal(t.cell(board.id, SLOT), "4");
  });

  it("blocks legacy creates once v2 is active, even for a stale v1 payload", async () => {
    const t = setup();
    const context = await getDlrV2Context(t.client as never);
    const v1Fields = t.world.forms.find((f) => f.id === "dlr")!.versions[0]!.fields;
    assert.equal(isLegacyDefectReportCreateBlocked(v1Fields, context), true);

    const before = setup({ dlrV2PublishedAt: null });
    assert.equal(await getDlrV2Context(before.client as never), null);
    assert.equal(isLegacyDefectReportCreateBlocked(v1Fields, null), false);
  });
});

describe("selfHealDerivedBoards", () => {
  it("corrects derived boards from committed events and never touches legacy boards", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps);
    t.setCell(board.id, SLOT, "99");
    t.setCell(board.id, "9:00-10:00", "4");

    const result = await selfHealDerivedBoards(DAY, actorA, t.deps);
    assert.equal(result.boardsChecked, 1);
    assert.equal(result.slotsChanged, 1);
    assert.equal(t.cell(board.id, SLOT), "3");
    assert.equal(t.cell(board.id, "9:00-10:00"), "4");
    assert.ok(
      t.audits().some(
        (a) => (a.details as Record<string, unknown> | undefined)?.reason === "self-heal",
      ),
    );

    const legacy = t.insertBoard(LEGACY_DAY, "1");
    t.setCell(legacy.id, SLOT, "7");
    const legacyResult = await selfHealDerivedBoards(LEGACY_DAY, actorA, t.deps);
    assert.deepEqual(legacyResult, { boardsChecked: 0, slotsChanged: 0 });
    assert.equal(t.cell(legacy.id, SLOT), "7");
  });

  it("does nothing when every slot already matches", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps);
    const before = t.world.transactions;
    const result = await selfHealDerivedBoards(DAY, actorA, t.deps);
    assert.equal(result.slotsChanged, 0);
    assert.equal(t.world.transactions, before);
  });
});

describe("DLR whole-number quantities", () => {
  const qty1 = fgFieldLabel(1, "defectQty");
  const qty2 = fgFieldLabel(2, "defectQty");

  it("create rejects decimals, hex, exponents, signs and internal whitespace", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    for (const raw of ["1.5", "0x10", "1e3", "-1", "+1", "1 2"]) {
      await assert.rejects(
        submitDefectReport({ capture: capture(), valuesByLabel: { [qty1]: raw } }, actorA, t.deps),
        DefectReportValidationError,
        raw,
      );
    }
    assert.equal(t.dlrRows().length, 0);
  });

  it("create stores a normalized quantity and still rejects an all-zero report", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const created = await submitDefectReport(
      { capture: capture(), valuesByLabel: { [qty1]: "007", [qty2]: "0" } },
      actorA,
      t.deps,
    );
    assert.equal(t.valueOf(created.submissionId, qty1), "7");
    assert.equal(t.valueOf(created.submissionId, qty2), "0");
    assert.equal(t.cell(board.id, SLOT), "7");
    await assert.rejects(
      submitDefectReport({ capture: capture(), valuesByLabel: { [qty1]: "0", [qty2]: "" } }, actorA, t.deps),
      /greater than 0/,
    );
  });

  it("an edit validates every submitted quantity, normalizes it and re-projects the PMB cell", async () => {
    const t = setup();
    const board = t.insertBoard(DAY, "1");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    const edit = (values: Record<string, string>) =>
      updateDefectReport(
        {
          submission: t.record(id),
          values: t.edit(id, values),
          change: { mode: "edit", status: SubmissionStatus.PENDING },
        },
        actorA,
        t.deps,
      );

    await edit({ [qty1]: "004", [qty2]: "02" });
    assert.equal(t.valueOf(id, qty1), "4");
    assert.equal(t.valueOf(id, qty2), "2");
    assert.equal(t.cell(board.id, SLOT), "6");

    for (const raw of ["2.5", "1.0", "-1", "1e3", "0x10"]) {
      await assert.rejects(edit({ [qty1]: "4", [qty2]: raw }), DefectReportValidationError, raw);
    }
    assert.equal(t.valueOf(id, qty2), "2");
    assert.equal(t.cell(board.id, SLOT), "6");
  });

  it("an edit re-submitting a stored decimal is rejected (no legacy-decimal compatibility)", async () => {
    const t = setup();
    t.insertBoard(DAY, "1");
    const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
    t.world.store.subs.get(id)!.values.set(`dlr-v2:${qty2}`, "1.5");
    await assert.rejects(
      updateDefectReport(
        {
          submission: t.record(id),
          values: t.edit(id, { [qty2]: "1.5" }),
          change: { mode: "edit", status: SubmissionStatus.PENDING },
        },
        actorA,
        t.deps,
      ),
      DefectReportValidationError,
    );
    assert.equal(t.valueOf(id, qty2), "1.5");
  });
});

describe("updateDefectReport never creates a board", () => {
  for (const [name, change, actor] of [
    ["edit", { mode: "edit", status: SubmissionStatus.PENDING }, actorA],
    ["cancel", { mode: "cancel" }, actorA],
    ["reactivate", { mode: "status", status: SubmissionStatus.PENDING }, adminActor],
  ] as const) {
    it(`${name} on today's report with no board uses findBoard only`, async () => {
      const t = setup();
      const id = (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
        .submissionId;
      for (const board of t.submissions().filter((s) => s.formId === "pmb")) {
        t.world.store.subs.delete(board.id);
      }
      if (name === "reactivate") t.world.store.subs.get(id)!.status = SubmissionStatus.CANCELLED;

      let ensureCalls = 0;
      const deps = t.projectionDeps({
        ensureBoard: async () => {
          ensureCalls++;
          throw new Error("ensureBoard must not be called");
        },
      });
      const result = await updateDefectReport(
        { submission: t.record(id), values: name === "edit" ? t.edit(id, fg(5)) : [], change },
        actor,
        deps,
      );
      assert.equal(ensureCalls, 0);
      assert.equal(result.projection, "no-board");
      assert.equal(t.submissions().filter((s) => s.formId === "pmb").length, 0);
    });
  }
});

describe("updateDefectReport permissions under the lock", () => {
  async function created(t: ReturnType<typeof setup>) {
    t.insertBoard(DAY, "1");
    return (await submitDefectReport({ capture: capture(), valuesByLabel: fg(3) }, actorA, t.deps))
      .submissionId;
  }
  const statusOf = (t: ReturnType<typeof setup>, id: string) => t.world.store.subs.get(id)!.status;

  it("a standard user's edit is rejected when the report was marked Done after the page loaded", async () => {
    const t = setup();
    const id = await created(t);
    const record = t.record(id);
    t.world.hooks.beforeTransaction = () => {
      t.world.store.subs.get(id)!.status = SubmissionStatus.DONE;
      t.world.hooks.beforeTransaction = null;
    };
    await assert.rejects(
      updateDefectReport(
        { submission: record, values: t.edit(id, fg(9)), change: { mode: "edit", status: SubmissionStatus.PENDING } },
        actorB,
        t.deps,
      ),
      DefectReportForbiddenError,
    );
    assert.equal(t.valueOf(id, fgFieldLabel(1, "defectQty")), "3");
    assert.equal(statusOf(t, id), SubmissionStatus.DONE);
  });

  it("a standard user's edit never changes status", async () => {
    const t = setup();
    const id = await created(t);
    await updateDefectReport(
      { submission: t.record(id), values: t.edit(id, fg(4)), change: { mode: "edit", status: SubmissionStatus.DONE } },
      actorB,
      t.deps,
    );
    assert.equal(statusOf(t, id), SubmissionStatus.PENDING);
    assert.equal(t.valueOf(id, fgFieldLabel(1, "defectQty")), "4");
  });

  it("an admin's stale edit keeps the newer status; a deliberate change from a stale status conflicts", async () => {
    const t = setup();
    const id = await created(t);
    t.world.store.subs.get(id)!.status = SubmissionStatus.DONE;
    await updateDefectReport(
      {
        submission: t.record(id),
        values: t.edit(id, fg(4)),
        change: { mode: "edit", status: SubmissionStatus.PENDING, baseStatus: SubmissionStatus.PENDING },
      },
      adminActor,
      t.deps,
    );
    assert.equal(statusOf(t, id), SubmissionStatus.DONE);
    await assert.rejects(
      updateDefectReport(
        {
          submission: t.record(id),
          values: t.edit(id, fg(5)),
          change: { mode: "edit", status: SubmissionStatus.NEEDS_REVISION, baseStatus: SubmissionStatus.PENDING },
        },
        adminActor,
        t.deps,
      ),
      StatusConflictError,
    );
    assert.equal(t.valueOf(id, fgFieldLabel(1, "defectQty")), "4");
  });

  it("the reporter's cancel is rejected when the report was marked Done after the pre-check", async () => {
    const t = setup();
    const id = await created(t);
    const record = t.record(id);
    t.world.hooks.beforeTransaction = () => {
      t.world.store.subs.get(id)!.status = SubmissionStatus.DONE;
      t.world.hooks.beforeTransaction = null;
    };
    await assert.rejects(
      updateDefectReport({ submission: record, values: [], change: { mode: "cancel" } }, actorA, t.deps),
      DefectReportForbiddenError,
    );
    assert.equal(statusOf(t, id), SubmissionStatus.DONE);
  });

  it("only the reporter or an admin can cancel", async () => {
    const t = setup();
    const id = await created(t);
    await assert.rejects(
      updateDefectReport({ submission: t.record(id), values: [], change: { mode: "cancel" } }, actorB, t.deps),
      DefectReportForbiddenError,
    );
    t.world.store.subs.get(id)!.status = SubmissionStatus.DONE;
    await updateDefectReport({ submission: t.record(id), values: [], change: { mode: "cancel" } }, adminActor, t.deps);
    assert.equal(statusOf(t, id), SubmissionStatus.CANCELLED);
  });

  it("only admins reactivate or change status", async () => {
    const t = setup();
    const id = await created(t);
    await updateDefectReport({ submission: t.record(id), values: [], change: { mode: "cancel" } }, actorA, t.deps);
    await assert.rejects(
      updateDefectReport(
        { submission: t.record(id), values: [], change: { mode: "status", status: SubmissionStatus.PENDING } },
        actorA,
        t.deps,
      ),
      DefectReportForbiddenError,
    );
    assert.equal(statusOf(t, id), SubmissionStatus.CANCELLED);
    const result = await updateDefectReport(
      { submission: t.record(id), values: [], change: { mode: "status", status: SubmissionStatus.PENDING } },
      adminActor,
      t.deps,
    );
    assert.equal(result.previousStatus, SubmissionStatus.CANCELLED);
    assert.equal(statusOf(t, id), SubmissionStatus.PENDING);
  });

  it("a concurrent cancel and admin Done never both win", async () => {
    const t = setup();
    const id = await created(t);
    const record = t.record(id);
    const results = await Promise.allSettled([
      updateDefectReport({ submission: record, values: [], change: { mode: "status", status: SubmissionStatus.DONE } }, adminActor, t.deps),
      updateDefectReport({ submission: record, values: [], change: { mode: "cancel" } }, actorA, t.deps),
    ]);
    assert.equal(results[0].status, "fulfilled");
    const final = statusOf(t, id);
    if (results[1].status === "rejected") {
      assert.ok(results[1].reason instanceof DefectReportForbiddenError);
      assert.equal(final, SubmissionStatus.DONE);
    } else {
      assert.equal(final, SubmissionStatus.DONE);
    }
  });
});

describe("DLR hourly source from 2026-10-14", () => {
  const SOURCE_DAY = "2026-10-14";
  const REPORT_DAY = "2026-10-13";
  const DEST = "18:00-19:00";

  function setActual(t: ReturnType<typeof setup>, boardId: string, slot: string, value: string) {
    for (const field of ["Actual Quantity", "Actual Sum"] as const) {
      t.world.store.subs
        .get(boardId)!
        .values.set(t.fieldId("pmb-v1", getSlotFieldLabel(slot, field)), value);
    }
  }

  it("keeps 05:59 Asia/Manila on 14 Oct on the previous report-owned day", async () => {
    const t = setup();
    const previous = t.insertBoard(REPORT_DAY, "1");
    const operator = t.insertBoard(SOURCE_DAY, "1");
    const early = capture("2026-10-14T05:59:00+08:00");
    t.setCell(operator.id, early.slotLabel, "8");
    const created = await submitDefectReport(
      { capture: early, valuesByLabel: fg(4) },
      actorA,
      t.deps,
    );
    assert.equal(created.productionDayKey, REPORT_DAY);
    assert.equal(created.projection, "applied");
    assert.equal(t.cell(previous.id, early.slotLabel), "4");
    assert.equal(t.cell(operator.id, early.slotLabel), "8");
  });

  it("replaces the 06:00 cell with the report total and does not add the stored number", async () => {
    const t = setup();
    const board = t.insertBoard(SOURCE_DAY, "1");
    const at = capture("2026-10-14T06:00:00+08:00");
    t.setCell(board.id, at.slotLabel, "8");
    const created = await submitDefectReport({ capture: at, valuesByLabel: fg(3) }, actorA, t.deps);
    assert.equal(created.productionDayKey, SOURCE_DAY);
    assert.equal(created.projection, "applied");
    assert.equal(t.cell(board.id, at.slotLabel), "3");
  });

  it("recalculates after create, edit, cancellation, and status change", async () => {
    const t = setup();
    const board = t.insertBoard(SOURCE_DAY, "1");
    t.setCell(board.id, SLOT, "8");
    const created = await submitDefectReport(
      { capture: capture(`${SOURCE_DAY}T08:30:00+08:00`), valuesByLabel: { ...fg(2), [ipFieldLabel(1, "defectQty")]: "2" } },
      actorA,
      t.deps,
    );
    assert.equal(created.projection, "applied");
    assert.equal(t.cell(board.id, SLOT), "4");

    const second = await submitDefectReport(
      { capture: capture(`${SOURCE_DAY}T08:40:00+08:00`), valuesByLabel: fg(1) },
      actorB,
      t.deps,
    );
    assert.equal(second.projection, "applied");
    assert.equal(t.cell(board.id, SLOT), "5");

    const edited = await updateDefectReport(
      {
        submission: t.record(created.submissionId),
        values: t.edit(created.submissionId, { ...fg(9), [ipFieldLabel(1, "defectQty")]: "" }),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
      },
      actorA,
      t.deps,
    );
    assert.equal(edited.projection, "applied");
    assert.equal(t.valueOf(created.submissionId, fgFieldLabel(1, "defectQty")), "9");
    assert.equal(t.cell(board.id, SLOT), "10");

    const cancelled = await updateDefectReport(
      { submission: t.record(created.submissionId), values: [], change: { mode: "cancel" } },
      actorA,
      t.deps,
    );
    assert.equal(cancelled.projection, "applied");
    assert.equal(t.world.store.subs.get(created.submissionId)?.status, SubmissionStatus.CANCELLED);
    assert.equal(t.cell(board.id, SLOT), "1");

    const reactivated = await updateDefectReport(
      {
        submission: t.record(created.submissionId),
        values: [],
        change: { mode: "status", status: SubmissionStatus.PENDING },
      },
      adminActor,
      t.deps,
    );
    assert.equal(reactivated.projection, "applied");
    assert.equal(t.world.store.subs.get(created.submissionId)?.status, SubmissionStatus.PENDING);
    assert.equal(t.cell(board.id, SLOT), "10");
  });

  it("self-heals a DLR-owned hour and leaves an hour with no eligible DLR unchanged", async () => {
    const t = setup();
    const board = t.insertBoard(SOURCE_DAY, "1");
    t.setCell(board.id, SLOT, "8");
    t.setCell(board.id, DEST, "5");
    await submitDefectReport(
      { capture: capture(`${SOURCE_DAY}T08:30:00+08:00`), valuesByLabel: fg(3) },
      actorA,
      t.deps,
    );
    t.setCell(board.id, SLOT, "8");
    const result = await selfHealDerivedBoards(SOURCE_DAY, actorA, t.deps);
    assert.equal(result.boardsChecked, 1);
    assert.equal(result.slotsChanged, 1);
    assert.equal(t.cell(board.id, SLOT), "3");
    assert.equal(t.cell(board.id, DEST), "5");
  });

  it("moves the report, recalculates both hours, and leaves actuals unchanged", async () => {
    const t = setup();
    const board = t.insertBoard(SOURCE_DAY, "1");
    t.setCell(board.id, SLOT, "8");
    t.setCell(board.id, DEST, "8");
    setActual(t, board.id, SLOT, "40");
    setActual(t, board.id, DEST, "12");
    const created = await submitDefectReport(
      { capture: capture(`${SOURCE_DAY}T08:30:00+08:00`), valuesByLabel: fg(3) },
      actorA,
      t.deps,
    );
    const before = t.audits().length;
    const result = await updateDefectReport(
      {
        submission: t.record(created.submissionId),
        values: t.edit(created.submissionId, fg(3)),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
        destinationSlot: DEST,
      },
      actorA,
      t.deps,
    );
    assert.equal(result.projection, "applied");
    assert.equal(result.submissionAuditWritten, true);
    assert.equal(t.valueOf(created.submissionId, DLR_V2_FIELD_LABELS.pmbSlot), DEST);
    assert.equal(t.valueOf(created.submissionId, DLR_LABELS.shift), SHIFT_OPTIONS[1].value);
    assert.equal(t.cell(board.id, SLOT), "");
    assert.equal(t.cell(board.id, DEST), "3");
    assert.equal(
      t.world.store.subs.get(board.id)?.values.get(t.fieldId("pmb-v1", getSlotFieldLabel(SLOT, "Actual Quantity"))),
      "40",
    );
    assert.equal(
      t.world.store.subs.get(board.id)?.values.get(t.fieldId("pmb-v1", getSlotFieldLabel(SLOT, "Actual Sum"))),
      "40",
    );
    const added = t.audits().slice(before);
    assert.equal(added.filter((a) => a.action === AuditAction.SUBMISSION_UPDATED).length, 1);
    assert.equal(added.filter((a) => a.action === AuditAction.PMB_DEFECT_RECALCULATED).length, 2);
  });

  it("leaves 13 Oct unchanged when the publish cutover is 15 Oct", async () => {
    const t = setup({ dlrV2PublishedAt: new Date("2026-10-14T10:39:39.110Z") });
    const board = t.insertBoard(REPORT_DAY, "1");
    t.setCell(board.id, SLOT, "2");
    const created = await submitDefectReport(
      { capture: capture(`${REPORT_DAY}T08:30:00+08:00`), valuesByLabel: fg(9) },
      actorA,
      t.deps,
    );
    assert.equal(created.projection, "legacy");
    assert.equal(t.cell(board.id, SLOT), "2");
    const healed = await selfHealDerivedBoards(REPORT_DAY, actorA, t.deps);
    assert.deepEqual(healed, { boardsChecked: 0, slotsChanged: 0 });
    assert.equal(t.cell(board.id, SLOT), "2");
  });

  it("projects 14 Oct and 15 Oct when the publish cutover is still 15 Oct", async () => {
    const t = setup({ dlrV2PublishedAt: new Date("2026-10-14T10:39:39.110Z") });
    const fourteenth = t.insertBoard(SOURCE_DAY, "1");
    const fifteenth = t.insertBoard("2026-10-15", "1");
    t.setCell(fourteenth.id, "19:00-20:00", "8");
    const explicit = buildDefectReportCapture({
      now: new Date("2026-10-14T11:00:00+08:00"),
      lineKey: "1",
      productionDayKey: SOURCE_DAY,
      slotLabel: "19:00-20:00",
    });
    assert.equal(explicit.slotLabel, "19:00-20:00");
    assert.notEqual(explicit.slotLabel, capture("2026-10-14T11:00:00+08:00").slotLabel);
    const created = await submitDefectReport(
      {
        capture: explicit,
        valuesByLabel: { ...fg(2), [ipFieldLabel(1, "defectQty")]: "2" },
      },
      actorA,
      t.deps,
    );
    assert.equal(created.productionDayKey, SOURCE_DAY);
    assert.equal(created.slotLabel, "19:00-20:00");
    assert.equal(created.projection, "applied");
    assert.equal(t.cell(fourteenth.id, "19:00-20:00"), "4");

    const later = await submitDefectReport(
      { capture: capture("2026-10-15T08:30:00+08:00"), valuesByLabel: fg(1) },
      actorA,
      t.deps,
    );
    assert.equal(later.productionDayKey, "2026-10-15");
    assert.equal(later.projection, "applied");
    assert.equal(t.cell(fifteenth.id, SLOT), "1");
    assert.equal(t.cell(fourteenth.id, "19:00-20:00"), "4");
  });

  it("still recalculates a report-owned day through 2026-10-13", async () => {
    const t = setup();
    const board = t.insertBoard(REPORT_DAY, "1");
    const created = await submitDefectReport(
      { capture: capture(`${REPORT_DAY}T08:30:00+08:00`), valuesByLabel: fg(3) },
      actorA,
      t.deps,
    );
    assert.equal(created.projection, "applied");
    assert.equal(t.cell(board.id, SLOT), "3");

    await updateDefectReport(
      {
        submission: t.record(created.submissionId),
        values: t.edit(created.submissionId, fg(8)),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
      },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, SLOT), "8");

    t.setCell(board.id, SLOT, "99");
    const healed = await selfHealDerivedBoards(REPORT_DAY, actorA, t.deps);
    assert.equal(healed.slotsChanged, 1);
    assert.equal(t.cell(board.id, SLOT), "8");

    const moved = await updateDefectReport(
      {
        submission: t.record(created.submissionId),
        values: t.edit(created.submissionId, fg(8)),
        change: { mode: "edit", status: SubmissionStatus.PENDING },
        destinationSlot: DEST,
      },
      actorA,
      t.deps,
    );
    assert.equal(moved.projection, "applied");
    assert.equal(t.cell(board.id, SLOT), "");
    assert.equal(t.cell(board.id, DEST), "8");

    await updateDefectReport(
      { submission: t.record(created.submissionId), values: [], change: { mode: "cancel" } },
      actorA,
      t.deps,
    );
    assert.equal(t.cell(board.id, DEST), "");
    assert.equal(t.world.store.subs.get(created.submissionId)?.status, SubmissionStatus.CANCELLED);
  });
});

describe("isV2DefectReport", () => {
  it("identifies keyed DLRs only", () => {
    const dlr = { formVersion: { form: { name: "Production Daily Defect Loss Report" } } };
    assert.equal(isV2DefectReport({ ...dlr, idempotencyKey: "dlr:1" }), true);
    assert.equal(isV2DefectReport({ ...dlr, idempotencyKey: null }), false);
    assert.equal(
      isV2DefectReport({ idempotencyKey: "x", formVersion: { form: { name: "Other" } } }),
      false,
    );
  });
});
