import { getProductionDayKey } from "@mes/shared";
import { formatLineLabel } from "@/lib/assembly/shared-records";
import {
  HEADER_FIELD_LABELS as DLR,
  MANAGEMENT_BOARD_PREFILL_MAP,
} from "@/lib/constants/defect-loss-report";
import { HEADER_FIELD_LABELS as PMB } from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FIELD_LABELS as PCR } from "@/lib/constants/production-control-record-assembly";
import {
  DLR_STORED_METADATA,
  PCR_STORED_METADATA,
  PMB_METADATA_NOTICE_KEY,
  metadataFromBoardValues,
  resolveAssemblyMetadata,
  type AssemblyMetadata,
  type MetadataResolution,
} from "@/lib/assembly/pmb-metadata";
import { findCanonicalManagementBoard } from "@/lib/services/active-management-board.service";

/** Board header for one production day and line. A missing board keeps `existing`. */
export async function loadSharedAssemblyMetadata(input: {
  productionDayKey: string | null | undefined;
  lineKey: string | null | undefined;
  existing?: Partial<AssemblyMetadata>;
  lineFallback?: string | null;
}): Promise<MetadataResolution> {
  if (!input.productionDayKey) {
    return resolveAssemblyMetadata({
      board: null,
      existing: input.existing,
      lineFallback: input.lineFallback,
    });
  }
  const board = await findCanonicalManagementBoard(input.productionDayKey, input.lineKey);
  return resolveAssemblyMetadata({
    board: board
      ? metadataFromBoardValues(board.values.map((row) => ({ label: row.field.label, value: row.value })))
      : null,
    existing: input.existing,
    lineFallback: input.lineFallback,
  });
}

function existingFromLabels(
  valuesByLabel: Record<string, string>,
  form: "dlr" | "pcr",
): Partial<AssemblyMetadata> {
  if (form === "dlr") {
    return {
      lineNo: valuesByLabel[DLR.lineNo] ?? "",
      partName: valuesByLabel[DLR.partName] ?? "",
      partNo: valuesByLabel[DLR.partNumber] ?? "",
      process: valuesByLabel[PMB.process] ?? "",
    };
  }
  return {
    partName: valuesByLabel[PCR.partName] ?? "",
    partNo: valuesByLabel[PCR.partNumber] ?? "",
    lineNo: valuesByLabel[PMB.lineNo] ?? "",
    process: valuesByLabel[PMB.process] ?? "",
  };
}

/** Overlay the day's PMB metadata onto a label map used for display. Does not write the database. */
export async function decorateAssemblyMetadata(input: {
  productionDayKey: string | null | undefined;
  lineKey: string | null | undefined;
  valuesByLabel: Record<string, string>;
  form: "dlr" | "pcr";
  lineFallback?: string | null;
}): Promise<{ valuesByLabel: Record<string, string>; metadata: MetadataResolution }> {
  const metadata = await loadSharedAssemblyMetadata({
    productionDayKey: input.productionDayKey,
    lineKey: input.lineKey,
    existing: existingFromLabels(input.valuesByLabel, input.form),
    lineFallback: input.lineFallback,
  });
  const valuesByLabel = { ...input.valuesByLabel };
  const stored = input.form === "dlr" ? DLR_STORED_METADATA : PCR_STORED_METADATA;
  for (const [key, label] of Object.entries(stored) as Array<[keyof AssemblyMetadata, string]>) {
    if (label) valuesByLabel[label] = metadata.applied[key] ?? "";
  }
  valuesByLabel[PMB.process] = metadata.applied.process;
  valuesByLabel[PMB.lineNo] = metadata.applied.lineNo;
  if (metadata.message) valuesByLabel[PMB_METADATA_NOTICE_KEY] = metadata.message;
  else delete valuesByLabel[PMB_METADATA_NOTICE_KEY];
  return { valuesByLabel, metadata };
}

/**
 * Build optional header prefill values from the shared canonical Management Board
 * for a production day and line (6:00 AM boundary). Read-only.
 */
export async function getDefectLossReportPrefillValues(
  _userId: string,
  lineKey?: string | null,
  productionDayKey: string = getProductionDayKey(),
): Promise<Record<string, string>> {
  const board = await findCanonicalManagementBoard(productionDayKey, lineKey);
  const prefill: Record<string, string> = {};
  if (board) {
    for (const { field, value } of board.values) {
      if (!value?.trim()) continue;
      const targetLabel = MANAGEMENT_BOARD_PREFILL_MAP[field.label];
      if (targetLabel) prefill[targetLabel] = value;
    }
  }
  const decorated = await decorateAssemblyMetadata({
    productionDayKey,
    lineKey,
    valuesByLabel: prefill,
    form: "dlr",
    lineFallback: formatLineLabel(lineKey),
  });
  return decorated.valuesByLabel;
}
