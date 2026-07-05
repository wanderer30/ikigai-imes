"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireAuth } from "@/lib/session";
import {
  createForm,
  deleteForm,
  publishForm,
  saveFormDraft,
} from "@/lib/services/form.service";
import type { CreateFormInput, UpdateFormInput } from "@/lib/validation/form.schema";

export async function createFormAction(input: CreateFormInput) {
  const session = await requireAdmin();
  try {
    const form = await createForm(input, session.user.id);
    revalidatePath("/forms");
    return { success: true, data: form };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create form",
    };
  }
}

export async function saveFormDraftAction(formId: string, input: UpdateFormInput) {
  await requireAdmin();
  try {
    const form = await saveFormDraft(formId, input);
    revalidatePath(`/forms/${formId}`);
    revalidatePath("/forms");
    return { success: true, data: form };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to save form",
    };
  }
}

export async function publishFormAction(formId: string) {
  const session = await requireAdmin();
  try {
    const form = await publishForm(formId, session.user.id);
    revalidatePath(`/forms/${formId}`);
    revalidatePath("/forms");
    return { success: true, data: form };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to publish form",
    };
  }
}

export async function deleteFormAction(formId: string) {
  await requireAdmin();
  try {
    await deleteForm(formId);
    revalidatePath("/forms");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete form",
    };
  }
}

export async function ensureAuthenticated() {
  return requireAuth();
}
