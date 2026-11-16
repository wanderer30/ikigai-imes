import {
  shiftPrefillFromBoardValues,
  type PcrLinePrefill,
} from "@/lib/services/pcr-assembly-prefill.service";

/** Finished-goods defect totals copied onto the two PCR shift rows. */
export type PcrShiftDefectTotals = {
  shift1Defect: number;
  shift2Defect: number;
};

export type PcrDefectRefreshSource = {
  productionDayKey: string;
  /**
   * `undefined` means the PCR never recorded a source line.
   * `null` is the recorded default line and is a real source.
   */
  sourceLineKey: string | null | undefined;
};

export const PCR_DEFECT_REFRESH_UNAVAILABLE =
  "No defect totals are available for this production day and source line.";

export const PCR_DEFECT_REFRESH_PRESERVATION =
  "Only the two shift defect inputs will be refreshed. Good quantities and every other field will remain unchanged.";

export const PCR_SHIFT_DEFECT_PATHS = [
  "productionShifts.0.defectQuantity",
  "productionShifts.1.defectQuantity",
] as const;

export const PCR_SHIFT_GOOD_PATHS = [
  "productionShifts.0.completedQuantity",
  "productionShifts.1.completedQuantity",
] as const;

export type PcrShiftDefectAssignment = {
  path: (typeof PCR_SHIFT_DEFECT_PATHS)[number];
  value: number | "";
};

export type PcrShiftGoodAssignment = {
  path: (typeof PCR_SHIFT_GOOD_PATHS)[number];
  value: number | "";
};

/** Per-shift good (accepted) totals: Actual Sum − Defective Qty for one line. */
export type PcrShiftGoodTotals = {
  shift1Good: number;
  shift2Good: number;
};

/**
 * Shift defect sums from PMB hourly Defective Qty cells.
 * Good / completed quantities, Actual Sum, and any other labels are ignored.
 */
export function pcrDefectTotalsFromBoardValues(
  values: { value: string | null; field: { label: string } }[],
): PcrShiftDefectTotals {
  const prefill = shiftPrefillFromBoardValues(values);
  return {
    shift1Defect: prefill.shift1Defect,
    shift2Defect: prefill.shift2Defect,
  };
}

/** Matches PCR prefill: a zero or missing total is a blank input. */
export function defectQuantityInput(total: number): number | "" {
  return total > 0 ? total : "";
}

export function defectRefreshSetValues(
  totals: PcrShiftDefectTotals,
): [PcrShiftDefectAssignment, PcrShiftDefectAssignment] {
  return [
    { path: PCR_SHIFT_DEFECT_PATHS[0], value: defectQuantityInput(totals.shift1Defect) },
    { path: PCR_SHIFT_DEFECT_PATHS[1], value: defectQuantityInput(totals.shift2Defect) },
  ];
}

export type PcrDefectRefreshDecision =
  | { available: false; message: string }
  | {
      available: true;
      totals: PcrShiftDefectTotals;
      productionDayKey: string;
      boardUpdatedAt: string | null;
    };

/**
 * A missing source line or a day/line with no board yields no values to apply.
 * A recorded default line (`null`) is usable when that line has a board.
 */
export function pcrDefectRefreshFromLine(
  sourceLineKey: string | null | undefined,
  line: PcrLinePrefill | null,
): PcrDefectRefreshDecision {
  if (sourceLineKey === undefined || !line?.prefill) {
    return { available: false, message: PCR_DEFECT_REFRESH_UNAVAILABLE };
  }
  return {
    available: true,
    totals: {
      shift1Defect: line.prefill.shift1Defect,
      shift2Defect: line.prefill.shift2Defect,
    },
    productionDayKey: line.source.productionDayKey,
    boardUpdatedAt: line.source.boardUpdatedAt,
  };
}

export function formatDefectQuantity(value: unknown): string {
  if (value === "" || value === null || value === undefined) return "blank";
  return String(value);
}

export function pcrDefectRefreshConfirmation(input: {
  productionDayKey: string;
  sourceLineLabel: string;
  currentShift1: unknown;
  currentShift2: unknown;
  proposedShift1: number | "";
  proposedShift2: number | "";
  boardUpdatedAt: string | null;
}): string {
  const lines = [
    `Production day: ${input.productionDayKey}`,
    `Source line: ${input.sourceLineLabel}`,
    `Shift 1 defect quantity: ${formatDefectQuantity(input.currentShift1)} will become ${formatDefectQuantity(input.proposedShift1)}.`,
    `Shift 2 defect quantity: ${formatDefectQuantity(input.currentShift2)} will become ${formatDefectQuantity(input.proposedShift2)}.`,
  ];
  if (input.boardUpdatedAt) {
    lines.push(`PMB updated: ${input.boardUpdatedAt}`);
  }
  lines.push(PCR_DEFECT_REFRESH_PRESERVATION);
  return lines.join("\n");
}

export type PcrDefectRefreshPrompt =
  | { canApply: false; message: string }
  | {
      canApply: true;
      message: string;
      assignments: [PcrShiftDefectAssignment, PcrShiftDefectAssignment];
    };

export function pcrDefectRefreshDialog(input: {
  decision: PcrDefectRefreshDecision;
  sourceLineLabel: string;
  currentShift1: unknown;
  currentShift2: unknown;
}): PcrDefectRefreshPrompt {
  if (!input.decision.available) {
    return { canApply: false, message: input.decision.message };
  }
  const assignments = defectRefreshSetValues(input.decision.totals);
  return {
    canApply: true,
    assignments,
    message: pcrDefectRefreshConfirmation({
      productionDayKey: input.decision.productionDayKey,
      sourceLineLabel: input.sourceLineLabel,
      currentShift1: input.currentShift1,
      currentShift2: input.currentShift2,
      proposedShift1: assignments[0].value,
      proposedShift2: assignments[1].value,
      boardUpdatedAt: input.decision.boardUpdatedAt,
    }),
  };
}

/**
 * Applies the two defect assignments onto a form snapshot.
 * Every other property, including completed quantities, stays as it was.
 */
export function applyPcrDefectRefresh<T extends { productionShifts: { defectQuantity: number | "" }[] }>(
  values: T,
  totals: PcrShiftDefectTotals,
): T {
  return applyAutomaticShiftDefects(values, defectRefreshSetValues(totals));
}

const PRODUCTION_DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Same day and source line the category table already loads.
 * A hidden tab does not reload. An unknown source line never guesses one.
 */
export function pcrCategoryReloadRequest(input: {
  active: boolean;
  productionDayKey: string;
  sourceLineKey: string | null | undefined;
}): { productionDayKey: string; lineKey: string | null } | null {
  if (!input.active) return null;
  const productionDayKey = input.productionDayKey.trim().slice(0, 10);
  if (!PRODUCTION_DAY_KEY.test(productionDayKey) || input.sourceLineKey === undefined) return null;
  return { productionDayKey, lineKey: input.sourceLineKey };
}

/** Blank, zero, and the numeric text of the same total are the same defect quantity. */
export function defectQuantitiesMatch(current: unknown, applied: number | ""): boolean {
  const blank =
    current === "" ||
    current === null ||
    current === undefined ||
    current === 0 ||
    current === "0";
  if (applied === "") return blank;
  if (typeof current === "number") return current === applied;
  if (typeof current === "string" && /^\d+$/.test(current.trim())) {
    return Number(current) === applied;
  }
  return false;
}

export type ShiftDefectFieldState = {
  dirty: boolean;
  current: unknown;
  /** Last quantity written by prefill or a refresh. Omitted when the field has no baseline. */
  lastApplied: number | "" | undefined;
};

/**
 * Replace a shift defect input only when the user has not typed a different quantity.
 * Prefill marks the field dirty, so a dirty value that still matches the baseline can update.
 */
export function canReplaceShiftDefectQuantity(field: ShiftDefectFieldState): boolean {
  if (!field.dirty) return true;
  if (field.lastApplied === undefined) return false;
  return defectQuantitiesMatch(field.current, field.lastApplied);
}

/**
 * Shift defect inputs to write when the PCR tab is showing the latest PMB totals.
 * `totals` is the already aggregated pair from that line's board. This does not add a
 * second defect source. A restored draft keeps its quantities. No board leaves them alone.
 */
export function automaticShiftDefectAssignments(input: {
  active: boolean;
  sourceLineKey: string | null | undefined;
  totals: PcrShiftDefectTotals | null;
  preserveUnsavedDefects: boolean;
  shifts: [ShiftDefectFieldState, ShiftDefectFieldState];
}): PcrShiftDefectAssignment[] {
  if (
    !input.active ||
    input.preserveUnsavedDefects ||
    input.sourceLineKey === undefined ||
    !input.totals
  ) {
    return [];
  }
  return defectRefreshSetValues(input.totals).filter((_, index) =>
    canReplaceShiftDefectQuantity(input.shifts[index]),
  );
}

/** Writes only the listed defect inputs. Every other property stays as it was. */
export function applyAutomaticShiftDefects<
  T extends { productionShifts: { defectQuantity: number | "" }[] },
>(values: T, assignments: readonly PcrShiftDefectAssignment[]): T {
  if (assignments.length === 0) return values;
  const byPath = new Map(assignments.map((assignment) => [assignment.path, assignment.value]));
  return {
    ...values,
    productionShifts: values.productionShifts.map((row, index) => {
      const path = PCR_SHIFT_DEFECT_PATHS[index];
      if (!path || !byPath.has(path)) return row;
      return { ...row, defectQuantity: byPath.get(path)! };
    }),
  };
}

export function goodRefreshSetValues(
  goods: PcrShiftGoodTotals,
): [PcrShiftGoodAssignment, PcrShiftGoodAssignment] {
  return [
    { path: PCR_SHIFT_GOOD_PATHS[0], value: defectQuantityInput(goods.shift1Good) },
    { path: PCR_SHIFT_GOOD_PATHS[1], value: defectQuantityInput(goods.shift2Good) },
  ];
}

/**
 * Good Quantity inputs to write when the PCR tab reloads PMB totals for the line.
 * Same replace rules as defect quantities: dirty user edits that diverge from the
 * last auto-applied baseline are kept.
 */
export function automaticShiftGoodAssignments(input: {
  active: boolean;
  sourceLineKey: string | null | undefined;
  goods: PcrShiftGoodTotals | null;
  preserveUnsavedGoods: boolean;
  shifts: [ShiftDefectFieldState, ShiftDefectFieldState];
}): PcrShiftGoodAssignment[] {
  if (
    !input.active ||
    input.preserveUnsavedGoods ||
    input.sourceLineKey === undefined ||
    !input.goods
  ) {
    return [];
  }
  return goodRefreshSetValues(input.goods).filter((_, index) =>
    canReplaceShiftDefectQuantity(input.shifts[index]!),
  );
}

/** Writes only the listed Good Quantity inputs. Every other property stays as it was. */
export function applyAutomaticShiftGoods<
  T extends { productionShifts: { completedQuantity: number | "" }[] },
>(values: T, assignments: readonly PcrShiftGoodAssignment[]): T {
  if (assignments.length === 0) return values;
  const byPath = new Map(assignments.map((assignment) => [assignment.path, assignment.value]));
  return {
    ...values,
    productionShifts: values.productionShifts.map((row, index) => {
      const path = PCR_SHIFT_GOOD_PATHS[index];
      if (!path || !byPath.has(path)) return row;
      return { ...row, completedQuantity: byPath.get(path)! };
    }),
  };
}
