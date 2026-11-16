"use server";

import { revalidatePath } from "next/cache";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { getActorFromSession } from "@/lib/audit-helpers";
import { normalizeLineKey } from "@/lib/assembly/shared-records";
import { requireAuth } from "@/lib/session";
import {
  cancelCategoryDefectReport,
  categoryDefectTable,
  changeCategoryDefectStatus,
  createCategoryDefectReport,
  loadCategoryDefectForm,
  updateCategoryDefectReport,
} from "@/lib/services/category-defect-report.service";

function actorOf(session: Awaited<ReturnType<typeof requireAuth>>) {
  const actor = getActorFromSession(session);
  return { id: actor.actorId, name: actor.actorName, role: actor.actorRole };
}

function refreshAssembly() {
  revalidatePath("/forms/assembly");
}

export async function createCategoryDefectReportAction(input: {
  reportId: string;
  productionDayKey: string;
  lineKey: string | null;
  slotLabel: string;
  quantities: Record<string, unknown>;
}) {
  try {
    const session = await requireAuth();
    const result = await createCategoryDefectReport(
      { ...input, lineKey: normalizeLineKey(input.lineKey) },
      actorOf(session),
    );
    refreshAssembly();
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "category-defect-report.actions",
      operation: "createCategoryDefectReport",
      fallback: "Unable to save the category defect report. Please try again.",
    });
  }
}

export async function updateCategoryDefectReportAction(input: {
  id: string;
  quantities: Record<string, unknown>;
}) {
  try {
    const session = await requireAuth();
    const result = await updateCategoryDefectReport(input, actorOf(session));
    refreshAssembly();
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "category-defect-report.actions",
      operation: "updateCategoryDefectReport",
      fallback: "Unable to save the category defect report. Please try again.",
    });
  }
}

export async function cancelCategoryDefectReportAction(id: string) {
  try {
    const session = await requireAuth();
    const result = await cancelCategoryDefectReport(id, actorOf(session));
    refreshAssembly();
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "category-defect-report.actions",
      operation: "cancelCategoryDefectReport",
      fallback: "Unable to cancel the category defect report. Please try again.",
    });
  }
}

export async function changeCategoryDefectStatusAction(input: {
  id: string;
  status: SubmissionStatus;
}) {
  try {
    const session = await requireAuth();
    if (session.user.role !== UserRole.ADMIN) {
      throw new Error("You do not have permission to change this category defect report.");
    }
    const result = await changeCategoryDefectStatus(input, actorOf(session));
    refreshAssembly();
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "category-defect-report.actions",
      operation: "changeCategoryDefectStatus",
      fallback: "Unable to change the category defect report. Please try again.",
    });
  }
}

export async function loadCategoryDefectFormAction(input: {
  productionDayKey: string;
  lineKey: string | null;
  slotLabel: string;
  reportId?: string | null;
}) {
  try {
    const session = await requireAuth();
    const model = await loadCategoryDefectForm({
      productionDayKey: input.productionDayKey,
      lineKey: normalizeLineKey(input.lineKey),
      slotLabel: input.slotLabel,
      reportId: input.reportId,
      viewerId: session.user.id,
      viewerIsAdmin: session.user.role === UserRole.ADMIN,
    });
    return actionOk(model);
  } catch (error) {
    return actionFailure(error, {
      module: "category-defect-report.actions",
      operation: "loadCategoryDefectForm",
      fallback: "Unable to open this category defect report.",
    });
  }
}

export async function getCategoryDefectTableAction(input: {
  productionDayKey: string;
  lineKey: string | null;
}) {
  try {
    await requireAuth();
    const rows = await categoryDefectTable(input.productionDayKey, input.lineKey);
    return actionOk({ rows });
  } catch (error) {
    return actionFailure(error, {
      module: "category-defect-report.actions",
      operation: "getCategoryDefectTable",
      fallback: "Unable to load category defect totals.",
    });
  }
}
