import {
  toStandardAssemblyLineKey,
  type StandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";

export class PcrCreateRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PcrCreateRejectedError";
  }
}

export const PCR_SELECT_SOURCE_LINE_MESSAGE =
  "Select Assembly Line 1, 2, or 3 before submitting the Production Control Record.";
export const PCR_UNKNOWN_SOURCE_LINE_MESSAGE =
  "That production line is not a standard assembly line. Choose Assembly Line 1, 2, or 3.";

/** A PCR is only created for the current production day; a blank date means today. */
export function resolvePcrCreateDay(submittedDate: string | null | undefined, todayKey: string): string {
  const raw = (submittedDate ?? "").trim();
  if (raw === "") return todayKey;
  const day = /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
  if (day !== todayKey) {
    throw new PcrCreateRejectedError(
      `A Production Control Record can only be created for the current production day (${todayKey}). Reload the page and try again.`,
    );
  }
  return day;
}

/**
 * PCR identity includes the assembly line. The caller must choose one of the
 * three standard short keys; ambiguous / omitted values are rejected.
 */
export function resolvePcrSourceLine(
  sourceLineKey: string | null | undefined,
): StandardAssemblyLineKey {
  const standard = toStandardAssemblyLineKey(sourceLineKey);
  if (!standard) {
    throw new PcrCreateRejectedError(
      sourceLineKey === undefined || sourceLineKey === null || String(sourceLineKey).trim() === ""
        ? PCR_SELECT_SOURCE_LINE_MESSAGE
        : PCR_UNKNOWN_SOURCE_LINE_MESSAGE,
    );
  }
  return standard;
}
