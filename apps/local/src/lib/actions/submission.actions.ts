"use server";

import { revalidatePath } from "next/cache";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/audit.service";
import {
  createSubmission,
  deleteSubmission,
  getSubmissionDetail,
  getSubmissions,
  getSubmissionsForExport,
  submissionsToCsv,
  updateSubmission,
  updateSubmissionStatus,
  updateSubmissionValues,
} from "@/lib/services/submission.service";
import { requireAdmin, requireAuth } from "@/lib/session";
import type {
  CreateSubmissionInput,
  SubmissionFiltersInput,
  UpdateSubmissionInput,
} from "@/lib/validation/submission.schema";

async function getSubmissionFormName(formVersionId: string) {
  const version = await db.formVersion.findUnique({
    where: { id: formVersionId },
    include: { form: { select: { name: true } } },
  });
  return version?.form.name;
}

async function getSubmissionContext(submissionId: string) {
  return db.formSubmission.findUnique({
    where: { id: submissionId },
    include: {
      formVersion: { include: { form: { select: { name: true } } } },
    },
  });
}

export async function createSubmissionAction(input: CreateSubmissionInput) {
  try {
    const session = await requireAuth();
    const formName = await getSubmissionFormName(input.formVersionId);
    const submission = await createSubmission(input, session.user.id);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.SUBMISSION_CREATED,
      entityType: "Submission",
      entityId: submission.id,
      entityName: formName,
      ...actor,
    });
    revalidatePath("/forms");
    revalidatePath("/records");
    revalidatePath("/dashboard");
    return actionOk(submission);
  } catch (error) {
    return actionFailure(error, {
      module: "submission.actions",
      operation: "createSubmission",
      fallback: "Unable to save the record. Please try again.",
      context: { formVersionId: input.formVersionId },
    });
  }
}

export async function getSubmissionsAction(filters: SubmissionFiltersInput) {
  try {
    const session = await requireAuth();
    const userId =
      session.user.role === UserRole.STANDARD_USER ? session.user.id : undefined;
    const result = await getSubmissions({ ...filters, userId });
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "submission.actions",
      operation: "getSubmissions",
      fallback: "Unable to load records. Please try again.",
    });
  }
}

export async function getSubmissionDetailAction(submissionId: string) {
  try {
    const session = await requireAuth();
    const detail = await getSubmissionDetail(
      submissionId,
      session.user.id,
      session.user.role,
    );
    return actionOk(detail);
  } catch (error) {
    return actionFailure(error, {
      module: "submission.actions",
      operation: "getSubmissionDetail",
      fallback: "Unable to load the record. Please try again.",
      context: { submissionId },
    });
  }
}

export async function deleteSubmissionAction(submissionId: string) {
  try {
    const session = await requireAdmin();
    const before = await getSubmissionContext(submissionId);
    await deleteSubmission(submissionId);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.SUBMISSION_DELETED,
      entityType: "Submission",
      entityId: submissionId,
      entityName: before?.formVersion.form.name,
      ...actor,
    });
    revalidatePath("/records");
    revalidatePath("/dashboard");
    revalidatePath("/audit-log");
    return actionOk();
  } catch (error) {
    return actionFailure(error, {
      module: "submission.actions",
      operation: "deleteSubmission",
      fallback: "Unable to delete the record. Please try again.",
      context: { submissionId },
    });
  }
}

export async function updateSubmissionStatusAction(
  submissionId: string,
  status: SubmissionStatus,
) {
  try {
    const session = await requireAdmin();
    const before = await getSubmissionContext(submissionId);
    await updateSubmissionStatus(
      submissionId,
      status,
      session.user.id,
      session.user.role,
    );
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.SUBMISSION_STATUS_CHANGED,
      entityType: "Submission",
      entityId: submissionId,
      entityName: before?.formVersion.form.name,
      ...actor,
      details: {
        oldStatus: before?.status,
        newStatus: status,
      },
    });
    revalidatePath("/records");
    revalidatePath(`/records/${submissionId}`);
    revalidatePath("/dashboard");
    revalidatePath("/audit-log");
    return actionOk();
  } catch (error) {
    return actionFailure(error, {
      module: "submission.actions",
      operation: "updateSubmissionStatus",
      fallback: "Unable to update status. Please try again.",
      context: { submissionId, status },
    });
  }
}

export async function updateSubmissionValuesAction(
  submissionId: string,
  values: Record<string, string>,
) {
  try {
    const session = await requireAuth();
    const before = await getSubmissionContext(submissionId);
    await updateSubmissionValues(
      submissionId,
      values,
      session.user.id,
      session.user.id,
      session.user.role,
    );
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.SUBMISSION_UPDATED,
      entityType: "Submission",
      entityId: submissionId,
      entityName: before?.formVersion.form.name,
      ...actor,
    });
    revalidatePath("/records");
    revalidatePath(`/records/${submissionId}`);
    revalidatePath(`/records/${submissionId}/edit`);
    revalidatePath("/audit-log");
    return actionOk();
  } catch (error) {
    return actionFailure(error, {
      module: "submission.actions",
      operation: "updateSubmissionValues",
      fallback: "Unable to save the record. Please try again.",
      context: { submissionId },
    });
  }
}

export async function exportSubmissionsCsvAction(filters: {
  formId?: string;
  search?: string;
  status?: SubmissionStatus;
  dateFrom?: string;
  dateTo?: string;
  productionDayKey?: string;
  lifecycleStatus?: "ACTIVE" | "ARCHIVED";
}) {
  try {
    const session = await requireAuth();
    const userId =
      session.user.role === UserRole.STANDARD_USER ? session.user.id : undefined;
    const rows = await getSubmissionsForExport({
      formId: filters.formId,
      search: filters.search,
      status: filters.status,
      dateFrom: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
      dateTo: filters.dateTo ? new Date(filters.dateTo) : undefined,
      productionDayKey: filters.productionDayKey,
      lifecycleStatus: filters.lifecycleStatus,
      sortBy: "createdAt",
      sortOrder: "desc",
      userId,
    });
    return actionOk(submissionsToCsv(rows));
  } catch (error) {
    return actionFailure(error, {
      module: "submission.actions",
      operation: "exportSubmissionsCsv",
      fallback: "Unable to export records. Please try again.",
    });
  }
}

export async function updateSubmissionAction(
  submissionId: string,
  formId: string,
  input: UpdateSubmissionInput,
) {
  try {
    const session = await requireAuth();
    const before = await getSubmissionContext(submissionId);
    const submission = await updateSubmission(
      submissionId,
      input,
      session.user.id,
      session.user.role,
    );
    const actor = getActorFromSession(session);
    const formName = before?.formVersion.form.name;

    if (before && input.status !== before.status) {
      await logEvent({
        action: AuditAction.SUBMISSION_STATUS_CHANGED,
        entityType: "Submission",
        entityId: submissionId,
        entityName: formName,
        ...actor,
        details: { oldStatus: before.status, newStatus: input.status },
      });
    } else {
      await logEvent({
        action: AuditAction.SUBMISSION_UPDATED,
        entityType: "Submission",
        entityId: submissionId,
        entityName: formName,
        ...actor,
      });
    }

    revalidatePath("/records");
    revalidatePath(`/records/${submissionId}`);
    revalidatePath(`/records/${submissionId}/edit`);
    revalidatePath(`/forms/${formId}/records`);
    revalidatePath(`/submissions/${submissionId}/edit`);
    revalidatePath("/audit-log");
    return actionOk(submission);
  } catch (error) {
    return actionFailure(error, {
      module: "submission.actions",
      operation: "updateSubmission",
      fallback: "Unable to save the record. Please try again.",
      context: { submissionId, formId },
    });
  }
}
