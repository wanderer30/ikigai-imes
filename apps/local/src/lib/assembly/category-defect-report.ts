import { SHIFT_1_SLOTS, SHIFT_2_SLOTS } from "@/lib/constants/management-board";
import { formatLineLabel, lineKeysMatch } from "@/lib/assembly/shared-records";
import {
  resolveAssemblyMetadata,
  type AssemblyMetadata,
  type MetadataResolution,
} from "@/lib/assembly/pmb-metadata";

export const CATEGORY_DEFECT_REPORT_NAME = "Category defect report";

export const CATEGORY_DEFECT_IDEMPOTENCY_PREFIX = "cdr:";

export function categoryDefectIdempotencyKey(reportId: string): string {
  return `${CATEGORY_DEFECT_IDEMPOTENCY_PREFIX}${reportId}`;
}

/**
 * Grouped defect catalog for the Assembly PMB category report.
 * Keys are stable for CategoryDefectQuantity.categoryKey; labels match the operator table.
 */
export const CATEGORY_DEFECT_GROUPS = [
  {
    category: "Assembly FG",
    subCategories: [
      { key: "assembly-fg:foreign-material", label: "FOREIGN MATERIAL" },
      { key: "assembly-fg:discoloration", label: "DISCOLORATION" },
      { key: "assembly-fg:ligh-test-ng", label: "LIGH TEST N.G" },
      { key: "assembly-fg:leak-ng", label: "LEAK N.G." },
      { key: "assembly-fg:crack-dents", label: "CRACK/DENTS" },
      { key: "assembly-fg:damage-broken", label: "DAMAGE/BROKEN" },
      { key: "assembly-fg:short-shot", label: "SHORT SHOT" },
      { key: "assembly-fg:flow-mark", label: "FLOW MARK" },
      { key: "assembly-fg:bubbles", label: "BUBBLES" },
      { key: "assembly-fg:insufficient-glue", label: "INSUFFICIENT GLUE" },
      { key: "assembly-fg:scratch", label: "SCRATCH" },
      { key: "assembly-fg:mis-assembly", label: "MIS-ASSEMBLY" },
      { key: "assembly-fg:silver-streak", label: "SILVER STREAK" },
      { key: "assembly-fg:hairline", label: "HAIRLINE" },
      { key: "assembly-fg:incomplete-parts", label: "INCOMPLETE PARTS" },
      { key: "assembly-fg:black-dot", label: "BLACK DOT" },
      { key: "assembly-fg:overflowing-glue", label: "OVERFLOWING GLUE" },
      { key: "assembly-fg:white-mark", label: "WHITE MARK" },
    ],
  },
  {
    category: "Parts Manufacturing",
    subCategories: [
      { key: "parts-manufacturing:scratch", label: "SCRATCH" },
      { key: "parts-manufacturing:discoloration", label: "DISCOLORATION" },
      { key: "parts-manufacturing:crack-dents", label: "CRACK/DENTS" },
      { key: "parts-manufacturing:damage-broken", label: "DAMAGE/BROKEN" },
      { key: "parts-manufacturing:short-shot", label: "SHORT SHOT" },
      { key: "parts-manufacturing:flow-mark", label: "FLOW MARK" },
      { key: "parts-manufacturing:bubbles", label: "BUBBLES" },
      { key: "parts-manufacturing:silver-streak", label: "SILVER STREAK" },
      { key: "parts-manufacturing:white-mark", label: "WHITE MARK" },
      { key: "parts-manufacturing:black-dot", label: "BLACK DOT" },
    ],
  },
  {
    category: "Purchase Parts",
    subCategories: [
      { key: "purchase-parts:scratch", label: "SCRATCH" },
      { key: "purchase-parts:discoloration", label: "DISCOLORATION" },
      { key: "purchase-parts:crack-dents", label: "CRACK/DENTS" },
      { key: "purchase-parts:damage-broken", label: "DAMAGE/BROKEN" },
      { key: "purchase-parts:white-mark", label: "WHITE MARK" },
      { key: "purchase-parts:black-dot", label: "BLACK DOT" },
      { key: "purchase-parts:incomplete-parts", label: "INCOMPLETE PARTS" },
    ],
  },
] as const;

export type CategoryDefectKey =
  (typeof CATEGORY_DEFECT_GROUPS)[number]["subCategories"][number]["key"];

export type CategoryDefect = {
  key: CategoryDefectKey;
  /** Sub-category display label (operator-facing defect name). */
  label: string;
  category: (typeof CATEGORY_DEFECT_GROUPS)[number]["category"];
};

export const CATEGORY_DEFECTS: readonly CategoryDefect[] = CATEGORY_DEFECT_GROUPS.flatMap((group) =>
  group.subCategories.map((item) => ({
    key: item.key,
    label: item.label,
    category: group.category,
  })),
);

/** Stable sample keys for tests (Parts Manufacturing SCRATCH, Purchase Parts SCRATCH). */
export const CATEGORY_DEFECT_TEST_KEYS = {
  partsScratch: "parts-manufacturing:scratch",
  purchaseScratch: "purchase-parts:scratch",
  assemblyScratch: "assembly-fg:scratch",
} as const satisfies Record<string, CategoryDefectKey>;

const CATEGORY_KEYS = new Set<string>(CATEGORY_DEFECTS.map((defect) => defect.key));

export function dlrOwnedHourMessage(slotLabel: string): string {
  return `${slotLabel} already has a Defect Loss Report. Edit or cancel that Defect Loss Report before filing a category defect report.`;
}

export type ParsedCategoryQuantities =
  | { ok: true; quantities: Record<CategoryDefectKey, number> }
  | { ok: false; message: string };

/**
 * Omitted categories are zero. A present blank, a negative, or a non-integer is rejected.
 * All zeros are allowed (including an empty form save).
 */
export function parseCategoryQuantities(input: Record<string, unknown>): ParsedCategoryQuantities {
  const quantities = {} as Record<CategoryDefectKey, number>;
  for (const key of Object.keys(input)) {
    if (!CATEGORY_KEYS.has(key)) {
      return { ok: false, message: `Unknown category "${key}".` };
    }
  }
  for (const defect of CATEGORY_DEFECTS) {
    if (!Object.prototype.hasOwnProperty.call(input, defect.key)) {
      quantities[defect.key] = 0;
      continue;
    }
    const raw = input[defect.key];
    if (raw === null || raw === undefined) {
      return { ok: false, message: `${defect.label} quantity must be a whole number.` };
    }
    const text = typeof raw === "number" ? String(raw) : String(raw).trim();
    if (text === "") {
      return { ok: false, message: `${defect.label} quantity must be a whole number.` };
    }
    if (!/^\d+$/.test(text)) {
      return { ok: false, message: `${defect.label} quantity must be a whole number.` };
    }
    const quantity = Number(text);
    if (!Number.isSafeInteger(quantity)) {
      return { ok: false, message: `${defect.label} quantity must be a whole number.` };
    }
    quantities[defect.key] = quantity;
  }
  return { ok: true, quantities };
}

/** Client/input gate: empty or non-negative whole digits only. */
export function isValidCategoryQuantityInput(value: string): boolean {
  const text = value.trim();
  return text === "" || /^\d+$/.test(text);
}

export function sumCategoryQuantities(
  quantities: ReadonlyArray<{ quantity: number }>,
): number {
  return quantities.reduce((sum, row) => sum + row.quantity, 0);
}

export type CategoryReportTotalSource = {
  productionDayKey: string;
  productionLineKey: string | null;
  slotLabel: string;
  status: string;
  quantities: ReadonlyArray<{ categoryKey?: string; quantity: number }>;
};

/** Non-cancelled category reports for one day, line, and slot. Each report is counted once. */
export function categorySlotTotal(
  reports: readonly CategoryReportTotalSource[],
  target: { dayKey: string; lineKey: string | null; slotLabel: string },
): number {
  let total = 0;
  for (const report of reports) {
    if (report.status === "CANCELLED") continue;
    if (report.productionDayKey !== target.dayKey) continue;
    if (!lineKeysMatch(report.productionLineKey, target.lineKey)) continue;
    if (report.slotLabel !== target.slotLabel) continue;
    total += sumCategoryQuantities(report.quantities);
  }
  return total;
}

/**
 * The hourly cell uses one owner. Category quantities are not added to a Defect Loss Report total.
 */
export function ownedHourQuantity(input: {
  dlrOwned: boolean;
  dlrTotal: number;
  categoryTotal: number;
}): number {
  return input.dlrOwned ? input.dlrTotal : input.categoryTotal;
}

/**
 * Eligible Defect Loss Report ownership for events already limited to this day, line,
 * and keyed v2 reports. A cancelled report does not own the hour.
 */
export function hourIsDlrOwned(
  events: ReadonlyArray<{ slotLabel: string; status: string }>,
  slotLabel: string,
): boolean {
  return events.some((event) => event.slotLabel === slotLabel && event.status !== "CANCELLED");
}

export type CategoryShiftRow = {
  key: CategoryDefectKey;
  label: string;
  category: CategoryDefect["category"];
  shift1: number;
  shift2: number;
  total: number;
};

const SHIFT_1 = new Set<string>(SHIFT_1_SLOTS);
const SHIFT_2 = new Set<string>(SHIFT_2_SLOTS);

/**
 * PCR display rows. DLR-owned hours do not contribute. Totals are not stored on the PCR.
 */
export function categoryShiftRows(
  reports: readonly CategoryReportTotalSource[],
  target: { dayKey: string; lineKey: string | null; dlrOwnedSlots: ReadonlySet<string> },
): CategoryShiftRow[] {
  const sums = new Map<CategoryDefectKey, { shift1: number; shift2: number }>(
    CATEGORY_DEFECTS.map((defect) => [defect.key, { shift1: 0, shift2: 0 }]),
  );
  for (const report of reports) {
    if (report.status === "CANCELLED") continue;
    if (report.productionDayKey !== target.dayKey) continue;
    if (!lineKeysMatch(report.productionLineKey, target.lineKey)) continue;
    if (target.dlrOwnedSlots.has(report.slotLabel)) continue;
    const shift = SHIFT_1.has(report.slotLabel) ? "shift1" : SHIFT_2.has(report.slotLabel) ? "shift2" : null;
    if (!shift) continue;
    for (const row of report.quantities) {
      if (!row.categoryKey || !CATEGORY_KEYS.has(row.categoryKey)) continue;
      const bucket = sums.get(row.categoryKey as CategoryDefectKey);
      if (!bucket) continue;
      bucket[shift] += row.quantity;
    }
  }
  return CATEGORY_DEFECTS.map((defect) => {
    const bucket = sums.get(defect.key)!;
    return {
      key: defect.key,
      label: defect.label,
      category: defect.category,
      shift1: bucket.shift1,
      shift2: bucket.shift2,
      total: bucket.shift1 + bucket.shift2,
    };
  });
}

export type EarlierCategoryEntry = {
  category: string;
  shift1: number | "";
  shift2: number | "";
  total: number;
};

function isBlankQuantity(value: number | "" | null | undefined): value is "" | null | undefined {
  return value === "" || value == null;
}

/** Stored 22-row PCR category fields that are non-blank. Not mixed into the live category table. */
export function earlierCategoryEntries(
  rows: ReadonlyArray<{
    category: string;
    customLabel?: string | null;
    shift1: number | "" | null | undefined;
    shift2: number | "" | null | undefined;
  }>,
): EarlierCategoryEntry[] {
  const entries: EarlierCategoryEntry[] = [];
  for (const row of rows) {
    const shift1Blank = isBlankQuantity(row.shift1);
    const shift2Blank = isBlankQuantity(row.shift2);
    if (shift1Blank && shift2Blank) continue;
    const shift1: number | "" = shift1Blank ? "" : row.shift1!;
    const shift2: number | "" = shift2Blank ? "" : row.shift2!;
    const custom = row.customLabel?.trim();
    entries.push({
      category: custom ? `${row.category}: ${custom}` : row.category,
      shift1,
      shift2,
      total: (typeof shift1 === "number" ? shift1 : 0) + (typeof shift2 === "number" ? shift2 : 0),
    });
  }
  return entries;
}

/**
 * Which category report the hour form should open.
 * An explicit id wins. Otherwise the latest non-cancelled report for the hour is
 * reused so + Report edits in place instead of creating a blank duplicate.
 */
export function resolveHourCategoryReportId(
  reports: ReadonlyArray<{ id: string; status: string; createdAt: string | Date }>,
  requestedId?: string | null,
): string | null {
  const requested = requestedId?.trim() || null;
  if (requested) return requested;
  let latest: { id: string; at: number } | null = null;
  for (const report of reports) {
    if (report.status === "CANCELLED") continue;
    const at =
      report.createdAt instanceof Date
        ? report.createdAt.getTime()
        : Date.parse(String(report.createdAt));
    if (!Number.isFinite(at)) continue;
    if (!latest || at >= latest.at) latest = { id: report.id, at };
  }
  return latest?.id ?? null;
}

export function canEditCategoryReport(status: string, isAdmin: boolean): boolean {
  if (isAdmin) return true;
  return status === "PENDING" || status === "NEEDS_REVISION";
}

export function canCancelCategoryReport(
  report: { status: string; createdBy: string },
  userId: string,
  isAdmin: boolean,
): boolean {
  if (report.status === "CANCELLED") return false;
  if (isAdmin) return true;
  return (
    report.createdBy === userId &&
    (report.status === "PENDING" || report.status === "NEEDS_REVISION")
  );
}

export type CategoryReportSnapshot = {
  partName: string;
  partNo: string;
  lineNo: string;
};

/** Board values win. A blank or missing board keeps the snapshot. Process stays off the record. */
export function categoryReportMetadata(input: {
  board: AssemblyMetadata | null;
  snapshot?: Partial<CategoryReportSnapshot> | null;
  lineKey: string | null;
}): MetadataResolution {
  return resolveAssemblyMetadata({
    board: input.board,
    existing: {
      partName: input.snapshot?.partName,
      partNo: input.snapshot?.partNo,
      lineNo: input.snapshot?.lineNo,
    },
    lineFallback: formatLineLabel(input.lineKey),
  });
}
