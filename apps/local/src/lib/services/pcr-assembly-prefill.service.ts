import { getProductionDayKey } from "@mes/shared";
import { formatLineLabel, normalizeLineKey } from "@/lib/assembly/shared-records";
import {
  metadataFromBoardValues,
  resolveAssemblyMetadata,
  type MetadataResolution,
} from "@/lib/assembly/pmb-metadata";
import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import { findCanonicalManagementBoard } from "@/lib/services/active-management-board.service";

function parseNumber(value: string | null | undefined): number {
  if (!value?.trim()) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function sumShiftSlotValues(
  values: { value: string | null; field: { label: string } }[],
  slots: readonly string[],
  fieldSuffix: "Actual Sum" | "Defective Qty",
): number {
  if (fieldSuffix === "Actual Sum") {
    let lastSum = 0;
    for (const slot of slots) {
      const label = getSlotFieldLabel(slot, fieldSuffix);
      const match = values.find((v) => v.field.label === label);
      if (match?.value?.trim()) {
        lastSum = parseNumber(match.value);
      }
    }
    return lastSum;
  }

  let total = 0;
  for (const slot of slots) {
    const label = getSlotFieldLabel(slot, fieldSuffix);
    const match = values.find((v) => v.field.label === label);
    total += parseNumber(match?.value);
  }
  return total;
}

export type PCRAssemblyShiftPrefill = {
  shift1Completed: number;
  shift1Defect: number;
  shift2Completed: number;
  shift2Defect: number;
};

export type PcrPrefillSource = {
  lineKey: string | null;
  productionDayKey: string;
  boardId: string | null;
  boardUpdatedAt: string | null;
};

export type PcrLinePrefill = {
  prefill: PCRAssemblyShiftPrefill | null;
  source: PcrPrefillSource;
  metadata: MetadataResolution;
};

export function shiftPrefillFromBoardValues(
  values: { value: string | null; field: { label: string } }[],
): PCRAssemblyShiftPrefill {
  return {
    shift1Completed: sumShiftSlotValues(values, SHIFT_1_SLOTS, "Actual Sum"),
    shift1Defect: sumShiftSlotValues(values, SHIFT_1_SLOTS, "Defective Qty"),
    shift2Completed: sumShiftSlotValues(values, SHIFT_2_SLOTS, "Actual Sum"),
    shift2Defect: sumShiftSlotValues(values, SHIFT_2_SLOTS, "Defective Qty"),
  };
}

/**
 * Shift totals from the shared canonical PMB for one line and production day.
 * Read-only: never creates a board. A line without a board returns `prefill: null`.
 */
export async function getPcrLinePrefill(
  lineKey: string | null | undefined,
  productionDayKey: string = getProductionDayKey(),
): Promise<PcrLinePrefill> {
  const normalized = normalizeLineKey(lineKey);
  const board = await findCanonicalManagementBoard(productionDayKey, normalized);
  return {
    prefill: board ? shiftPrefillFromBoardValues(board.values) : null,
    source: {
      lineKey: normalized,
      productionDayKey,
      boardId: board?.id ?? null,
      boardUpdatedAt: board?.updatedAt.toISOString() ?? null,
    },
    metadata: resolveAssemblyMetadata({
      board: board
        ? metadataFromBoardValues(board.values.map((row) => ({ label: row.field.label, value: row.value })))
        : null,
      lineFallback: formatLineLabel(normalized),
    }),
  };
}

/** Pull shift totals from today's shared Management Board for a line (6 AM production day). */
export async function getPCRAssemblyPrefillFromManagementBoard(
  _userId: string,
  lineKey?: string | null,
): Promise<PCRAssemblyShiftPrefill | null> {
  return (await getPcrLinePrefill(lineKey)).prefill;
}
