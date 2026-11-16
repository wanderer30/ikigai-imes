import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { SHIFT_1_SLOTS, getSlotFieldLabel } from "@/lib/constants/management-board";
import { WHOLE_QUANTITY_MESSAGE } from "@/lib/quantities/whole-quantity";
import { assertCountInputsAreText } from "@/test-support/registered-inputs";
import {
  applyServerOwnedUpdates,
  buildPmbSavePayload,
  havePiOwnedActualsChanged,
  hydrateManagementBoardValues,
  managementBoardSchemaFor,
  serverOwnedFieldIds,
  serverOwnedSlotKeys,
  serverOwnedSlotUpdates,
  valueAfterLiveSnapshots,
} from "@/components/forms/management-board/useManagementBoard";

const slot = SHIFT_1_SLOTS[0]!;
const defectLabel = getSlotFieldLabel(slot, "Defective Qty");
const actualLabel = getSlotFieldLabel(slot, "Actual Quantity");

describe("serverOwnedSlotKeys", () => {
  it("adds Defective Qty to the Pi-owned keys only on derived boards", () => {
    assert.equal(serverOwnedSlotKeys(false).includes("defectiveQty"), false);
    assert.equal(serverOwnedSlotKeys(true).includes("defectiveQty"), true);
    assert.equal(serverOwnedSlotKeys(true).includes("actualQty"), true);
  });

  it("treats a projected Defective Qty change as a server change on derived boards", () => {
    const current = hydrateManagementBoardValues({ [actualLabel]: "5", [defectLabel]: "" });
    const incoming = { [actualLabel]: "5", [defectLabel]: "3" };
    assert.equal(havePiOwnedActualsChanged(current, incoming, serverOwnedSlotKeys(true)), true);
    assert.equal(havePiOwnedActualsChanged(current, incoming, serverOwnedSlotKeys(false)), false);
  });

  it("ignores a poll that started before the save refresh bumped the generation", () => {
    const savedQty = valueAfterLiveSnapshots<number | "">(
      "",
      [
        { startedGeneration: 0, value: 0 },
        { startedGeneration: 1, value: 4 },
      ],
      1,
    );
    assert.equal(savedQty, 4);
    assert.equal(
      valueAfterLiveSnapshots(4, [{ startedGeneration: 0, value: 0 }], 1),
      4,
    );
  });
});

describe("live refresh (serverOwnedSlotUpdates / applyServerOwnedUpdates)", () => {
  const planLabel = getSlotFieldLabel(slot, "Plan Quantity");
  const reasonLabel = getSlotFieldLabel(slot, "Reason for Delay/Advance");

  it("updates only server-owned values and never the operator's unsaved entries", () => {
    const current = hydrateManagementBoardValues({ [actualLabel]: "5", [defectLabel]: "1" });
    current.shift1Slots[0]!.planQty = 30;
    current.shift1Slots[0]!.reason = "typing…";

    const incoming = {
      [actualLabel]: "9",
      [defectLabel]: "2",
      [planLabel]: "10",
      [reasonLabel]: "someone else's text",
    };
    const updates = serverOwnedSlotUpdates(current, incoming, serverOwnedSlotKeys(true));
    const keys = updates.map((u) => `${u.shift}.${u.index}.${u.key}=${u.value}`);
    assert.ok(keys.includes("shift1Slots.0.actualQty=9"));
    assert.ok(keys.includes("shift1Slots.0.defectiveQty=2"));
    assert.ok(updates.every((u) => u.key !== "planQty" && u.key !== "reason"));

    const snapshot = applyServerOwnedUpdates(current, updates);
    assert.equal(snapshot.shift1Slots[0]!.actualQty, 9);
    assert.equal(snapshot.shift1Slots[0]!.defectiveQty, 2);
    assert.equal(snapshot.shift1Slots[0]!.planQty, 30);
    assert.equal(snapshot.shift1Slots[0]!.reason, "typing…");
    assert.equal(current.shift1Slots[0]!.actualQty, 5, "input snapshot is not mutated");
  });

  it("leaves Defective Qty alone on legacy boards and returns no updates when nothing changed", () => {
    const current = hydrateManagementBoardValues({ [actualLabel]: "5", [defectLabel]: "1" });
    const updates = serverOwnedSlotUpdates(
      current,
      { [actualLabel]: "5", [defectLabel]: "4" },
      serverOwnedSlotKeys(false),
    );
    assert.deepEqual(updates, []);
    assert.equal(applyServerOwnedUpdates(current, updates), current);
  });
});

describe("managementBoardSchemaFor (default-line board)", () => {
  const defaultLineBoard = () => ({
    ...hydrateManagementBoardValues({ Date: "2026-10-01" }),
    process: "Final Assembly",
    partName: "Lamp Housing",
    partNo: "LH-100",
  });

  it("requires a trimmed Line No. when creating or editing a board", () => {
    const blank = defaultLineBoard();
    assert.equal(blank.lineNo, "");
    for (const mode of ["create", "edit"] as const) {
      const empty = managementBoardSchemaFor(mode).safeParse(blank);
      assert.equal(empty.success, false, mode);
      assert.ok(!empty.success && empty.error.issues.some((i) => i.path[0] === "lineNo"), mode);
    }
    const trimmed = managementBoardSchemaFor("edit").safeParse({
      ...blank,
      lineNo: "  Assembly Line 1  ",
    });
    assert.equal(trimmed.success, true);
    assert.equal(trimmed.data?.lineNo, "Assembly Line 1");
  });

  it("requires whole-number Plan and Defective Qty; calculated fields may be negative", () => {
    const withSlot = (patch: Record<string, unknown>) => {
      const values = defaultLineBoard();
      return {
        ...values,
        shift1Slots: values.shift1Slots.map((row, i) => (i === 0 ? { ...row, ...patch } : row)),
      };
    };
    for (const mode of ["create", "edit"] as const) {
      const ok = managementBoardSchemaFor(mode).safeParse({
        ...withSlot({ planQty: "010", defectiveQty: "2", difference: -5, differenceSum: -5 }),
        lineNo: "1",
      });
      assert.equal(ok.success, true, mode);
      assert.equal(ok.data?.shift1Slots[0]?.planQty, 10);
      for (const raw of ["1.5", "-1", "1e3", "0x10", "+1", "5-", "abc"]) {
        const result = managementBoardSchemaFor(mode).safeParse({
          ...withSlot({ planQty: raw, defectiveQty: raw }),
          lineNo: "1",
        });
        assert.deepEqual(
          result.error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`).sort(),
          [
            `shift1Slots.0.defectiveQty: ${WHOLE_QUANTITY_MESSAGE}`,
            `shift1Slots.0.planQty: ${WHOLE_QUANTITY_MESSAGE}`,
          ],
          `${mode} ${raw}`,
        );
      }
    }
  });

  describe("derived boards (Defective Qty from Defect Loss Reports)", () => {
    const boardWith = (patch: Record<string, unknown>) => {
      const values = {
        ...hydrateManagementBoardValues({ Date: "2026-10-01", [defectLabel]: "1.5" }),
        process: "Final Assembly",
        partName: "Lamp Housing",
        partNo: "LH-100",
        lineNo: "1",
      };
      return {
        ...values,
        shift1Slots: values.shift1Slots.map((row, i) => (i === 0 ? { ...row, ...patch } : row)),
      };
    };
    const issues = (result: { error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }) =>
      (result.error?.issues ?? []).map((i) => `${i.path.join(".")}: ${i.message}`).sort();

    it("does not block a save on a stored decimal in the read-only Defective Qty", () => {
      const board = boardWith({});
      assert.equal(board.shift1Slots[0]!.defectiveQty, 1.5);
      for (const mode of ["create", "edit"] as const) {
        assert.equal(
          managementBoardSchemaFor(mode, { defectsDerived: true }).safeParse(board).success,
          true,
          mode,
        );
      }
    });

    it("still requires a whole-number Plan Qty", () => {
      for (const raw of ["1.5", "+1"]) {
        const result = managementBoardSchemaFor("edit", { defectsDerived: true }).safeParse(
          boardWith({ planQty: raw }),
        );
        assert.deepEqual(issues(result), [`shift1Slots.0.planQty: ${WHOLE_QUANTITY_MESSAGE}`], raw);
      }
    });

    it("keeps hand-entered Defective Qty strict on boards that are not derived", () => {
      for (const schema of [
        managementBoardSchemaFor("edit"),
        managementBoardSchemaFor("edit", { defectsDerived: false }),
      ]) {
        for (const raw of ["1.5", "abc", "+1"]) {
          const result = schema.safeParse(boardWith({ defectiveQty: raw }));
          assert.deepEqual(issues(result), [`shift1Slots.0.defectiveQty: ${WHOLE_QUANTITY_MESSAGE}`], raw);
        }
      }
    });

    it("the form resolver validates with the board's current defectsDerived value", () => {
      const source = readFileSync(
        path.join(path.dirname(fileURLToPath(import.meta.url)), "useManagementBoard.ts"),
        "utf8",
      );
      assert.match(
        source,
        /managementBoardSchemaFor\(mode, \{ defectsDerived: defectsDerivedRef\.current \}\)/,
      );
      assert.match(source, /defectsDerivedRef\.current = defectCellsReadOnly;/);
      assert.match(source, /useForm<ManagementBoardFormValues>\(\{\s*resolver,/);
    });
  });

  it("never sends the unchanged empty Line No. on save", () => {
    const payload = buildPmbSavePayload(
      [
        { fieldId: "f-line", value: "" },
        { fieldId: "f-part", value: "Bracket" },
      ],
      [
        { fieldId: "f-line", value: "" },
        { fieldId: "f-part", value: "" },
      ],
      new Set(),
    );
    assert.deepEqual(payload.values, [{ fieldId: "f-part", value: "Bracket" }]);
  });
});

describe("ManagementBoardForm quantity inputs", () => {
  it("Plan and Defective Qty are numeric text inputs; only the target percentages are number inputs", () => {
    assertCountInputsAreText(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "ManagementBoardForm.tsx"),
      ['"planQty"', '"defectiveQty"'],
      ['"targetEfficiency"', '"targetDefect"'],
    );
  });
});

describe("buildPmbSavePayload", () => {
  const ids = new Map([
    [getSlotFieldLabel(slot, "Plan Quantity"), "f-plan"],
    [getSlotFieldLabel(slot, "Actual Quantity"), "f-actual"],
    [getSlotFieldLabel(slot, "Difference"), "f-diff"],
    [getSlotFieldLabel(slot, "Defective Qty"), "f-defect"],
    ["Part Name", "f-part"],
  ]);

  it("sends only changed fields with their original values and never server-owned fields", () => {
    const skip = serverOwnedFieldIds(ids, serverOwnedSlotKeys(true));
    assert.deepEqual([...skip].sort(), ["f-actual", "f-defect", "f-diff"]);

    const payload = buildPmbSavePayload(
      [
        { fieldId: "f-plan", value: 50 },
        { fieldId: "f-actual", value: 0 },
        { fieldId: "f-diff", value: -50 },
        { fieldId: "f-defect", value: 3 },
        { fieldId: "f-part", value: "Bracket" },
      ],
      [
        { fieldId: "f-plan", value: null },
        { fieldId: "f-actual", value: 40 },
        { fieldId: "f-diff", value: 40 },
        { fieldId: "f-defect", value: 1 },
        { fieldId: "f-part", value: "Bracket " },
      ],
      skip,
    );
    assert.deepEqual(payload.values, [{ fieldId: "f-plan", value: 50 }]);
    assert.deepEqual(payload.baseValues, [{ fieldId: "f-plan", value: "" }]);
  });

  it("allows demo-generated Actual Qty field ids through the save payload", () => {
    const skip = serverOwnedFieldIds(ids, serverOwnedSlotKeys(false));
    const payload = buildPmbSavePayload(
      [
        { fieldId: "f-plan", value: 45 },
        { fieldId: "f-actual", value: 40 },
      ],
      [
        { fieldId: "f-plan", value: "" },
        { fieldId: "f-actual", value: "" },
      ],
      skip,
      new Set(["f-actual"]),
    );
    assert.deepEqual(
      payload.values.map((row) => row.fieldId).sort(),
      ["f-actual", "f-plan"],
    );
  });

  it("keeps Defective Qty editable on legacy boards", () => {
    const payload = buildPmbSavePayload(
      [{ fieldId: "f-defect", value: 3 }],
      [{ fieldId: "f-defect", value: 1 }],
      serverOwnedFieldIds(ids, serverOwnedSlotKeys(false)),
    );
    assert.deepEqual(payload.baseValues, [{ fieldId: "f-defect", value: "1" }]);
  });
});
