import type { DefectReportCapture } from "@/lib/services/defect-report-capture";

/** One Report Defect click that hasn't been confirmed as submitted yet. Survives reloads. */
export type PendingDefectEvent = {
  capture: DefectReportCapture;
  captureToken: string;
  values?: Record<string, unknown>;
};

export function defectLossDraftStorageKey(formId: string): string {
  return `defect-loss-draft-${formId}`;
}

function isPendingDefectEvent(value: unknown): value is PendingDefectEvent {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PendingDefectEvent>;
  return (
    typeof candidate.captureToken === "string" &&
    Boolean(candidate.capture) &&
    typeof candidate.capture?.reportId === "string" &&
    typeof candidate.capture?.reportedAt === "string"
  );
}

/** A plain (pre-v2) draft in the same key is not a pending event and is ignored. */
export function readPendingDefectEvent(formId: string): PendingDefectEvent | null {
  try {
    const raw = localStorage.getItem(defectLossDraftStorageKey(formId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isPendingDefectEvent(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writePendingDefectEvent(formId: string, event: PendingDefectEvent): boolean {
  try {
    localStorage.setItem(defectLossDraftStorageKey(formId), JSON.stringify(event));
    return true;
  } catch {
    return false;
  }
}

export function clearPendingDefectEvent(formId: string): void {
  try {
    localStorage.removeItem(defectLossDraftStorageKey(formId));
  } catch {
    // ignore private mode errors
  }
}

/** "2026-10-02 14:05" from the captured "+08:00" ISO string (already Manila wall time). */
export function formatReportedAt(reportedAt: string): string {
  return reportedAt.length >= 16 ? reportedAt.slice(0, 16).replace("T", " ") : reportedAt;
}

export function formatReportedTime(reportedAt: string): string {
  return reportedAt.length >= 16 ? reportedAt.slice(11, 16) : reportedAt;
}
