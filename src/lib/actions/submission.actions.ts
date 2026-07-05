"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/session";
import {
  createSubmission,
  updateSubmission,
} from "@/lib/services/submission.service";
import type {
  CreateSubmissionInput,
  UpdateSubmissionInput,
} from "@/lib/validation/submission.schema";

export async function createSubmissionAction(input: CreateSubmissionInput) {
  const session = await requireAuth();
  try {
    const submission = await createSubmission(input, session.user.id);
    revalidatePath("/forms");
    return { success: true, data: submission };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to submit form",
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
    );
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
