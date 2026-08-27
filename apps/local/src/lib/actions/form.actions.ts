"use server";

import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { redirect } from "next/navigation";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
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

export async function createFormAction(input: CreateFormInput) {
  try {
    const session = await requireDeveloper();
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
    return actionOk(form);
  } catch (error) {
    return actionFailure(error, {
      module: "form.actions",
      operation: "createForm",
      fallback: "Unable to create form. Please try again.",
    });
  }
}

export async function saveFormDraftAction(formId: string, input: UpdateFormInput) {
  try {
    const session = await requireDeveloper();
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
    return actionOk(form);
  } catch (error) {
    return actionFailure(error, {
      module: "form.actions",
      operation: "saveFormDraft",
      fallback: "Unable to save the form. Please try again.",
      context: { formId },
    });
  }
}

export async function publishFormAction(formId: string) {
  try {
    const session = await requireDeveloper();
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
    return actionOk(form);
  } catch (error) {
    return actionFailure(error, {
      module: "form.actions",
      operation: "publishForm",
      fallback: "Unable to publish the form. Please try again.",
      context: { formId },
    });
  }
}

export async function deleteFormAction(formId: string) {
  try {
    const session = await requireDeveloper();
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
    return actionOk();
  } catch (error) {
    return actionFailure(error, {
      module: "form.actions",
      operation: "deleteForm",
      fallback: "Unable to delete the form. Please try again.",
      context: { formId },
    });
  }
}

export async function createFormFromSimpleWizardAction(data: CreateSimpleWizardInput) {
  try {
    const session = await requireDeveloper();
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
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "form.actions",
      operation: "createFormFromSimpleWizard",
      fallback: "Unable to create form. Please try again.",
    });
  }
}

export async function createFormFromTemplateAction(
  templateId?: string,
  sourceFormId?: string,
  formName?: string,
) {
  try {
    const session = await requireDeveloper();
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
    return actionFailure(error, {
      module: "form.actions",
      operation: "createFormFromTemplate",
      fallback: "Unable to create form from template. Please try again.",
    });
  }
}

export async function ensureAuthenticated() {
  return requireAuth();
}
