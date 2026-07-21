"use server";

import { revalidatePath } from "next/cache";
import { SubmissionStatus, UserRole } from "@prisma/client";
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
  const session = await requireAuth();
  try {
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
    return { success: true, data: submission };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to submit form",
    };
  }
}

export async function getSubmissionsAction(filters: SubmissionFiltersInput) {
  const session = await requireAuth();
  try {
    const userId =
      session.user.role === UserRole.STANDARD_USER ? session.user.id : undefined;
    const result = await getSubmissions({ ...filters, userId });
    return { success: true, data: result };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to load records",
    };
  }
}

export async function getSubmissionDetailAction(submissionId: string) {
  const session = await requireAuth();
  try {
    const detail = await getSubmissionDetail(
      submissionId,
      session.user.id,
      session.user.role,
    );
    return { success: true, data: detail };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to load submission",
    };
  }
}

export async function deleteSubmissionAction(submissionId: string) {
  const session = await requireAdmin();
  try {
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
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete submission",
    };
  }
}

export async function updateSubmissionStatusAction(
  submissionId: string,
  status: SubmissionStatus,
) {
  const session = await requireAuth();
  try {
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
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update status",
    };
  }
}

export async function updateSubmissionValuesAction(
  submissionId: string,
  values: Record<string, string>,
) {
  const session = await requireAuth();
  try {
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
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update submission",
    };
  }
}

export async function exportSubmissionsCsvAction(filters: {
  formId?: string;
  search?: string;
  status?: SubmissionStatus;
  dateFrom?: string;
  dateTo?: string;
}) {
  const session = await requireAuth();
  try {
    const userId =
      session.user.role === UserRole.STANDARD_USER ? session.user.id : undefined;
    const rows = await getSubmissionsForExport({
      formId: filters.formId,
      search: filters.search,
      status: filters.status,
      dateFrom: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
      dateTo: filters.dateTo ? new Date(filters.dateTo) : undefined,
      sortBy: "createdAt",
      sortOrder: "desc",
      userId,
    });
    return { success: true, data: submissionsToCsv(rows) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to export records",
    };
  }
}

export async function updateSubmissionAction(
  submissionId: string,
  formId: string,
  input: UpdateSubmissionInput,
) {
  const session = await requireAuth();
  try {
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
    return { success: true, data: submission };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update submission",
    };
  }
}
