import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma, SubmissionStatus, UserRole } from "@prisma/client";
import { toErrorMessage } from "@/lib/actions/action-result";
import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  SLOT_FIELDS,
  getSlotFieldLabel,
  type SlotFieldKey,
} from "@/lib/constants/management-board";
import { QuantityValidationError } from "@/lib/quantities/whole-quantity";
import { StatusConflictError } from "@/lib/submission-access";
import { createFakeAssemblyWorld } from "@/test-support/fake-assembly-db";
import { SystemBusyError } from "./assembly-record-lock";
import {
  PMB_LINE_HAS_DEFECTS_MESSAGE,
  PMB_LINE_TAKEN_MESSAGE,
  PMB_RELOAD_MESSAGE,
  PmbFieldConflictError,
  PmbIdentityLockedError,
  PmbLineChangeBlockedError,
  createPmbUpdateDeps,
  planPmbUpdate,
  prepareNewPmbValues,
  sameFieldValue,
  updateManagementBoard,
} from "./pmb-update.service";
import { StaleRecordError } from "./pmb-defect-projection.service";

const DAY = "2026-10-02";
const SLOT = "8:15-9:00";
const NEXT = "9:00-10:00";

function setup() {
  const fake = createFakeAssemblyWorld();
  const fields = fake.world.forms.find((f) => f.id === "pmb")!.versions[0]!.fields;
  const id = (label: string) => fake.fieldId("pmb-v1", label);
  const slot = (s: string, field: SlotFieldKey) => id(getSlotFieldLabel(s, field));
  const board = fake.insertBoard(DAY, "1", {
    values: new Map([
      [id("Date"), DAY],
      [id("Line No."), "1"],
      [id("Part Name"), "Bracket"],
    ]),
  });
  const deps = createPmbUpdateDeps(fake.client as never, {
    databaseUrl: "file:./fake.db",
    now: () => fake.world.now,
    lockBoard: async (tx) => {
      await (tx as { $executeRaw: (q: TemplateStringsArray) => Promise<unknown> }).$executeRaw`lock-board`;
    },
  });
  const stored = (fieldId: string) => fake.world.store.subs.get(board.id)!.values.get(fieldId) ?? "";
  /** Snapshot of what a user's page loaded (base values). */
  const snapshot = () => new Map(fake.world.store.subs.get(board.id)!.values);
  const save = (
    edits: Record<string, string>,
    base: Map<string, string>,
    options: {
      status?: SubmissionStatus;
      baseStatus?: SubmissionStatus;
      derivedDefects?: boolean;
      actorId?: string;
      role?: UserRole;
      deps?: typeof deps;
    } = {},
  ) =>
    updateManagementBoard(
      {
        submissionId: board.id,
        fields,
        incoming: Object.entries(edits).map(([fieldId, value]) => ({ fieldId, value })),
        base: Object.keys(edits).map((fieldId) => ({ fieldId, value: base.get(fieldId) ?? "" })),
        status: options.status ?? SubmissionStatus.PENDING,
        baseStatus: options.baseStatus ?? SubmissionStatus.PENDING,
        derivedDefects: options.derivedDefects ?? false,
        actorId: options.actorId ?? "user-a",
        actorRole: options.role ?? UserRole.STANDARD_USER,
      },
      options.deps ?? deps,
    );
  const setStatus = (status: SubmissionStatus) => {
    fake.world.store.subs.get(board.id)!.status = status;
  };
  const statusOf = () => fake.world.store.subs.get(board.id)!.status;
  /** The Pi path: Actual Quantity plus its recalculated sums, under the same board lock. */
  const piCount = (s: string, actual: string, actualSum: string, difference: string) =>
    fake.client.$transaction(async (tx) => {
      const client = tx as typeof fake.client;
      await client.$executeRaw();
      for (const [field, value] of [
        ["Actual Quantity", actual],
        ["Actual Sum", actualSum],
        ["Difference", difference],
        ["Difference Sum", difference],
      ] as const) {
        await client.submissionValue.upsert({
          where: { submissionId_fieldId: { submissionId: board.id, fieldId: slot(s, field) } },
          create: { value },
          update: { value },
        });
      }
      await client.formSubmission.update({ where: { id: board.id }, data: { updatedAt: new Date() } });
    });
  return { ...fake, fields, board, deps, id, slot, stored, snapshot, save, piCount, setStatus, statusOf };
}

describe("updateManagementBoard: Pi and operator concurrency", () => {
  it("a Pi count after the page loaded neither conflicts nor is overwritten; sums are recalculated", async () => {
    const t = setup();
    const base = t.snapshot();
    await t.piCount(SLOT, "40", "40", "40");

    await t.save({ [t.slot(SLOT, "Plan Quantity")]: "50" }, base);

    assert.equal(t.stored(t.slot(SLOT, "Actual Quantity")), "40");
    assert.equal(t.stored(t.slot(SLOT, "Plan Quantity")), "50");
    assert.equal(t.stored(t.slot(SLOT, "Plan Sum")), "50");
    assert.equal(t.stored(t.slot(SLOT, "Actual Sum")), "40");
    assert.equal(t.stored(t.slot(SLOT, "Difference")), "-10");
    assert.equal(t.stored(t.slot(SLOT, "Difference Sum")), "-10");
  });

  it("a stale browser value for Actual Qty and its sums is ignored", async () => {
    const t = setup();
    const base = t.snapshot();
    await t.piCount(SLOT, "40", "40", "40");

    await t.save(
      {
        [t.slot(SLOT, "Actual Quantity")]: "0",
        [t.slot(SLOT, "Actual Sum")]: "0",
        [t.slot(SLOT, "Difference")]: "0",
        [t.slot(SLOT, "Difference Sum")]: "0",
        [t.slot(SLOT, "Reason for Delay/Advance")]: "Changeover",
      },
      base,
    );

    assert.equal(t.stored(t.slot(SLOT, "Actual Quantity")), "40");
    assert.equal(t.stored(t.slot(SLOT, "Actual Sum")), "40");
    assert.equal(t.stored(t.slot(SLOT, "Difference")), "40");
    assert.equal(t.stored(t.slot(SLOT, "Reason for Delay/Advance")), "Changeover");
  });

  it("an operator and the Pi changing different fields both keep their values", async () => {
    const t = setup();
    const base = t.snapshot();
    await Promise.all([
      t.save({ [t.slot(NEXT, "Reason for Delay/Advance")]: "Material late" }, base),
      t.piCount(SLOT, "12", "12", "12"),
    ]);
    assert.equal(t.stored(t.slot(NEXT, "Reason for Delay/Advance")), "Material late");
    assert.equal(t.stored(t.slot(SLOT, "Actual Quantity")), "12");
  });

  it("two operators changing different fields both succeed", async () => {
    const t = setup();
    const baseA = t.snapshot();
    const baseB = t.snapshot();
    await t.save({ [t.slot(SLOT, "Plan Quantity")]: "30" }, baseA, { actorId: "user-a" });
    await t.save({ [t.id("Part Name")]: "Cover" }, baseB, { actorId: "user-b" });
    assert.equal(t.stored(t.slot(SLOT, "Plan Quantity")), "30");
    assert.equal(t.stored(t.id("Part Name")), "Cover");
  });

  it("two operators changing the same field: the second save is rejected and names the field", async () => {
    const t = setup();
    const baseA = t.snapshot();
    const baseB = t.snapshot();
    await t.save({ [t.slot(SLOT, "Plan Quantity")]: "30" }, baseA, { actorId: "user-a" });
    await assert.rejects(
      t.save({ [t.slot(SLOT, "Plan Quantity")]: "35" }, baseB, { actorId: "user-b" }),
      (error: unknown) =>
        error instanceof PmbFieldConflictError &&
        error instanceof StaleRecordError &&
        error.message.includes(getSlotFieldLabel(SLOT, "Plan Quantity")),
    );
    assert.equal(t.stored(t.slot(SLOT, "Plan Quantity")), "30");
  });

  it("conflict messages stay short enough to reach the user, even with the longest labels", () => {
    const longest = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS]
      .flatMap((slot) => SLOT_FIELDS.map((field) => getSlotFieldLabel(slot, field)))
      .sort((a, b) => b.length - a.length);
    for (const count of [1, 2, 3, 4, 10]) {
      const labels = longest.slice(0, count);
      const error = new PmbFieldConflictError(labels);
      assert.ok(error instanceof StaleRecordError);
      assert.equal(toErrorMessage(error, "Unable to save"), error.message, `${count} conflicts`);
      assert.match(error.message, /Reload/);
      if (count <= 2) {
        for (const label of labels) assert.ok(error.message.includes(label), label);
      } else {
        assert.ok(error.message.includes(labels[0]!));
        assert.ok(error.message.includes(labels[1]!));
        assert.ok(!error.message.includes(labels[2]!));
        assert.ok(error.message.includes(`and ${count - 2} more`));
      }
    }
  });

  it("the same change made by both operators is not a conflict", async () => {
    const t = setup();
    const baseA = t.snapshot();
    const baseB = t.snapshot();
    await t.save({ [t.slot(SLOT, "Plan Quantity")]: "30" }, baseA);
    const second = await t.save({ [t.slot(SLOT, "Plan Quantity")]: "30" }, baseB);
    assert.equal(second.noop, true);
  });

  it("a save without base values (old page) is rejected with a reload message", async () => {
    const t = setup();
    await assert.rejects(
      updateManagementBoard(
        {
          submissionId: t.board.id,
          fields: t.fields,
          incoming: [{ fieldId: t.slot(SLOT, "Plan Quantity"), value: "9" }],
          base: undefined,
          status: SubmissionStatus.PENDING,
          baseStatus: SubmissionStatus.PENDING,
          derivedDefects: false,
          actorId: "user-a",
          actorRole: UserRole.STANDARD_USER,
        },
        t.deps,
      ),
      (error: unknown) => error instanceof StaleRecordError && error.message === PMB_RELOAD_MESSAGE,
    );
  });

  it("drops Defective Qty on derived boards and keeps it editable on legacy boards", async () => {
    const t = setup();
    const base = t.snapshot();
    t.setCell(t.board.id, SLOT, "5");
    await t.save({ [t.slot(SLOT, "Defective Qty")]: "99" }, base, { derivedDefects: true });
    assert.equal(t.cell(t.board.id, SLOT), "5");

    const legacy = setup();
    await legacy.save({ [legacy.slot(SLOT, "Defective Qty")]: "7" }, legacy.snapshot());
    assert.equal(legacy.cell(legacy.board.id, SLOT), "7");
  });
});

describe("updateManagementBoard: identity", () => {
  for (const role of ["STANDARD_USER", "ADMIN"]) {
    it(`rejects changing Date (${role})`, async () => {
      const t = setup();
      await assert.rejects(
        t.save({ [t.id("Date")]: "2026-10-01" }, t.snapshot(), {
          actorId: role === "ADMIN" ? "admin" : "user-a",
          role: role as UserRole,
        }),
        PmbIdentityLockedError,
      );
      assert.equal(t.stored(t.id("Date")), DAY);
    });
  }

  it("accepts the unchanged Line No. and Date alongside other edits", async () => {
    const t = setup();
    await t.save(
      { [t.id("Line No.")]: " 1 ", [t.id("Date")]: DAY, [t.id("Part Name")]: "Cover" },
      t.snapshot(),
    );
    assert.equal(t.stored(t.id("Part Name")), "Cover");
  });

  it("allows changing Line No. and syncs productionLineKey when the hour has no defect reports", async () => {
    const t = setup();
    await t.save({ [t.id("Line No.")]: "3" }, t.snapshot());
    assert.equal(t.stored(t.id("Line No.")), "3");
    assert.equal(t.world.store.subs.get(t.board.id)!.productionLineKey, "3");
  });

  it("allows filling a blank Line No. on a saved board when reassignment is safe", async () => {
    const t = setup();
    t.world.store.subs.get(t.board.id)!.values.set(t.id("Line No."), "");
    await t.save({ [t.id("Line No.")]: "3" }, t.snapshot());
    assert.equal(t.stored(t.id("Line No.")), "3");
    assert.equal(t.world.store.subs.get(t.board.id)!.productionLineKey, "3");
  });

  it("rejects clearing Line No. to blank and trims free-text names", async () => {
    const t = setup();
    await assert.rejects(
      () => t.save({ [t.id("Line No.")]: "   " }, t.snapshot()),
      (error: unknown) =>
        error instanceof PmbLineChangeBlockedError && error.message === "Line No. is required.",
    );
    await t.save({ [t.id("Line No.")]: "  Assembly Line 1  " }, t.snapshot());
    assert.equal(t.stored(t.id("Line No.")), "Assembly Line 1");
    assert.equal(t.world.store.subs.get(t.board.id)!.productionLineKey, "Assembly Line 1");
  });

  it("blocks Line No. changes when the line already has a category defect report", async () => {
    const t = setup();
    t.world.store.categoryReports.set("cdr-1", {
      id: "cdr-1",
      productionDayKey: DAY,
      productionLineKey: "1",
      slotLabel: SLOT,
      status: SubmissionStatus.PENDING,
      idempotencyKey: "cdr:1",
      partName: "Bracket",
      partNo: "BR-1",
      lineNo: "1",
      createdBy: "user-a",
      updatedBy: "user-a",
      createdAt: t.world.now,
      updatedAt: t.world.now,
      quantities: [{ id: "cdq-1", categoryKey: "parts-manufacturing:scratch", quantity: 2 }],
    });
    await assert.rejects(
      t.save({ [t.id("Line No.")]: "2" }, t.snapshot()),
      (error: unknown) =>
        error instanceof PmbLineChangeBlockedError && error.message === PMB_LINE_HAS_DEFECTS_MESSAGE,
    );
    assert.equal(t.stored(t.id("Line No.")), "1");
    assert.equal(t.world.store.subs.get(t.board.id)!.productionLineKey, "1");
  });

  it("blocks Line No. changes when the target line already has an active board", async () => {
    const t = setup();
    t.insertBoard(DAY, "2", {
      values: new Map([
        [t.id("Date"), DAY],
        [t.id("Line No."), "2"],
        [t.id("Part Name"), "Other"],
      ]),
    });
    await assert.rejects(
      t.save({ [t.id("Line No.")]: "2" }, t.snapshot()),
      (error: unknown) =>
        error instanceof PmbLineChangeBlockedError && error.message === PMB_LINE_TAKEN_MESSAGE,
    );
    assert.equal(t.world.store.subs.get(t.board.id)!.productionLineKey, "1");
  });
});

describe("planPmbUpdate", () => {
  it("recalculates running sums across the shift from the merged plan and stored actuals", () => {
    const t = setup();
    const stored = new Map([
      [t.slot(SLOT, "Plan Quantity"), "10"],
      [t.slot(SLOT, "Actual Quantity"), "8"],
      [t.slot(NEXT, "Actual Quantity"), "5"],
    ]);
    const plan = planPmbUpdate({
      fields: t.fields,
      stored,
      incoming: [{ fieldId: t.slot(NEXT, "Plan Quantity"), value: "6" }],
      base: new Map(),
      derivedDefects: false,
    });
    const written = new Map(plan.writes.map((w) => [w.fieldId, w.value]));
    assert.equal(written.get(t.slot(NEXT, "Plan Quantity")), "6");
    assert.equal(written.get(t.slot(NEXT, "Plan Sum")), "16");
    assert.equal(written.get(t.slot(NEXT, "Actual Sum")), "13");
    assert.equal(written.get(t.slot(NEXT, "Difference")), "-1");
    assert.equal(written.get(t.slot(NEXT, "Difference Sum")), "-3");
    assert.equal(written.has(t.slot(NEXT, "Actual Quantity")), false);
  });

  it("continues Plan Sum and Actual Sum from Shift 1 into Shift 2", () => {
    const t = setup();
    const shift1Last = SHIFT_1_SLOTS[SHIFT_1_SLOTS.length - 1]!;
    const shift2First = SHIFT_2_SLOTS[0]!;
    const stored = new Map<string, string>();
    for (const slot of SHIFT_1_SLOTS) {
      stored.set(t.slot(slot, "Plan Quantity"), "45");
    }
    stored.set(t.slot(shift1Last, "Actual Quantity"), "40");
    stored.set(t.slot(shift2First, "Plan Quantity"), "45");
    stored.set(t.slot(shift2First, "Actual Quantity"), "38");

    const plan = planPmbUpdate({
      fields: t.fields,
      stored,
      incoming: [{ fieldId: t.slot(shift2First, "Plan Quantity"), value: "45" }],
      base: new Map([[t.slot(shift2First, "Plan Quantity"), "45"]]),
      derivedDefects: false,
    });
    const written = new Map(plan.writes.map((w) => [w.fieldId, w.value]));
    // 12 × 45 = 540 at end of Shift 1; first Shift 2 Plan Sum continues to 585.
    assert.equal(written.get(t.slot(shift1Last, "Plan Sum")), "540");
    assert.equal(written.get(t.slot(shift1Last, "Actual Sum")), "40");
    assert.equal(written.get(t.slot(shift2First, "Plan Sum")), "585");
    assert.equal(written.get(t.slot(shift2First, "Actual Sum")), "78");
  });

  it("normalizes a reformatted count, so it is neither a change nor a conflict", () => {
    const t = setup();
    const plan = planPmbUpdate({
      fields: t.fields,
      stored: new Map([
        [t.slot(SLOT, "Plan Quantity"), "5"],
        [t.slot(NEXT, "Plan Quantity"), "5"],
      ]),
      incoming: [
        { fieldId: t.slot(SLOT, "Plan Quantity"), value: " 05 " },
        { fieldId: t.slot(NEXT, "Plan Quantity"), value: "6" },
      ],
      base: new Map([
        [t.slot(SLOT, "Plan Quantity"), "05"],
        [t.slot(NEXT, "Plan Quantity"), "5.00"],
      ]),
      derivedDefects: false,
    });
    const written = new Map(plan.writes.map((w) => [w.fieldId, w.value]));
    assert.deepEqual(plan.conflicts, []);
    assert.equal(written.has(t.slot(SLOT, "Plan Quantity")), false);
    assert.equal(written.get(t.slot(NEXT, "Plan Quantity")), "6");
  });

  it("persists demo-shaped Actual Qty on completed slots and recalculates from them", () => {
    const t = setup();
    const completed = "21:00-22:00";
    const inProgress = "22:00-22:30";
    const now = new Date("2026-10-02T22:19:00+08:00");
    const plan = planPmbUpdate({
      fields: t.fields,
      stored: new Map([
        [t.id("Date"), DAY],
        [t.slot(completed, "Plan Quantity"), "45"],
        [t.slot(completed, "Actual Quantity"), ""],
        [t.slot(inProgress, "Plan Quantity"), "45"],
        [t.slot(inProgress, "Actual Quantity"), "12"],
      ]),
      incoming: [
        { fieldId: t.slot(completed, "Plan Quantity"), value: "45" },
        { fieldId: t.slot(completed, "Actual Quantity"), value: "40" },
        { fieldId: t.slot(inProgress, "Actual Quantity"), value: "41" },
      ],
      base: new Map([
        [t.slot(completed, "Plan Quantity"), "45"],
        [t.slot(completed, "Actual Quantity"), ""],
        [t.slot(inProgress, "Actual Quantity"), "12"],
      ]),
      derivedDefects: false,
      productionDayKey: DAY,
      now,
    });
    const written = new Map(plan.writes.map((w) => [w.fieldId, w.value]));
    assert.equal(written.get(t.slot(completed, "Actual Quantity")), "40");
    assert.equal(written.has(t.slot(inProgress, "Actual Quantity")), false);
    assert.equal(written.get(t.slot(completed, "Actual Sum")), "40");
    assert.equal(written.get(t.slot(completed, "Difference")), "-5");
  });

  it("rejects Actual Qty outside the demo range even on completed slots", () => {
    const t = setup();
    const completed = "21:00-22:00";
    const plan = planPmbUpdate({
      fields: t.fields,
      stored: new Map([[t.slot(completed, "Actual Quantity"), ""]]),
      incoming: [{ fieldId: t.slot(completed, "Actual Quantity"), value: "999" }],
      base: new Map([[t.slot(completed, "Actual Quantity"), ""]]),
      derivedDefects: false,
      productionDayKey: DAY,
      now: new Date("2026-10-02T22:19:00+08:00"),
    });
    assert.equal(
      plan.writes.some((w) => w.fieldId === t.slot(completed, "Actual Quantity")),
      false,
    );
  });
});

describe("sameFieldValue", () => {
  it("treats trimmed text and equal numbers as the same, but not different text", () => {
    assert.equal(sameFieldValue(" a ", "a"), true);
    assert.equal(sameFieldValue("5", "5.0"), true);
    assert.equal(sameFieldValue("007", "7"), true);
    assert.equal(sameFieldValue("-3", "-3.00"), true);
    assert.equal(sameFieldValue("", null), true);
    assert.equal(sameFieldValue("5", "6"), false);
    assert.equal(sameFieldValue("", "0"), false);
    assert.equal(sameFieldValue("1e1", "10"), false);
    assert.equal(sameFieldValue("0x10", "16"), false);
    assert.equal(sameFieldValue("2026-10-02", "2026-10-02 "), true);
    assert.equal(sameFieldValue("Bracket", "bracket"), false);
  });
});

describe("prepareNewPmbValues", () => {
  it("drops forged server-owned slot fields and recalculates sums from Plan Quantity", () => {
    const t = setup();
    const values = prepareNewPmbValues({
      fields: t.fields,
      values: [
        { fieldId: t.id("Part Name"), value: "Bracket" },
        { fieldId: t.slot(SLOT, "Plan Quantity"), value: "10" },
        { fieldId: t.slot(NEXT, "Plan Quantity"), value: "5" },
        { fieldId: t.slot(SLOT, "Actual Quantity"), value: "999" },
        { fieldId: t.slot(SLOT, "Actual Sum"), value: "999" },
        { fieldId: t.slot(SLOT, "Difference"), value: "999" },
        { fieldId: t.slot(SLOT, "Difference Sum"), value: "999" },
        { fieldId: t.slot(NEXT, "Plan Sum"), value: "999" },
        { fieldId: "not-a-field", value: "x" },
      ],
      derivedDefects: false,
      productionDayKey: DAY,
      now: new Date("2026-10-02T22:19:00+08:00"),
    });
    const byId = new Map(values.map((v) => [v.fieldId, v.value]));
    assert.equal(byId.get(t.id("Part Name")), "Bracket");
    assert.equal(byId.has(t.slot(SLOT, "Actual Quantity")), false);
    assert.equal(byId.has("not-a-field"), false);
    assert.equal(byId.get(t.slot(SLOT, "Plan Sum")), "10");
    assert.equal(byId.get(t.slot(NEXT, "Plan Sum")), "15");
    assert.notEqual(byId.get(t.slot(SLOT, "Actual Sum")), "999");
    assert.notEqual(byId.get(t.slot(SLOT, "Difference")), "999");
    assert.notEqual(byId.get(t.slot(SLOT, "Difference Sum")), "999");
  });

  it("keeps demo-shaped Actual Qty on completed slots when creating a board", () => {
    const t = setup();
    const completed = "21:00-22:00";
    const values = prepareNewPmbValues({
      fields: t.fields,
      values: [
        { fieldId: t.id("Date"), value: DAY },
        { fieldId: t.slot(completed, "Plan Quantity"), value: "45" },
        { fieldId: t.slot(completed, "Actual Quantity"), value: "38" },
      ],
      derivedDefects: false,
      productionDayKey: DAY,
      now: new Date("2026-10-02T22:19:00+08:00"),
    });
    const byId = new Map(values.map((v) => [v.fieldId, v.value]));
    assert.equal(byId.get(t.slot(completed, "Actual Quantity")), "38");
    assert.equal(byId.get(t.slot(completed, "Actual Sum")), "38");
    assert.equal(byId.get(t.slot(completed, "Difference")), "-7");
  });

  it("drops Defective Qty only on derived days", () => {
    const t = setup();
    const input = [{ fieldId: t.slot(SLOT, "Defective Qty"), value: "4" }];
    assert.equal(
      prepareNewPmbValues({ fields: t.fields, values: input, derivedDefects: true }).some(
        (v) => v.fieldId === t.slot(SLOT, "Defective Qty"),
      ),
      false,
    );
    assert.equal(
      prepareNewPmbValues({ fields: t.fields, values: input, derivedDefects: false }).find(
        (v) => v.fieldId === t.slot(SLOT, "Defective Qty"),
      )?.value,
      "4",
    );
  });
});

describe("PMB counts: Plan Quantity and hand-entered Defective Qty", () => {
  const INVALID = ["1.5", "5.0", "-1", "+1", "1e3", "0x10", "abc"];
  const isCountError = (label: string) => (error: unknown) =>
    error instanceof QuantityValidationError && (error as Error).message.includes(`"${label}"`);

  it("create rejects invalid Plan Quantity and legacy-board Defective Qty, naming the field", () => {
    const t = setup();
    for (const field of ["Plan Quantity", "Defective Qty"] as const) {
      for (const raw of INVALID) {
        assert.throws(
          () =>
            prepareNewPmbValues({
              fields: t.fields,
              values: [{ fieldId: t.slot(SLOT, field), value: raw }],
              derivedDefects: false,
            }),
          isCountError(getSlotFieldLabel(SLOT, field)),
          `${field}=${raw}`,
        );
      }
    }
  });

  it("create normalizes counts and recalculates sums from the normalized Plan Quantity", () => {
    const t = setup();
    const byId = new Map(
      prepareNewPmbValues({
        fields: t.fields,
        values: [
          { fieldId: t.slot(SLOT, "Plan Quantity"), value: "010" },
          { fieldId: t.slot(NEXT, "Plan Quantity"), value: " 5 " },
          { fieldId: t.slot(SLOT, "Defective Qty"), value: "002" },
        ],
        derivedDefects: false,
      }).map((v) => [v.fieldId, v.value]),
    );
    assert.equal(byId.get(t.slot(SLOT, "Plan Quantity")), "10");
    assert.equal(byId.get(t.slot(NEXT, "Plan Quantity")), "5");
    assert.equal(byId.get(t.slot(SLOT, "Defective Qty")), "2");
    assert.equal(byId.get(t.slot(NEXT, "Plan Sum")), "15");
  });

  it("create stores a normalized Defective Qty when the day is not report-owned", () => {
    const t = setup();
    const values = prepareNewPmbValues({
      fields: t.fields,
      values: [{ fieldId: t.slot(SLOT, "Defective Qty"), value: "002" }],
      derivedDefects: false,
    });
    assert.equal(values.find((v) => v.fieldId === t.slot(SLOT, "Defective Qty"))?.value, "2");
  });

  it("create ignores a forged Defective Qty on derived days, even an invalid one", () => {
    const t = setup();
    const values = prepareNewPmbValues({
      fields: t.fields,
      values: [{ fieldId: t.slot(SLOT, "Defective Qty"), value: "1.5" }],
      derivedDefects: true,
    });
    assert.equal(values.some((v) => v.fieldId === t.slot(SLOT, "Defective Qty")), false);
  });

  it("update rejects invalid counts and writes nothing", async () => {
    for (const field of ["Plan Quantity", "Defective Qty"] as const) {
      for (const raw of INVALID) {
        const t = setup();
        await assert.rejects(
          t.save({ [t.slot(SLOT, field)]: raw, [t.id("Part Name")]: "Cover" }, t.snapshot()),
          isCountError(getSlotFieldLabel(SLOT, field)),
          `${field}=${raw}`,
        );
        assert.equal(t.stored(t.slot(SLOT, field)), "");
        assert.equal(t.stored(t.id("Part Name")), "Bracket");
      }
    }
  });

  it("update stores normalized counts and recalculates sums; derived Defective Qty stays server-owned", async () => {
    const t = setup();
    await t.save({ [t.slot(SLOT, "Plan Quantity")]: "012", [t.slot(SLOT, "Defective Qty")]: "03" }, t.snapshot());
    assert.equal(t.stored(t.slot(SLOT, "Plan Quantity")), "12");
    assert.equal(t.stored(t.slot(SLOT, "Plan Sum")), "12");
    assert.equal(t.stored(t.slot(SLOT, "Defective Qty")), "3");

    const derived = setup();
    derived.setCell(derived.board.id, SLOT, "5");
    await derived.save({ [derived.slot(SLOT, "Defective Qty")]: "1.5" }, derived.snapshot(), {
      derivedDefects: true,
    });
    assert.equal(derived.cell(derived.board.id, SLOT), "5");
  });

  it("stores a typed operator Defective Qty and leaves Actual Quantity and Actual Sum", async () => {
    const t = setup();
    await t.piCount(SLOT, "40", "40", "0");
    await t.save({ [t.slot(SLOT, "Plan Quantity")]: "50" }, t.snapshot());
    t.setCell(t.board.id, SLOT, "8");
    await t.save({ [t.slot(SLOT, "Defective Qty")]: "002" }, t.snapshot());
    assert.equal(t.stored(t.slot(SLOT, "Defective Qty")), "2");
    assert.equal(t.stored(t.slot(SLOT, "Actual Quantity")), "40");
    assert.equal(t.stored(t.slot(SLOT, "Actual Sum")), "40");

    const invalid = setup();
    await invalid.piCount(SLOT, "40", "40", "0");
    await invalid.save({ [invalid.slot(SLOT, "Plan Quantity")]: "50" }, invalid.snapshot());
    invalid.setCell(invalid.board.id, SLOT, "8");
    const base = invalid.snapshot();
    await assert.rejects(
      invalid.save({ [invalid.slot(SLOT, "Defective Qty")]: "1.5" }, base),
      (error: unknown) =>
        error instanceof QuantityValidationError &&
        (error as Error).message.includes(`"${getSlotFieldLabel(SLOT, "Defective Qty")}"`),
    );
    assert.equal(invalid.stored(invalid.slot(SLOT, "Defective Qty")), "8");
    assert.equal(invalid.stored(invalid.slot(SLOT, "Actual Quantity")), "40");
    assert.equal(invalid.stored(invalid.slot(SLOT, "Actual Sum")), "40");
  });
});

describe("updateManagementBoard: status under the lock", () => {
  it("an admin's stale save keeps a status changed after the page loaded", async () => {
    const t = setup();
    const base = t.snapshot();
    t.setStatus(SubmissionStatus.DONE);
    const result = await t.save({ [t.id("Part Name")]: "Cover" }, base, {
      role: UserRole.ADMIN,
      actorId: "admin",
      status: SubmissionStatus.PENDING,
      baseStatus: SubmissionStatus.PENDING,
    });
    assert.equal(t.statusOf(), SubmissionStatus.DONE);
    assert.equal(result.status, SubmissionStatus.DONE);
    assert.equal(t.stored(t.id("Part Name")), "Cover");
  });

  it("an admin's deliberate status change from a stale status is rejected and writes nothing", async () => {
    const t = setup();
    const base = t.snapshot();
    t.setStatus(SubmissionStatus.DONE);
    await assert.rejects(
      t.save({ [t.id("Part Name")]: "Cover" }, base, {
        role: UserRole.ADMIN,
        actorId: "admin",
        status: SubmissionStatus.CANCELLED,
        baseStatus: SubmissionStatus.PENDING,
      }),
      StatusConflictError,
    );
    assert.equal(t.statusOf(), SubmissionStatus.DONE);
    assert.equal(t.stored(t.id("Part Name")), "Bracket");
  });

  it("an admin's deliberate status change from the current status is applied", async () => {
    const t = setup();
    const result = await t.save({}, t.snapshot(), {
      role: UserRole.ADMIN,
      actorId: "admin",
      status: SubmissionStatus.DONE,
      baseStatus: SubmissionStatus.PENDING,
    });
    assert.equal(result.noop, false);
    assert.equal(result.previousStatus, SubmissionStatus.PENDING);
    assert.equal(t.statusOf(), SubmissionStatus.DONE);
  });

  it("a standard user's save never changes status, even with a forged status", async () => {
    const t = setup();
    t.setStatus(SubmissionStatus.NEEDS_REVISION);
    await t.save({ [t.id("Part Name")]: "Cover" }, t.snapshot(), {
      status: SubmissionStatus.DONE,
      baseStatus: SubmissionStatus.NEEDS_REVISION,
    });
    assert.equal(t.statusOf(), SubmissionStatus.NEEDS_REVISION);
    assert.equal(t.stored(t.id("Part Name")), "Cover");
  });

  it("a standard user's save is rejected if the board was marked Done after the page loaded", async () => {
    const t = setup();
    const base = t.snapshot();
    t.setStatus(SubmissionStatus.DONE);
    await assert.rejects(
      t.save({ [t.id("Part Name")]: "Cover" }, base),
      /permission to edit/,
    );
    assert.equal(t.stored(t.id("Part Name")), "Bracket");
    assert.equal(t.statusOf(), SubmissionStatus.DONE);
  });
});

describe("updateManagementBoard: lock retry", () => {
  const lockTimeout = () =>
    new Prisma.PrismaClientKnownRequestError("Lock wait timeout exceeded", {
      code: "P2034",
      clientVersion: "test",
    });

  it("retries a lock timeout and then saves once", async () => {
    const t = setup();
    let calls = 0;
    const deps = {
      ...t.deps,
      retry: { sleep: async () => undefined },
      lockBoard: async () => {
        calls++;
        if (calls === 1) throw lockTimeout();
      },
    };
    await t.save({ [t.id("Part Name")]: "Cover" }, t.snapshot(), { deps });
    assert.equal(calls, 2);
    assert.equal(t.stored(t.id("Part Name")), "Cover");
  });

  it("gives up with a busy error after repeated lock timeouts and writes nothing", async () => {
    const t = setup();
    const deps = {
      ...t.deps,
      retry: { sleep: async () => undefined },
      lockBoard: async () => {
        throw lockTimeout();
      },
    };
    await assert.rejects(t.save({ [t.id("Part Name")]: "Cover" }, t.snapshot(), { deps }), SystemBusyError);
    assert.equal(t.stored(t.id("Part Name")), "Bracket");
  });
});
