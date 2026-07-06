"use server";

import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireAdmin, requireAuth } from "@/lib/session";
import {
  createForm,
  createFormFromTemplate,
  deleteForm,
  publishForm,
  saveFormDraft,
} from "@/lib/services/form.service";
import {
  createFormFromSimpleWizard,
  type CreateSimpleWizardInput,
} from "@/lib/services/simple-wizard.service";
import type { CreateFormInput, UpdateFormInput } from "@/lib/validation/form.schema";

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ZodError) {
    return error.issues.map((issue) => issue.message).join("; ");
  }
  return error instanceof Error ? error.message : fallback;
}

export async function createFormAction(input: CreateFormInput) {
  const session = await requireAdmin();
  try {
    const form = await createForm(input, session.user.id);
    revalidatePath("/forms");
    return { success: true, data: form };
  } catch (error) {
    return {
      success: false,
      error: toErrorMessage(error, "Failed to create form"),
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
      error: toErrorMessage(error, "Failed to save form"),
    };
  }
}

export async function publishFormAction(formId: string) {
  const session = await requireAdmin();
  try {
    const form = await publishForm(formId, session.user.id);
    revalidatePath(`/forms/${formId}`);
    revalidatePath(`/forms/${formId}/fill`);
    revalidatePath("/forms");
    revalidatePath("/forms/manage");
    return { success: true, data: form };
  } catch (error) {
    return {
      success: false,
      error: toErrorMessage(error, "Failed to publish form"),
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
      error: toErrorMessage(error, "Failed to delete form"),
    };
  }
}

export async function createFormFromSimpleWizardAction(data: CreateSimpleWizardInput) {
  const session = await requireAdmin();
  try {
    const result = await createFormFromSimpleWizard(session.user.id, data);
    revalidatePath("/forms");
    revalidatePath("/forms/manage");
    return { success: true, data: result };
  } catch (error) {
    return {
      success: false,
      error: toErrorMessage(error, "Failed to create form"),
    };
  }
}

export async function createFormFromTemplateAction(
  templateId?: string,
  sourceFormId?: string,
  formName?: string,
) {
  const session = await requireAdmin();
  try {
    const result = await createFormFromTemplate(session.user.id, {
      templateId,
      sourceFormId,
      formName,
    });
    revalidatePath("/forms");
    revalidatePath("/forms/manage");
    redirect(`/forms/${result.formId}`);
  } catch (error) {
    if (isRedirectError(error)) {
      throw error;
    }
    return {
      success: false,
      error: toErrorMessage(error, "Failed to create form from template"),
    };
  }
}

export async function ensureAuthenticated() {
  return requireAuth();
}
