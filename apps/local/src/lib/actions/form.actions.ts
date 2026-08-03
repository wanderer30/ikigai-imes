"use server";

import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/audit.service";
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
import { requireDeveloper, requireAuth } from "@/lib/session";
import type { CreateFormInput, UpdateFormInput } from "@/lib/validation/form.schema";

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ZodError) {
    return error.issues.map((issue) => issue.message).join("; ");
  }
  return error instanceof Error ? error.message : fallback;
}

export async function createFormAction(input: CreateFormInput) {
  const session = await requireDeveloper();
  try {
    const form = await createForm(input, session.user.id);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.FORM_CREATED,
      entityType: "Form",
      entityId: form.id,
      entityName: form.name,
      ...actor,
    });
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
  const session = await requireDeveloper();
  try {
    const form = await saveFormDraft(formId, input);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.FORM_DRAFT_SAVED,
      entityType: "Form",
      entityId: formId,
      entityName: form?.name ?? input.name,
      ...actor,
    });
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
  const session = await requireDeveloper();
  try {
    const before = await db.formVersion.findFirst({
      where: { formId, publishedAt: null },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const form = await publishForm(formId, session.user.id);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.FORM_PUBLISHED,
      entityType: "Form",
      entityId: formId,
      entityName: form?.name,
      ...actor,
      details: { version: before?.versionNumber },
    });
    revalidatePath(`/forms/${formId}`);
    revalidatePath(`/forms/${formId}/fill`);
    revalidatePath("/forms");
    revalidatePath("/forms/manage");
    revalidatePath("/audit-log");
    return { success: true, data: form };
  } catch (error) {
    return {
      success: false,
      error: toErrorMessage(error, "Failed to publish form"),
    };
  }
}

export async function deleteFormAction(formId: string) {
  const session = await requireDeveloper();
  try {
    const existing = await db.form.findUnique({
      where: { id: formId },
      select: { name: true },
    });
    await deleteForm(formId);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.FORM_DELETED,
      entityType: "Form",
      entityId: formId,
      entityName: existing?.name,
      ...actor,
    });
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
  const session = await requireDeveloper();
  try {
    const result = await createFormFromSimpleWizard(session.user.id, data);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.FORM_CREATED,
      entityType: "Form",
      entityId: result.formId,
      entityName: data.formName,
      ...actor,
      details: { source: "simple-wizard" },
    });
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
  const session = await requireDeveloper();
  try {
    const result = await createFormFromTemplate(session.user.id, {
      templateId,
      sourceFormId,
      formName,
    });
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.FORM_CREATED,
      entityType: "Form",
      entityId: result.formId,
      entityName: formName,
      ...actor,
      details: { source: "template", templateId, sourceFormId },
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
