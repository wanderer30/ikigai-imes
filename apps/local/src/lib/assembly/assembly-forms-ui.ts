import { SubmissionStatus, UserRole } from "@prisma/client";
import { hourIsDlrOwned } from "@/lib/assembly/category-defect-report";
import { lineKeysMatch } from "@/lib/assembly/shared-records";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { canEditSubmission } from "@/lib/submission-access";

/** Events already loaded for the production day, limited to the selected line. */
export function defectEventsForLine<T extends { lineKey: string | null }>(
  events: T[],
  lineKey: string | null | undefined,
): T[] {
  if (lineKey === undefined) return [];
  return events.filter((event) => lineKeysMatch(event.lineKey, lineKey));
}

/** Reports for one hourly row, including cancelled reports so they can be reviewed. */
export function defectEventsForSlot<T extends { slotLabel: string }>(
  events: T[],
  slotLabel: string,
): T[] {
  return events.filter((event) => event.slotLabel === slotLabel);
}

/** Finished-goods plus in-process quantities for one hour. Cancelled reports are excluded. */
export function hourlyDefectTotal(
  events: ReadonlyArray<{ slotLabel: string; status: string; fgTotal: number; ipTotal: number }>,
  slotLabel: string,
): number {
  let total = 0;
  for (const event of events) {
    if (event.slotLabel !== slotLabel || event.status === "CANCELLED") continue;
    total += event.fgTotal + event.ipTotal;
  }
  return total;
}

/** Compact label for choosing one report from an hourly row. */
export function defectReportChoiceLabel(event: {
  reportedAt: string;
  fgTotal: number;
  ipTotal: number;
  status: string;
}): string {
  const time = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(event.reportedAt)?.[1] ?? "Report";
  const cancelled = event.status === "CANCELLED" ? ", cancelled" : "";
  return `${time} · ${event.fgTotal + event.ipTotal}${cancelled}`;
}

/** The only action shown in a DLR-owned Defective Qty cell. */
export const HOURLY_REPORT_BUTTON_LABEL = "+ Report";

/** Records edit opened from the PMB returns to the Assembly board after save or cancel. */
export const ASSEMBLY_PMB_RETURN_PATH = "/forms/assembly";

export function defectReportEditHref(submissionId: string): string {
  return `/records/${submissionId}/edit?returnTo=${encodeURIComponent(ASSEMBLY_PMB_RETURN_PATH)}`;
}

/** Standalone category-report page. The board opens this form directly from + Report. */
export function categoryDefectReportHref(input: {
  productionDayKey: string;
  lineKey: string | null;
  slotLabel: string;
  reportId?: string;
}): string {
  const params = new URLSearchParams({
    productionDayKey: input.productionDayKey,
    slotLabel: input.slotLabel,
    returnTo: ASSEMBLY_PMB_RETURN_PATH,
  });
  params.set("lineKey", input.lineKey ?? "");
  if (input.reportId) params.set("reportId", input.reportId);
  return `/forms/assembly/category-defect?${params.toString()}`;
}

export function hourlyReportDestination(dlrOwned: boolean): "dlr-manager" | "category-form" {
  return dlrOwned ? "dlr-manager" : "category-form";
}

/**
 * Board routing for one hour. `events` are the day's keyed Defect Loss Reports for this line.
 * An hour is DLR-owned only while one of those reports is eligible (not cancelled).
 * Category reports are never added to that total.
 */
export function hourlyReportDestinationForSlot(
  events: ReadonlyArray<{ slotLabel: string; status: string }>,
  slotLabel: string,
): "dlr-manager" | "category-form" {
  return hourlyReportDestination(hourIsDlrOwned(events, slotLabel));
}

/** Non-cancelled category reports for one hour. A Defect Loss Report total is not included. */
export function categoryHourTotal(
  reports: ReadonlyArray<{ status: string; total: number }>,
): number {
  return reports.reduce(
    (sum, report) => (report.status === "CANCELLED" ? sum : sum + report.total),
    0,
  );
}

/** True when every quantity still matches the loaded snapshot, so closing can discard nothing. */
export function categoryReportCanDiscard(
  current: Record<string, string>,
  initial: Record<string, string>,
): boolean {
  const keys = new Set([...Object.keys(current), ...Object.keys(initial)]);
  for (const key of keys) {
    if ((current[key] ?? "").trim() !== (initial[key] ?? "").trim()) return false;
  }
  return true;
}

/** DLR-owned hours show the Defect Loss Report total. Every other hour shows the stored cell. */
export function displayedHourlyDefectQty(
  events: ReadonlyArray<{ slotLabel: string; status: string; fgTotal: number; ipTotal: number }>,
  slotLabel: string,
  storedCell: number | "" | null | undefined,
): number | "" {
  if (hourIsDlrOwned(events, slotLabel)) return hourlyDefectTotal(events, slotLabel);
  if (storedCell === "" || storedCell == null) return "";
  return storedCell;
}

/** Only the Assembly board is an allowed return target. */
export function assemblyReturnHref(returnTo: string | undefined): string | null {
  return returnTo === ASSEMBLY_PMB_RETURN_PATH ? ASSEMBLY_PMB_RETURN_PATH : null;
}

export type HourlyReportManager<T> = {
  buttonLabel: typeof HOURLY_REPORT_BUTTON_LABEL;
  reports: T[];
  /** No reports: offer a new blank report. Otherwise list the hour's reports. */
  offer: "new-report" | "list";
  /** A new report for this hour stays available so another incident can be recorded. */
  canStartAnother: true;
  /** The hour button opens this manager. It does not open an existing report in edit mode. */
  opensExistingInEdit: false;
};

/** What the hour button offers. The same button is used for zero, one, and many reports. */
export function hourlyReportManager<T extends { slotLabel: string }>(
  events: T[],
  slotLabel: string,
): HourlyReportManager<T> {
  const reports = defectEventsForSlot(events, slotLabel);
  return {
    buttonLabel: HOURLY_REPORT_BUTTON_LABEL,
    reports,
    offer: reports.length === 0 ? "new-report" : "list",
    canStartAnother: true,
    opensExistingInEdit: false,
  };
}

/** Assembly tabs: the Defect Loss Report opens from PMB Report Defect, never as a tab. */
export function assemblyTabForms<T extends { name: string }>(forms: T[]): T[] {
  return forms.filter((form) => form.name !== DEFECT_LOSS_REPORT_FORM_NAME);
}

/** The requested tab when it is one of the tabs; otherwise the first tab. */
export function resolveInitialFormId(
  tabForms: { id: string }[],
  requested?: string | null,
): string {
  if (requested && tabForms.some((form) => form.id === requested)) return requested;
  return tabForms[0]?.id ?? "";
}

export type PcrHeaderActions = {
  showEdit: boolean;
  showCancel: boolean;
  showSave: boolean;
  readOnly: boolean;
};

/** Shared PCR header, same as the Assembly PMB: Edit, then Cancel and Save Changes. */
export function pcrHeaderActions({
  editing,
  canEdit,
}: {
  editing: boolean;
  canEdit: boolean;
}): PcrHeaderActions {
  return {
    showEdit: !editing && canEdit,
    showCancel: editing,
    showSave: editing,
    readOnly: !editing,
  };
}

/** Submitted-report screen: only the reporter, only while Pending. Admins use Records. */
export function canReporterCancelDefectReport(
  record: { createdBy: string; status: SubmissionStatus | string },
  currentUserId: string,
): boolean {
  return record.createdBy === currentUserId && record.status === SubmissionStatus.PENDING;
}

/**
 * Cancel keeps the record and its history. An admin may cancel any open report.
 * The reporter may cancel while Pending or Needs Revision. A cancelled report stays listed.
 */
export function canCancelDefectReport(
  record: { createdBy: string; status: SubmissionStatus | string },
  currentUserId: string,
  isAdmin: boolean,
): boolean {
  if (record.status === SubmissionStatus.CANCELLED) return false;
  if (isAdmin) return true;
  return (
    record.createdBy === currentUserId &&
    (record.status === SubmissionStatus.PENDING ||
      record.status === SubmissionStatus.NEEDS_REVISION)
  );
}

export type HourlyReportRowAction = "edit" | "cancel";

/** Actions for one report in the hour manager. There is no Open action and no hard delete. */
export function hourlyReportRowActions(
  report: { createdBy: string; status: string },
  viewer: { userId: string; isAdmin: boolean },
): HourlyReportRowAction[] {
  const actions: HourlyReportRowAction[] = [];
  const status = report.status;
  if (
    status === SubmissionStatus.PENDING ||
    status === SubmissionStatus.NEEDS_REVISION ||
    status === SubmissionStatus.DONE ||
    status === SubmissionStatus.CANCELLED
  ) {
    if (
      canEditSubmission(
        { createdBy: report.createdBy, status, formName: DEFECT_LOSS_REPORT_FORM_NAME },
        viewer.userId,
        viewer.isAdmin ? UserRole.ADMIN : UserRole.STANDARD_USER,
      )
    ) {
      actions.push("edit");
    }
  }
  if (canCancelDefectReport(report, viewer.userId, viewer.isAdmin)) actions.push("cancel");
  return actions;
}
