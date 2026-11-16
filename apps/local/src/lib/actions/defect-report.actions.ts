"use server";

import { revalidatePath } from "next/cache";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { formatLineLabel, isProductionSlot, normalizeLineKey } from "@/lib/assembly/shared-records";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import {
  DEFECT_LOSS_REPORT_FORM_NAME,
  dlrIdempotencyKey,
} from "@/lib/constants/defect-loss-report";
import { db } from "@/lib/db";
import {
  getAvailableLines,
  listDefectEventsForDay,
  type DefectEventListItem,
} from "@/lib/services/assembly-shared-records.service";
import { logEvent } from "@/lib/services/audit.service";
import {
  buildDefectReportCapture,
  signDefectReportCapture,
  verifyDefectReportCapture,
  type DefectReportCapture,
} from "@/lib/services/defect-report-capture";
import {
  decorateAssemblyMetadata,
  getDefectLossReportPrefillValues,
} from "@/lib/services/defect-loss-report.service";
import {
  DefectReportUnavailableError,
  getDlrV2Context,
  submitDefectReport,
  updateDefectReport,
  type SubmitDefectReportResult,
} from "@/lib/services/pmb-defect-projection.service";
import { findCanonicalManagementBoard } from "@/lib/services/active-management-board.service";
import { requireAuth } from "@/lib/session";
import type { DefectProjectionTarget } from "@/lib/assembly/defect-projection-notice";
import { reportOwnsDefectCells } from "@/lib/assembly/manual-defect-entry";

export type StartDefectReportResult = {
  capture: DefectReportCapture;
  captureToken: string;
  prefill: Record<string, string>;
};

/**
 * Capture one hourly Report click on the server (writes nothing).
 * When the row passes a day and slot, those are used instead of the current time.
 * `lineKey` undefined means "not chosen": allowed only when at most one line is available.
 */
export async function startDefectReportAction(input: {
  lineKey?: string | null;
  productionDayKey?: string;
  slotLabel?: string;
}) {
  try {
    const session = await requireAuth();
    const context = await getDlrV2Context();
    if (!context) throw new DefectReportUnavailableError();
    if (context.configurationError) throw new DefectReportUnavailableError(context.configurationError);

    const now = new Date();
    const today = getProductionDayKey(now);
    const productionDayKey = input.productionDayKey?.slice(0, 10);
    const slotLabel = input.slotLabel?.trim();
    if (productionDayKey || slotLabel) {
      if (!productionDayKey || !/^\d{4}-\d{2}-\d{2}$/.test(productionDayKey)) {
        throw new Error("Select the production day for this defect report.");
      }
      if (!slotLabel || !isProductionSlot(slotLabel)) {
        throw new Error("Select an hourly slot for this defect report.");
      }
      if (productionDayKey > today) {
        throw new Error("A defect report cannot be filed for a future production day.");
      }
    }
    const lines = await getAvailableLines(productionDayKey || today);
    let lineKey: string | null;
    if (input.lineKey === undefined) {
      if (lines.length > 1) throw new Error("Select the production line for this defect report.");
      lineKey = lines[0]?.lineKey ?? null;
    } else {
      lineKey = normalizeLineKey(input.lineKey);
      if (!lines.some((line) => line.lineKey === lineKey)) {
        throw new Error("That production line is not available today.");
      }
    }

    const capture = buildDefectReportCapture({
      now,
      lineKey,
      ...(productionDayKey && slotLabel ? { productionDayKey, slotLabel } : {}),
    });
    const result: StartDefectReportResult = {
      capture,
      captureToken: signDefectReportCapture(capture, session.user.id),
      prefill: await getDefectLossReportPrefillValues(
        session.user.id,
        capture.lineKey,
        capture.productionDayKey,
      ),
    };
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "defect-report.actions",
      operation: "startDefectReport",
      fallback: "Unable to start a defect report. Please try again.",
    });
  }
}

const CAPTURE_REJECTED: Record<"invalid" | "future" | "expired", string> = {
  invalid: "This defect report could not be verified. Discard it and click Report Defect again.",
  future: "This defect report has an invalid time. Discard it and click Report Defect again.",
  expired:
    "This defect report was started too long ago to be submitted. Discard it and click Report Defect again.",
};

/** Retry-safe: the same capture always resolves to one DLR ("Already submitted" on repeats). */
export async function submitDefectReportAction(input: {
  capture: Pick<
    DefectReportCapture,
    "reportId" | "reportedAt" | "lineKey" | "productionDayKey" | "slotLabel"
  >;
  captureToken: string;
  valuesByLabel: Record<string, string>;
}) {
  try {
    const session = await requireAuth();
    const verified = verifyDefectReportCapture({
      capture: input.capture,
      captureToken: input.captureToken,
      userId: session.user.id,
      now: new Date(),
    });
    if (!verified.ok) throw new Error(CAPTURE_REJECTED[verified.reason]);

    const actor = getActorFromSession(session);
    const result: SubmitDefectReportResult = await submitDefectReport(
      { capture: verified.capture, valuesByLabel: input.valuesByLabel ?? {} },
      { id: actor.actorId, name: actor.actorName, role: actor.actorRole },
    );

    if (result.status === "created") {
      await logEvent({
        action: AuditAction.SUBMISSION_CREATED,
        entityType: "Submission",
        entityId: result.submissionId,
        entityName: DEFECT_LOSS_REPORT_FORM_NAME,
        ...actor,
        details: {
          productionDayKey: result.productionDayKey,
          slotLabel: result.slotLabel,
          productionLineKey: result.lineKey,
          projection: result.projection,
        },
      });
      revalidatePath("/records");
      revalidatePath("/dashboard");
    }
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "defect-report.actions",
      operation: "submitDefectReport",
      fallback: "Unable to submit the defect report. Please try again.",
    });
  }
}

/** Resolve a pending (locally stored) event that may already have been submitted. */
export async function getDefectReportByKeyAction(reportId: string) {
  try {
    const session = await requireAuth();
    const row = await db.formSubmission.findUnique({
      where: { idempotencyKey: dlrIdempotencyKey(reportId) },
      select: { id: true, status: true, createdBy: true },
    });
    if (!row || row.createdBy !== session.user.id) return actionOk(null);
    return actionOk({ submissionId: row.id, status: row.status });
  } catch (error) {
    return actionFailure(error, {
      module: "defect-report.actions",
      operation: "getDefectReportByKey",
      fallback: "Unable to check the pending defect report.",
    });
  }
}

export async function listTodayDefectEventsAction() {
  try {
    await requireAuth();
    const events: DefectEventListItem[] = await listDefectEventsForDay(getProductionDayKey());
    return actionOk(events);
  } catch (error) {
    return actionFailure(error, {
      module: "defect-report.actions",
      operation: "listTodayDefectEvents",
      fallback: "Unable to load today's defect reports.",
    });
  }
}

export type DefectReportDetail = {
  submissionId: string;
  status: SubmissionStatus;
  createdBy: string;
  updatedAt: string;
  lineKey: string | null;
  productionDayKey: string | null;
  /** The event's own form version (edits map labels to these field ids). */
  formVersionId: string;
  fields: { id: string; label: string }[];
  valuesByLabel: Record<string, string>;
  /**
   * Where this event's quantity goes: a report-owned PMB (counted), a legacy PMB, or no PMB.
   */
  projectionTarget: DefectProjectionTarget;
};

/** Values and metadata for opening one event in place (View / Edit). */
export async function getDefectReportAction(submissionId: string) {
  try {
    await requireAuth();
    const row = await db.formSubmission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        status: true,
        createdBy: true,
        updatedAt: true,
        idempotencyKey: true,
        productionDayKey: true,
        productionLineKey: true,
        formVersion: {
          select: {
            id: true,
            form: { select: { name: true } },
            fields: { select: { id: true, label: true }, orderBy: { order: "asc" } },
          },
        },
        values: { select: { value: true, field: { select: { label: true } } } },
      },
    });
    if (!row || row.formVersion.form.name !== DEFECT_LOSS_REPORT_FORM_NAME || !row.idempotencyKey) {
      throw new Error("Defect report not found.");
    }
    const storedByLabel: Record<string, string> = {};
    for (const v of row.values) storedByLabel[v.field.label] = v.value ?? "";
    const lineKey = normalizeLineKey(row.productionLineKey);
    const decorated = await decorateAssemblyMetadata({
      productionDayKey: row.productionDayKey,
      lineKey,
      valuesByLabel: storedByLabel,
      form: "dlr",
      lineFallback: formatLineLabel(lineKey),
    });
    const [board, context] = await Promise.all([
      row.productionDayKey ? findCanonicalManagementBoard(row.productionDayKey, lineKey) : null,
      getDlrV2Context(),
    ]);
    const result: DefectReportDetail = {
      submissionId: row.id,
      status: row.status,
      createdBy: row.createdBy,
      updatedAt: row.updatedAt.toISOString(),
      lineKey,
      productionDayKey: row.productionDayKey,
      formVersionId: row.formVersion.id,
      fields: row.formVersion.fields,
      valuesByLabel: decorated.valuesByLabel,
      projectionTarget: !board
        ? "no-board"
        : reportOwnsDefectCells(board.storedProductionDayKey, context?.cutoverDayKey ?? null)
          ? "derived"
          : "legacy",
    };
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "defect-report.actions",
      operation: "getDefectReport",
      fallback: "Unable to open the defect report.",
    });
  }
}

/**
 * Cancel a v2 DLR: the record, its key and history stay; the slot is recalculated
 * in the same transaction. Admins, or the reporter while Pending / Needs Revision.
 */
export async function cancelDefectReportAction(submissionId: string) {
  try {
    const session = await requireAuth();
    const submission = await db.formSubmission.findUnique({
      where: { id: submissionId },
      include: {
        formVersion: { include: { form: true, fields: { select: { id: true, label: true } } } },
      },
    });
    if (
      !submission ||
      submission.formVersion.form.name !== DEFECT_LOSS_REPORT_FORM_NAME ||
      !submission.idempotencyKey
    ) {
      throw new Error("Defect report not found.");
    }
    const isAdmin = session.user.role === UserRole.ADMIN;
    const reporterMayCancel =
      submission.createdBy === session.user.id &&
      (submission.status === SubmissionStatus.PENDING ||
        submission.status === SubmissionStatus.NEEDS_REVISION);
    if (!isAdmin && !reporterMayCancel) {
      throw new Error("Only the reporter or an administrator can cancel this defect report.");
    }

    const actor = getActorFromSession(session);
    const result = await updateDefectReport(
      { submission, values: [], change: { mode: "cancel" } },
      { id: actor.actorId, name: actor.actorName, role: actor.actorRole },
    );
    if (!result.noop) {
      await logEvent({
        action: AuditAction.SUBMISSION_STATUS_CHANGED,
        entityType: "Submission",
        entityId: submissionId,
        entityName: DEFECT_LOSS_REPORT_FORM_NAME,
        ...actor,
        details: {
          oldStatus: result.previousStatus ?? submission.status,
          newStatus: result.status ?? SubmissionStatus.CANCELLED,
        },
      });
      revalidatePath("/records");
      revalidatePath(`/records/${submissionId}`);
      revalidatePath("/dashboard");
    }
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "defect-report.actions",
      operation: "cancelDefectReport",
      fallback: "Unable to cancel the defect report. Please try again.",
    });
  }
}
