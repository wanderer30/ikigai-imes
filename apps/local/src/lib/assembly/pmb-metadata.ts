import { HEADER_FIELD_LABELS as DLR } from "@/lib/constants/defect-loss-report";
import { HEADER_FIELD_LABELS as PMB } from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FIELD_LABELS as PCR } from "@/lib/constants/production-control-record-assembly";

export const ASSEMBLY_METADATA_KEYS = ["process", "lineNo", "partName", "partNo"] as const;

export type AssemblyMetadataKey = (typeof ASSEMBLY_METADATA_KEYS)[number];

export type AssemblyMetadata = Record<AssemblyMetadataKey, string>;

export const METADATA_FIELD_LABELS: Record<AssemblyMetadataKey, string> = {
  process: "Process",
  lineNo: "Line No.",
  partName: "Part Name",
  partNo: "Part No.",
};

/** Shown with the prefilled header. Not a stored form field. */
export const PMB_METADATA_NOTICE_KEY = "PMB Metadata Notice";

/** DLR columns that store PMB metadata. Process is displayed from the board and is not a DLR field. */
export const DLR_STORED_METADATA: Partial<Record<AssemblyMetadataKey, string>> = {
  lineNo: DLR.lineNo,
  partName: DLR.partName,
  partNo: DLR.partNumber,
};

/** PCR columns that store PMB metadata. Process and Line No. are displayed from the board. */
export const PCR_STORED_METADATA: Partial<Record<AssemblyMetadataKey, string>> = {
  partName: PCR.partName,
  partNo: PCR.partNumber,
};

export type MetadataResolution = {
  applied: AssemblyMetadata;
  unresolved: AssemblyMetadataKey[];
  boardFound: boolean;
  message: string | null;
};

const EMPTY: AssemblyMetadata = { process: "", lineNo: "", partName: "", partNo: "" };

export function metadataFromBoardValues(
  values: Array<{ label: string; value: string | null | undefined }>,
): AssemblyMetadata {
  const byLabel = new Map(values.map((row) => [row.label, (row.value ?? "").trim()]));
  return {
    process: byLabel.get(PMB.process) ?? "",
    lineNo: byLabel.get(PMB.lineNo) ?? "",
    partName: byLabel.get(PMB.partName) ?? "",
    partNo: byLabel.get(PMB.partNo) ?? "",
  };
}

/**
 * PMB values win. A blank board field, or a missing board, keeps a non-blank
 * historical value. Nothing here replaces a saved value with a blank.
 */
export function resolveAssemblyMetadata(input: {
  board: AssemblyMetadata | null;
  existing?: Partial<AssemblyMetadata>;
  /** Used when the board's Line No. is blank and this record has none saved. */
  lineFallback?: string | null;
}): MetadataResolution {
  const existing = input.existing ?? {};
  const applied: AssemblyMetadata = { ...EMPTY };
  const unresolved: AssemblyMetadataKey[] = [];

  if (!input.board) {
    for (const key of ASSEMBLY_METADATA_KEYS) {
      applied[key] = (existing[key] ?? "").trim();
      unresolved.push(key);
    }
    const kept = ASSEMBLY_METADATA_KEYS.some((key) => applied[key]);
    return {
      applied,
      unresolved,
      boardFound: false,
      message: kept
        ? "No Production Management Board exists for this production day and line. The saved Process, Line No., Part Name, and Part No. were kept."
        : "No Production Management Board exists for this production day and line, so Process, Line No., Part Name, and Part No. could not be filled.",
    };
  }

  for (const key of ASSEMBLY_METADATA_KEYS) {
    const fromBoard = input.board[key].trim();
    if (fromBoard) applied[key] = fromBoard;
    else {
      const kept = (existing[key] ?? "").trim();
      const fallback = key === "lineNo" ? (input.lineFallback ?? "").trim() : "";
      applied[key] = kept || fallback;
      if (!kept && !fallback) unresolved.push(key);
      else if (!fromBoard && kept) unresolved.push(key);
    }
  }

  return {
    applied,
    unresolved,
    boardFound: true,
    message:
      unresolved.length === 0
        ? null
        : `${unresolved.map((key) => METADATA_FIELD_LABELS[key]).join(", ")} ${
            unresolved.length === 1 ? "is" : "are"
          } blank on the Production Management Board for this production day and line. Saved values were kept where this record already had them.`,
  };
}

/** Create-time error when a stored field is still empty after the PMB lookup. */
export function missingRequiredMetadataMessage(
  resolution: MetadataResolution,
  entries: Array<{ key: AssemblyMetadataKey; label: string; required: boolean }>,
): string | null {
  const missing = entries.filter((entry) => entry.required && !resolution.applied[entry.key]);
  if (missing.length === 0) return null;
  const names = missing.map((entry) => entry.label).join(", ");
  if (!resolution.boardFound) {
    return `No Production Management Board exists for this production day and line, so ${names} could not be filled.`;
  }
  return `${names} ${missing.length === 1 ? "is" : "are"} blank on the Production Management Board for this production day and line.`;
}

/** What DLR and PCR show. A resolved value wins; otherwise a label already on the record. */
export function displayAssemblyMetadata(input: {
  metadata?: MetadataResolution | null;
  labels?: Record<string, string> | null;
  prefill?: Record<string, string> | null;
}): { process: string; lineNo: string; message: string | null } {
  const labels = input.labels ?? {};
  const prefill = input.prefill ?? {};
  const applied = input.metadata?.applied;
  const pick = (value: string | undefined, label: string) =>
    (value ?? "").trim() || labels[label] || prefill[label] || "";
  const message =
    input.metadata?.message || labels[PMB_METADATA_NOTICE_KEY] || prefill[PMB_METADATA_NOTICE_KEY] || null;
  return {
    process: pick(applied?.process, METADATA_FIELD_LABELS.process),
    lineNo: pick(applied?.lineNo, METADATA_FIELD_LABELS.lineNo),
    message: message || null,
  };
}

export function storedMetadataEntries(
  labels: Partial<Record<AssemblyMetadataKey, string>>,
  required: ReadonlySet<string>,
): Array<{ key: AssemblyMetadataKey; label: string; required: boolean }> {
  const entries: Array<{ key: AssemblyMetadataKey; label: string; required: boolean }> = [];
  for (const key of ASSEMBLY_METADATA_KEYS) {
    const label = labels[key];
    if (!label) continue;
    entries.push({ key, label, required: required.has(label) });
  }
  return entries;
}
