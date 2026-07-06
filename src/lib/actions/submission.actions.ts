"use server";

import { revalidatePath } from "next/cache";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import {
  createSubmission,
  getSubmissionDetail,
  getSubmissions,
  getSubmissionsForExport,
  submissionsToCsv,
  updateSubmission,
  updateSubmissionStatus,
  updateSubmissionValues,
} from "@/lib/services/submission.service";
import type {
  CreateSubmissionInput,
  SubmissionFiltersInput,
  UpdateSubmissionInput,
} from "@/lib/validation/submission.schema";

export async function createSubmissionAction(input: CreateSubmissionInput) {
  const session = await requireAuth();
  try {
    const submission = await createSubmission(input, session.user.id);
    revalidatePath("/forms");
    revalidatePath("/records");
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

export async function updateSubmissionStatusAction(
  submissionId: string,
  status: SubmissionStatus,
) {
  const session = await requireAuth();
  try {
    await updateSubmissionStatus(
      submissionId,
      status,
      session.user.id,
      session.user.role,
    );
    revalidatePath("/records");
    revalidatePath(`/records/${submissionId}`);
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
    await updateSubmissionValues(
      submissionId,
      values,
      session.user.id,
      session.user.id,
      session.user.role,
    );
    revalidatePath("/records");
    revalidatePath(`/records/${submissionId}`);
    revalidatePath(`/records/${submissionId}/edit`);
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
    const submission = await updateSubmission(
      submissionId,
      input,
      session.user.id,
      session.user.role,
    );
    revalidatePath("/records");
    revalidatePath(`/records/${submissionId}`);
    revalidatePath(`/records/${submissionId}/edit`);
    revalidatePath(`/forms/${formId}/records`);
    revalidatePath(`/submissions/${submissionId}/edit`);
    return { success: true, data: submission };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update submission",
    };
  }
}
