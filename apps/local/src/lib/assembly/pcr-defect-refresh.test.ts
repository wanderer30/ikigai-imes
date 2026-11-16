import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import {
  ASSEMBLY_PROCESSES,
  DAY_SUMMARY_FIELD_LABELS,
  getDefectCategoryFieldLabel,
  getProcessFieldLabel,
} from "@/lib/constants/production-control-record-assembly";
import type { PcrLinePrefill } from "@/lib/services/pcr-assembly-prefill.service";
import { preparePcrValues } from "./pcr-quantities";
import { CATEGORY_DEFECTS, categoryShiftRows, ownedHourQuantity } from "./category-defect-report";
import {
  PCR_DEFECT_REFRESH_PRESERVATION,
  PCR_DEFECT_REFRESH_UNAVAILABLE,
  PCR_SHIFT_DEFECT_PATHS,
  PCR_SHIFT_GOOD_PATHS,
  applyAutomaticShiftDefects,
  applyAutomaticShiftGoods,
  applyPcrDefectRefresh,
  automaticShiftDefectAssignments,
  automaticShiftGoodAssignments,
  canReplaceShiftDefectQuantity,
  defectQuantityInput,
  defectQuantitiesMatch,
  defectRefreshSetValues,
  pcrCategoryReloadRequest,
  pcrDefectRefreshDialog,
  pcrDefectRefreshFromLine,
  pcrDefectTotalsFromBoardValues,
  type PcrShiftDefectTotals,
  type ShiftDefectFieldState,
} from "./pcr-defect-refresh";

const here = dirname(fileURLToPath(import.meta.url));

function cell(slot: string, field: "Defective Qty" | "Actual Sum", value: string) {
  return { value, field: { label: getSlotFieldLabel(slot, field) } };
}

function linePrefill(
  defects: { shift1Defect: number; shift2Defect: number } | null,
  boardUpdatedAt: string | null = "2026-10-13T02:15:00.000Z",
): PcrLinePrefill {
  return {
    prefill: defects
      ? {
          shift1Completed: 80,
          shift1Defect: defects.shift1Defect,
          shift2Completed: 40,
          shift2Defect: defects.shift2Defect,
        }
      : null,
    source: {
      lineKey: "2",
      productionDayKey: "2026-10-13",
      boardId: defects ? "board-1" : null,
      boardUpdatedAt: defects ? boardUpdatedAt : null,
    },
    metadata: {
      applied: { process: "", partName: "", partNo: "", lineNo: "2" },
      unresolved: [],
      boardFound: Boolean(defects),
      message: null,
    },
  };
}

describe("PMB defect sums for a PCR refresh", () => {
  it("sums Defective Qty separately for Shift 1 and Shift 2", () => {
    const totals = pcrDefectTotalsFromBoardValues([
      cell(SHIFT_1_SLOTS[0], "Defective Qty", "3"),
      cell(SHIFT_1_SLOTS[1], "Defective Qty", "4"),
      cell(SHIFT_2_SLOTS[0], "Defective Qty", "8"),
      cell(SHIFT_2_SLOTS[3], "Defective Qty", "1"),
    ]);
    assert.deepEqual(totals, { shift1Defect: 7, shift2Defect: 9 });
  });

  it("includes manually entered Defective Qty on a legacy board", () => {
    const totals = pcrDefectTotalsFromBoardValues([
      cell(SHIFT_1_SLOTS[5], "Defective Qty", "6"),
      cell(SHIFT_1_SLOTS[6], "Defective Qty", ""),
      cell(SHIFT_2_SLOTS[2], "Defective Qty", "0"),
      cell(SHIFT_2_SLOTS[4], "Defective Qty", "2"),
    ]);
    assert.deepEqual(totals, { shift1Defect: 6, shift2Defect: 2 });
  });

  it("uses finished-goods Defective Qty only and leaves completed quantities out", () => {
    const totals = pcrDefectTotalsFromBoardValues([
      cell(SHIFT_1_SLOTS[0], "Defective Qty", "3"),
      cell(SHIFT_1_SLOTS[0], "Actual Sum", "50"),
      cell(SHIFT_2_SLOTS[0], "Actual Sum", "100"),
      { value: "99", field: { label: "In-Process Defect Quantity" } },
      { value: "12", field: { label: "IP Overall Total" } },
    ]);
    assert.deepEqual(totals, { shift1Defect: 3, shift2Defect: 0 });
    assert.deepEqual(Object.keys(totals).sort(), ["shift1Defect", "shift2Defect"]);
  });

  it("does not read defect-report events", () => {
    const source = readFileSync(join(here, "pcr-defect-refresh.ts"), "utf8");
    assert.equal(source.includes("defectEvents"), false);
    assert.equal(source.includes("pmb-defect-projection"), false);
    assert.equal(source.includes("inProcess"), false);
    assert.equal(source.includes("listDefectEvents"), false);
  });
});

describe("when a refresh has nothing to apply", () => {
  it("reports no board without values to write", () => {
    const decision = pcrDefectRefreshFromLine("2", linePrefill(null));
    assert.deepEqual(decision, { available: false, message: PCR_DEFECT_REFRESH_UNAVAILABLE });
    const prompt = pcrDefectRefreshDialog({
      decision,
      sourceLineLabel: "Line 2",
      currentShift1: 4,
      currentShift2: 1,
    });
    assert.equal(prompt.canApply, false);
    assert.equal(prompt.message, PCR_DEFECT_REFRESH_UNAVAILABLE);
  });

  it("does not guess a line when the saved PCR never recorded a source", () => {
    const decision = pcrDefectRefreshFromLine(undefined, linePrefill({ shift1Defect: 5, shift2Defect: 2 }));
    assert.equal(decision.available, false);
    assert.equal(decision.available === false && decision.message, PCR_DEFECT_REFRESH_UNAVAILABLE);
  });

  it("reads a recorded default line when that line has a board", () => {
    const decision = pcrDefectRefreshFromLine(null, linePrefill({ shift1Defect: 1, shift2Defect: 0 }));
    assert.equal(decision.available, true);
    if (!decision.available) return;
    assert.deepEqual(decision.totals, { shift1Defect: 1, shift2Defect: 0 });
  });
});

describe("defect input values", () => {
  it("turns a zero total into a blank and keeps a positive total", () => {
    assert.equal(defectQuantityInput(0), "");
    assert.equal(defectQuantityInput(4), 4);
    assert.deepEqual(defectRefreshSetValues({ shift1Defect: 0, shift2Defect: 8 }), [
      { path: "productionShifts.0.defectQuantity", value: "" },
      { path: "productionShifts.1.defectQuantity", value: 8 },
    ]);
  });

  it("names only the two shift defect inputs", () => {
    const assignments = defectRefreshSetValues({ shift1Defect: 2, shift2Defect: 3 });
    assert.deepEqual(
      assignments.map((assignment) => assignment.path),
      [...PCR_SHIFT_DEFECT_PATHS],
    );
    assert.equal(JSON.stringify(assignments).includes("completedQuantity"), false);
  });

  it("describes the day, source line, current and proposed quantities, and the board time", () => {
    const prompt = pcrDefectRefreshDialog({
      decision: pcrDefectRefreshFromLine("2", linePrefill({ shift1Defect: 7, shift2Defect: 0 })),
      sourceLineLabel: "Line 2",
      currentShift1: 1,
      currentShift2: "",
    });
    assert.equal(prompt.canApply, true);
    if (!prompt.canApply) return;
    assert.match(prompt.message, /Production day: 2026-10-13/);
    assert.match(prompt.message, /Source line: Line 2/);
    assert.match(prompt.message, /Shift 1 defect quantity: 1 will become 7/);
    assert.match(prompt.message, /Shift 2 defect quantity: blank will become blank/);
    assert.match(prompt.message, /PMB updated: 2026-10-13T02:15:00.000Z/);
    assert.match(prompt.message, new RegExp(PCR_DEFECT_REFRESH_PRESERVATION.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.deepEqual(prompt.assignments, [
      { path: "productionShifts.0.defectQuantity", value: 7 },
      { path: "productionShifts.1.defectQuantity", value: "" },
    ]);
  });
});

describe("applying a refresh", () => {
  const snapshot = {
    productionDate: "2026-10-13",
    moNo: "MO-1",
    signOffRemarks: "manual note",
    productionShifts: [
      {
        completedQuantity: 10,
        defectQuantity: 1 as number | "",
        productionInspector: "Ana",
        lineNurse: "Nia",
        startTime: "06:15",
        breakTimeMinutes: "7.5",
      },
      {
        completedQuantity: 20,
        defectQuantity: 9 as number | "",
        productionInspector: "Bea",
        lineNurse: "",
        startTime: "18:00",
        breakTimeMinutes: "",
      },
      {
        completedQuantity: 3,
        defectQuantity: 5 as number | "",
        productionInspector: "Later process",
      },
    ],
    defectCategories: [{ shift1: 2, shift2: "" as number | "" }],
    fourM: { Man: { shift1: "Yes", shift2: "No" } },
  };

  it("changes only the two shift defect inputs", () => {
    const next = applyPcrDefectRefresh(snapshot, { shift1Defect: 4, shift2Defect: 0 });
    assert.equal(next.productionShifts[0].defectQuantity, 4);
    assert.equal(next.productionShifts[1].defectQuantity, "");
    assert.equal(next.productionShifts[2].defectQuantity, 5);
    assert.equal(next.productionShifts[2], snapshot.productionShifts[2]);
    assert.equal(snapshot.productionShifts[0].defectQuantity, 1);
    assert.equal(snapshot.productionShifts[1].defectQuantity, 9);
  });

  it("keeps dirty completed quantities, categories, 4M, inspectors, and other manual fields", () => {
    const next = applyPcrDefectRefresh(snapshot, { shift1Defect: 4, shift2Defect: 6 });
    assert.equal(next.productionShifts[0].completedQuantity, 10);
    assert.equal(next.productionShifts[1].completedQuantity, 20);
    assert.equal(next.productionShifts[0].productionInspector, "Ana");
    assert.equal(next.productionShifts[0].lineNurse, "Nia");
    assert.equal(next.productionShifts[0].startTime, "06:15");
    assert.equal(next.productionShifts[0].breakTimeMinutes, "7.5");
    assert.equal(next.productionShifts[1].productionInspector, "Bea");
    assert.equal(next.productionShifts[1].startTime, "18:00");
    assert.deepEqual(next.defectCategories, snapshot.defectCategories);
    assert.deepEqual(next.fourM, snapshot.fourM);
    assert.equal(next.signOffRemarks, "manual note");
    assert.equal(next.moNo, "MO-1");
    assert.equal(next.productionDate, "2026-10-13");
  });
});

describe("derived defect totals after save preparation", () => {
  it("recalculates process and day defect totals from the refreshed inputs", () => {
    const refreshed = applyPcrDefectRefresh(
      {
        productionShifts: [
          { completedQuantity: 10, defectQuantity: 1 as number | "" },
          { completedQuantity: 20, defectQuantity: 9 as number | "" },
        ],
      },
      { shift1Defect: 4, shift2Defect: 0 },
    );
    const [process1, process2] = ASSEMBLY_PROCESSES;
    const labels = {
      s1Completed: getProcessFieldLabel(process1!, "completedQuantity"),
      s1Defect: getProcessFieldLabel(process1!, "defectQuantity"),
      s1TotalCompleted: getProcessFieldLabel(process1!, "totalCompletedQuantity"),
      s1TotalDefect: getProcessFieldLabel(process1!, "totalDefectQuantity"),
      s2Completed: getProcessFieldLabel(process2!, "completedQuantity"),
      s2Defect: getProcessFieldLabel(process2!, "defectQuantity"),
      s2TotalCompleted: getProcessFieldLabel(process2!, "totalCompletedQuantity"),
      s2TotalDefect: getProcessFieldLabel(process2!, "totalDefectQuantity"),
      dayCompleted: DAY_SUMMARY_FIELD_LABELS.totalCompleted,
      dayDefect: DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity,
      category: getDefectCategoryFieldLabel("Mis-assembly", 1),
      remarks: "Sign-off Remarks",
    };
    const fields = Object.values(labels).map((label) => ({ id: label, label }));
    const rows = preparePcrValues({
      fields,
      submitted: [
        { fieldId: labels.s1Completed, value: String(refreshed.productionShifts[0]!.completedQuantity) },
        { fieldId: labels.s1Defect, value: String(refreshed.productionShifts[0]!.defectQuantity) },
        { fieldId: labels.s1TotalDefect, value: "999" },
        { fieldId: labels.s2Completed, value: String(refreshed.productionShifts[1]!.completedQuantity) },
        { fieldId: labels.s2Defect, value: String(refreshed.productionShifts[1]!.defectQuantity) },
        { fieldId: labels.s2TotalCompleted, value: "1" },
        { fieldId: labels.dayDefect, value: "50" },
        { fieldId: labels.category, value: "3" },
        { fieldId: labels.remarks, value: "manual note" },
      ],
    });
    const out = Object.fromEntries(rows.map((row) => [row.fieldId, row.value]));
    assert.equal(out[labels.s1TotalDefect], "4");
    assert.equal(out[labels.s2TotalDefect], "");
    assert.equal(out[labels.dayDefect], "4");
    assert.equal(out[labels.s1TotalCompleted], "10");
    assert.equal(out[labels.s2TotalCompleted], "20");
    assert.equal(out[labels.dayCompleted], "30");
    assert.equal(out[labels.category], "3");
    assert.equal(out[labels.remarks], "manual note");
  });
});

describe("saved PCR load path", () => {
  it("does not refresh while hydrating, and confirm writes only the two defect inputs", () => {
    const hook = readFileSync(
      join(here, "../../components/forms/production-control-record-assembly/usePCRAssembly.ts"),
      "utf8",
    );
    const form = readFileSync(
      join(here, "../../components/forms/production-control-record-assembly/PCRAssemblyForm.tsx"),
      "utf8",
    );
    const workflow = readFileSync(
      join(here, "../../components/forms/production-control-record-assembly/PcrAssemblyWorkflow.tsx"),
      "utf8",
    );
    const renderer = readFileSync(
      join(here, "../../components/forms/DedicatedFormRenderer.tsx"),
      "utf8",
    );

    assert.match(hook, /if \(isHydratedMode \|\| draftRestoredRef\.current\) return;/);
    assert.match(hook, /if \(isHydratedMode \|\| prefillSourceKey === undefined\) return;/);
    const requestAt = hook.indexOf("const requestDefectRefresh");
    const confirmAt = hook.indexOf("const confirmDefectRefresh");
    assert.ok(requestAt > hook.lastIndexOf("useEffect("));
    assert.ok(confirmAt > requestAt);
    const requestBody = hook.slice(requestAt, confirmAt);
    const confirmBody = hook.slice(confirmAt, hook.indexOf("return {", confirmAt));
    assert.equal(requestBody.includes("setValue"), false);
    assert.equal(requestBody.includes("form.reset"), false);
    assert.match(requestBody, /sourceLineKey === undefined/);
    assert.match(requestBody, /getPcrLinePrefillAction\(/);
    assert.match(confirmBody, /form\.setValue\(assignment\.path, assignment\.value/);
    assert.equal(confirmBody.includes("form.reset"), false);
    assert.equal(confirmBody.includes("completedQuantity"), false);
    assert.equal(confirmBody.includes("updateSubmissionAction"), false);
    assert.equal(confirmBody.includes("submitPcrAssemblyAction"), false);

    assert.match(
      form,
      /defectRefreshSource && !fieldsReadOnly[\s\S]{0,500}Refresh defect totals/,
    );
    assert.match(form, /confirmDefectRefresh/);

    assert.match(workflow, /productionDayKey: shared\.productionDayKey/);
    assert.match(workflow, /sourceLineKey: shared\.sourceLineKey/);
    assert.match(workflow, /productionDayKey: context\.productionDayKey/);
    assert.match(workflow, /sourceLineKey: sourceLine/);
    assert.match(renderer, /productionDayKey: pcrSource\.productionDayKey/);
    assert.match(renderer, /sourceLineKey: pcrSource\.sourceLineKey/);
  });
});

type PcrSnapshot = {
  productionShifts: {
    completedQuantity: number | "";
    defectQuantity: number | "";
    lineNurse: string;
  }[];
  signOffRemarks: string;
  concessionDetails: string;
};

type CategoryDisplay = { label: string; total: number }[];

function editingForm(defects: [number | "", number | ""]): PcrSnapshot {
  return {
    productionShifts: [
      { completedQuantity: 40, defectQuantity: defects[0], lineNurse: "Ana" },
      { completedQuantity: 22, defectQuantity: defects[1], lineNurse: "Ben" },
    ],
    signOffRemarks: "unsaved remark",
    concessionDetails: "unsaved concession",
  };
}

function unchangedFields(form: PcrSnapshot) {
  assert.equal(form.productionShifts[0]?.completedQuantity, 40);
  assert.equal(form.productionShifts[1]?.completedQuantity, 22);
  assert.equal(form.productionShifts[0]?.lineNurse, "Ana");
  assert.equal(form.productionShifts[1]?.lineNurse, "Ben");
  assert.equal(form.signOffRemarks, "unsaved remark");
  assert.equal(form.concessionDetails, "unsaved concession");
}

function cleanShift(current: unknown): ShiftDefectFieldState {
  return { dirty: false, current, lastApplied: undefined };
}

function afterTabSwitch(input: {
  form: PcrSnapshot;
  active: boolean;
  sourceLineKey: string | null | undefined;
  totals: PcrShiftDefectTotals | null;
  shifts: [ShiftDefectFieldState, ShiftDefectFieldState];
  preserveUnsavedDefects?: boolean;
  goods?: { shift1Good: number; shift2Good: number } | null;
  goodShifts?: [ShiftDefectFieldState, ShiftDefectFieldState];
  preserveUnsavedGoods?: boolean;
  previousRows: CategoryDisplay | null;
  loadedRows: CategoryDisplay | null;
}) {
  const request = pcrCategoryReloadRequest({
    active: input.active,
    productionDayKey: "2026-10-15",
    sourceLineKey: input.sourceLineKey,
  });
  const withDefects = applyAutomaticShiftDefects(
    input.form,
    automaticShiftDefectAssignments({
      active: input.active,
      sourceLineKey: input.sourceLineKey,
      totals: input.totals,
      preserveUnsavedDefects: input.preserveUnsavedDefects ?? false,
      shifts: input.shifts,
    }),
  );
  const form =
    input.goods === undefined
      ? withDefects
      : applyAutomaticShiftGoods(
          withDefects,
          automaticShiftGoodAssignments({
            active: input.active,
            sourceLineKey: input.sourceLineKey,
            goods: input.goods,
            preserveUnsavedGoods: input.preserveUnsavedGoods ?? false,
            shifts: input.goodShifts ?? [
              cleanShift(withDefects.productionShifts[0]?.completedQuantity),
              cleanShift(withDefects.productionShifts[1]?.completedQuantity),
            ],
          }),
        );
  return {
    categoryRows: !input.active ? input.previousRows : request ? input.loadedRows : null,
    form,
  };
}

describe("PCR tab shows the latest defect totals", () => {
  it("reloads category rows and shift defects after a report is created", () => {
    const shown = afterTabSwitch({
      form: editingForm(["", ""]),
      active: true,
      sourceLineKey: "1",
      totals: { shift1Defect: 3, shift2Defect: 1 },
      shifts: [cleanShift(""), cleanShift("")],
      previousRows: [{ label: "Mis-assembly", total: 0 }],
      loadedRows: [{ label: "Mis-assembly", total: 3 }],
    });
    assert.equal(shown.form.productionShifts[0]?.defectQuantity, 3);
    assert.equal(shown.form.productionShifts[1]?.defectQuantity, 1);
    assert.deepEqual(shown.categoryRows, [{ label: "Mis-assembly", total: 3 }]);
    unchangedFields(shown.form);
  });

  it("reloads edited totals without keeping the previous baseline", () => {
    const shown = afterTabSwitch({
      form: editingForm([3, 1]),
      active: true,
      sourceLineKey: null,
      totals: { shift1Defect: 5, shift2Defect: 1 },
      shifts: [
        { dirty: true, current: 3, lastApplied: 3 },
        { dirty: true, current: "1", lastApplied: 1 },
      ],
      previousRows: [{ label: "Mis-assembly", total: 3 }],
      loadedRows: [{ label: "Mis-assembly", total: 5 }],
    });
    assert.equal(shown.form.productionShifts[0]?.defectQuantity, 5);
    assert.equal(shown.form.productionShifts[1]?.defectQuantity, 1);
    assert.deepEqual(shown.categoryRows, [{ label: "Mis-assembly", total: 5 }]);
    unchangedFields(shown.form);
  });

  it("clears cancelled totals and keeps unsaved PCR fields", () => {
    const shown = afterTabSwitch({
      form: editingForm([5, 1]),
      active: true,
      sourceLineKey: "2",
      totals: { shift1Defect: 0, shift2Defect: 0 },
      shifts: [cleanShift(5), cleanShift(1)],
      previousRows: [{ label: "Mis-assembly", total: 5 }],
      loadedRows: [{ label: "Mis-assembly", total: 0 }],
    });
    assert.equal(shown.form.productionShifts[0]?.defectQuantity, "");
    assert.equal(shown.form.productionShifts[1]?.defectQuantity, "");
    assert.deepEqual(shown.categoryRows, [{ label: "Mis-assembly", total: 0 }]);
    unchangedFields(shown.form);
  });

  it("keeps a typed defect quantity and still refreshes the other shift and the category table", () => {
    const shown = afterTabSwitch({
      form: editingForm([7, 1]),
      active: true,
      sourceLineKey: "1",
      totals: { shift1Defect: 5, shift2Defect: 2 },
      shifts: [
        { dirty: true, current: 7, lastApplied: 3 },
        { dirty: false, current: 1, lastApplied: 1 },
      ],
      previousRows: [{ label: "Mis-assembly", total: 3 }],
      loadedRows: [{ label: "Mis-assembly", total: 4 }],
    });
    assert.equal(shown.form.productionShifts[0]?.defectQuantity, 7);
    assert.equal(shown.form.productionShifts[1]?.defectQuantity, 2);
    assert.deepEqual(shown.categoryRows, [{ label: "Mis-assembly", total: 4 }]);
    unchangedFields(shown.form);
  });

  it("refreshes eligible Good Quantity on activation and keeps a typed Good Quantity", () => {
    // editingForm starts with completedQuantity 40 / 22.
    const shown = afterTabSwitch({
      form: editingForm([3, 1]),
      active: true,
      sourceLineKey: "1",
      totals: { shift1Defect: 5, shift2Defect: 2 },
      shifts: [cleanShift(3), cleanShift(1)],
      goods: { shift1Good: 90, shift2Good: 70 },
      goodShifts: [
        // Still matches last auto-applied baseline → eligible to refresh.
        { dirty: true, current: 40, lastApplied: 40 },
        // Typed away from baseline → keep the form's 22.
        { dirty: true, current: 55, lastApplied: 22 },
      ],
      previousRows: [{ label: "Mis-assembly", total: 3 }],
      loadedRows: [{ label: "Mis-assembly", total: 5 }],
    });
    assert.equal(shown.form.productionShifts[0]?.completedQuantity, 90);
    assert.equal(shown.form.productionShifts[1]?.completedQuantity, 22);
    assert.equal(shown.form.productionShifts[0]?.defectQuantity, 5);
    assert.equal(shown.form.productionShifts[1]?.defectQuantity, 2);
    assert.equal(shown.form.productionShifts[0]?.lineNurse, "Ana");
    assert.equal(shown.form.productionShifts[1]?.lineNurse, "Ben");
    assert.deepEqual(
      automaticShiftGoodAssignments({
        active: true,
        sourceLineKey: "1",
        goods: { shift1Good: 90, shift2Good: 70 },
        preserveUnsavedGoods: false,
        shifts: [
          { dirty: true, current: 40, lastApplied: 40 },
          { dirty: true, current: 55, lastApplied: 22 },
        ],
      }).map((row) => row.path),
      [PCR_SHIFT_GOOD_PATHS[0]],
    );
  });

  it("does not change the open form while the PCR tab stays hidden", () => {
    const shown = afterTabSwitch({
      form: editingForm([3, 1]),
      active: false,
      sourceLineKey: "1",
      totals: { shift1Defect: 9, shift2Defect: 8 },
      shifts: [cleanShift(3), cleanShift(1)],
      previousRows: [{ label: "Mis-assembly", total: 3 }],
      loadedRows: [{ label: "Mis-assembly", total: 9 }],
    });
    assert.equal(shown.form.productionShifts[0]?.defectQuantity, 3);
    assert.equal(shown.form.productionShifts[1]?.defectQuantity, 1);
    assert.deepEqual(shown.categoryRows, [{ label: "Mis-assembly", total: 3 }]);
    unchangedFields(shown.form);
    assert.equal(
      pcrCategoryReloadRequest({
        active: false,
        productionDayKey: "2026-10-15",
        sourceLineKey: "1",
      }),
      null,
    );
  });

  it("keeps a restored draft's defect quantities", () => {
    const shown = afterTabSwitch({
      form: editingForm([6, ""]),
      active: true,
      sourceLineKey: "1",
      totals: { shift1Defect: 2, shift2Defect: 2 },
      shifts: [cleanShift(6), cleanShift("")],
      preserveUnsavedDefects: true,
      previousRows: null,
      loadedRows: [{ label: "Mis-assembly", total: 2 }],
    });
    assert.equal(shown.form.productionShifts[0]?.defectQuantity, 6);
    assert.equal(shown.form.productionShifts[1]?.defectQuantity, "");
    assert.deepEqual(shown.categoryRows, [{ label: "Mis-assembly", total: 2 }]);
    unchangedFields(shown.form);
  });

  it("does not guess a source line or add a DLR hour to its category total", () => {
    const slot = SHIFT_1_SLOTS[2]!;
    const category = CATEGORY_DEFECTS[0]!;
    const dlrTotal = 4;
    const categoryTotal = 9;
    assert.equal(ownedHourQuantity({ dlrOwned: true, dlrTotal, categoryTotal }), dlrTotal);
    assert.equal(ownedHourQuantity({ dlrOwned: false, dlrTotal, categoryTotal }), categoryTotal);

    const rows = categoryShiftRows(
      [
        {
          productionDayKey: "2026-10-15",
          productionLineKey: "1",
          slotLabel: slot,
          status: "PENDING",
          quantities: [{ categoryKey: category.key, quantity: categoryTotal }],
        },
      ],
      { dayKey: "2026-10-15", lineKey: "1", dlrOwnedSlots: new Set([slot]) },
    );
    const categoryRow = rows.find((row) => row.key === category.key);
    assert.equal(categoryRow?.shift1, 0);
    assert.equal(categoryRow?.total, 0);

    const shown = afterTabSwitch({
      form: editingForm(["", ""]),
      active: true,
      sourceLineKey: "1",
      totals: { shift1Defect: dlrTotal, shift2Defect: 0 },
      shifts: [cleanShift(""), cleanShift("")],
      previousRows: null,
      loadedRows: [{ label: category.label, total: categoryRow?.total ?? -1 }],
    });
    assert.equal(shown.form.productionShifts[0]?.defectQuantity, dlrTotal);
    assert.notEqual(shown.form.productionShifts[0]?.defectQuantity, dlrTotal + categoryTotal);
    assert.equal(shown.categoryRows?.[0]?.total, 0);

    const hiddenLine = afterTabSwitch({
      form: editingForm([2, 2]),
      active: true,
      sourceLineKey: undefined,
      totals: { shift1Defect: dlrTotal, shift2Defect: categoryTotal },
      shifts: [cleanShift(2), cleanShift(2)],
      previousRows: [{ label: category.label, total: 2 }],
      loadedRows: [{ label: category.label, total: 13 }],
    });
    assert.equal(hiddenLine.form.productionShifts[0]?.defectQuantity, 2);
    assert.equal(hiddenLine.categoryRows, null);
  });

  it("treats a matching baseline as replaceable and a typed value as kept", () => {
    assert.equal(defectQuantitiesMatch("3", 3), true);
    assert.equal(defectQuantitiesMatch("", ""), true);
    assert.equal(defectQuantitiesMatch(0, ""), true);
    assert.equal(
      canReplaceShiftDefectQuantity({ dirty: true, current: 3, lastApplied: 3 }),
      true,
    );
    assert.equal(
      canReplaceShiftDefectQuantity({ dirty: true, current: 7, lastApplied: 3 }),
      false,
    );
    assert.equal(
      canReplaceShiftDefectQuantity({ dirty: true, current: 7, lastApplied: undefined }),
      false,
    );
  });

  it("wires the hidden PCR tab to the existing loaders without resetting the form", () => {
    const hook = readFileSync(
      join(here, "../../components/forms/production-control-record-assembly/usePCRAssembly.ts"),
      "utf8",
    );
    const form = readFileSync(
      join(here, "../../components/forms/production-control-record-assembly/PCRAssemblyForm.tsx"),
      "utf8",
    );
    const workflow = readFileSync(
      join(here, "../../components/forms/production-control-record-assembly/PcrAssemblyWorkflow.tsx"),
      "utf8",
    );
    const renderer = readFileSync(
      join(here, "../../components/forms/DedicatedFormRenderer.tsx"),
      "utf8",
    );
    const panel = readFileSync(
      join(here, "../../components/forms/DepartmentGroupPanel.tsx"),
      "utf8",
    );

    const effectStart = hook.indexOf(
      "When this tab is shown, reload PMB totals for the Production Summary",
    );
    const effectEnd = hook.indexOf("const requestDefectRefresh", effectStart);
    const effectBody = hook.slice(effectStart, effectEnd);
    assert.match(effectBody, /wasActiveRef\.current/);
    assert.match(effectBody, /syncShiftDefectsOnActivate/);
    assert.match(panel, /syncShiftDefectsOnActivate/);
    assert.match(effectBody, /getPcrLinePrefillAction\(refreshLineKey, refreshDayKey\)/);
    assert.match(effectBody, /setPmbShiftPrefill\(result\.data\.prefill\)/);
    assert.match(effectBody, /pcrDefectRefreshFromLine\(refreshLineKey, result\.data\)/);
    assert.match(effectBody, /automaticShiftDefectAssignments/);
    assert.match(effectBody, /automaticShiftGoodAssignments/);
    assert.match(effectBody, /pcrShiftGoodQuantities\(result\.data\.prefill\)/);
    assert.match(effectBody, /draftRestoredRef\.current \|\| draftKeepsShiftTotalsRef\.current/);
    assert.match(
      effectBody,
      /form\.setValue\(assignment\.path, assignment\.value, \{ shouldDirty: false \}\)/,
    );
    assert.equal(effectBody.includes("form.reset"), false);
    assert.match(effectBody, /PCR_SHIFT_GOOD_PATHS/);
    assert.equal(effectBody.includes("updateSubmissionAction"), false);
    assert.equal(effectBody.includes("submitPcrAssemblyAction"), false);

    assert.match(form, /pcrCategoryReloadRequest/);
    assert.match(form, /getCategoryDefectTableAction/);
    assert.match(form, /if \(active\) setCategoryRows\(null\)/);
    assert.match(form, /pcrProductionSummaryFromPrefill/);
    assert.match(form, /productionDayBoundaryLabels/);
    assert.match(form, /PRODUCTION SUMMARY/);
    assert.match(form, /Total Good Quantity/);
    assert.match(form, /table-fixed/);
    assert.equal(form.includes("overflow-x-auto"), false);
    assert.equal(form.includes("PcrTableScroll"), false);
    assert.match(form, /pmbShiftPrefill/);
    assert.match(hook, /setPmbShiftPrefill\(result\.data\.prefill\)/);
    assert.match(workflow, /active=\{active\}/);
    assert.match(renderer, /active=\{panelActive\}/);
    assert.match(panel, /panelActive=\{activeFormId === form\.id\}/);
    assert.match(panel, /activeFormId === form\.id \? "block" : "hidden"/);
  });
});
