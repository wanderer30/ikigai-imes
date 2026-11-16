"use server";

import { revalidatePath } from "next/cache";
import { getProductionDayKey } from "@mes/shared";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { normalizeLineKey } from "@/lib/assembly/shared-records";
import { toStandardAssemblyLineKey } from "@/lib/assembly/standard-assembly-lines";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { ensureActiveManagementBoard } from "@/lib/services/active-management-board.service";
import {
  findSharedPcrForDayAndLine,
  getStandardAvailableLines,
} from "@/lib/services/assembly-shared-records.service";
import { logEvent } from "@/lib/services/audit.service";
import { getPcrLinePrefill } from "@/lib/services/pcr-assembly-prefill.service";
import {
  getDlrV2Context,
  isReportOwnedBoard,
} from "@/lib/services/pmb-defect-projection.service";
import { createSharedPcrSubmission } from "@/lib/services/submission.service";
import { requireAuth } from "@/lib/session";
import type { CreateSubmissionInput } from "@/lib/validation/submission.schema";

export async function listAvailableLinesAction() {
  try {
    await requireAuth();
    return actionOk(await getStandardAvailableLines(getProductionDayKey()));
  } catch (error) {
    return actionFailure(error, {
      module: "assembly-companion.actions",
      operation: "listAvailableLines",
      fallback: "Unable to load production lines.",
    });
  }
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Read-only PCR shift totals for one line's canonical PMB (never creates a board). */
export async function getPcrLinePrefillAction(lineKey: string | null, productionDayKey?: string) {
  try {
    await requireAuth();
    const day =
      productionDayKey && DAY_KEY_RE.test(productionDayKey)
        ? productionDayKey
        : getProductionDayKey();
    return actionOk(await getPcrLinePrefill(normalizeLineKey(lineKey), day));
  } catch (error) {
    return actionFailure(error, {
      module: "assembly-companion.actions",
      operation: "getPcrLinePrefill",
      fallback: "Unable to load PMB totals for that line.",
    });
  }
}

/** One PCR per (production day, assembly line): returns "exists" when that line already has one. */
export async function submitPcrAssemblyAction(input: {
  submission: CreateSubmissionInput;
  /** Required: Assembly Line 1, 2, or 3 (short key). */
  sourceLineKey?: string | null;
}) {
  try {
    const session = await requireAuth();
    const lineKey =
      input.sourceLineKey === undefined
        ? undefined
        : (toStandardAssemblyLineKey(input.sourceLineKey) ??
          normalizeLineKey(input.sourceLineKey));
    const result = await createSharedPcrSubmission(input.submission, session.user.id, lineKey);
    if (result.status === "created") {
      await logEvent({
        action: AuditAction.SUBMISSION_CREATED,
        entityType: "Submission",
        entityId: result.submissionId,
        entityName: PCR_ASSEMBLY_FORM_NAME,
        ...getActorFromSession(session),
        details: { sourceLineKey: lineKey },
      });
      revalidatePath("/forms");
      revalidatePath("/records");
      revalidatePath("/dashboard");
    }
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "assembly-companion.actions",
      operation: "submitPcrAssembly",
      fallback: "Unable to save the record. Please try again.",
    });
  }
}

/** Shared PCR for today's production day and the chosen standard assembly line. */
export async function getSharedPcrForLineAction(lineKey: string | null | undefined) {
  try {
    await requireAuth();
    const standard = toStandardAssemblyLineKey(lineKey);
    if (!standard) {
      return actionOk(null);
    }
    return actionOk(
      await findSharedPcrForDayAndLine(getProductionDayKey(), standard, undefined, {
        throwOnAmbiguous: true,
      }),
    );
  } catch (error) {
    return actionFailure(error, {
      module: "assembly-companion.actions",
      operation: "getSharedPcrForLine",
      fallback: "Unable to load the Production Control Record for that line.",
    });
  }
}

/** @deprecated Prefer {@link getSharedPcrForLineAction}. */
export async function getTodaySharedPcrAction() {
  return getSharedPcrForLineAction("1");
}

export type ManagementBoardForLine = {
  submissionId: string;
  status: string;
  updatedAt: string;
  productionDayKey: string;
  lineKey: string | null;
  defectsDerived: boolean;
  valuesByLabel: Record<string, string>;
};

/** Open the shared PMB for (today, standard line 1|2|3); creates it once if missing. */
export async function getManagementBoardForLineAction(lineKey: string | null) {
  try {
    const session = await requireAuth();
    const standard = toStandardAssemblyLineKey(lineKey);
    if (!standard) {
      throw new Error("Select Assembly Line 1, 2, or 3.");
    }
    const [board, context] = await Promise.all([
      ensureActiveManagementBoard(session.user.id, { lineCode: standard }),
      getDlrV2Context(),
    ]);
    const valuesByLabel: Record<string, string> = {};
    for (const row of board.values) valuesByLabel[row.field.label] = row.value ?? "";
    const savedKey =
      toStandardAssemblyLineKey(board.productionLineKey) ??
      normalizeLineKey(board.productionLineKey) ??
      standard;
    const result: ManagementBoardForLine = {
      submissionId: board.id,
      status: board.status,
      updatedAt: board.updatedAt.toISOString(),
      productionDayKey: board.productionDayKey,
      lineKey: savedKey,
      defectsDerived: isReportOwnedBoard(board, context),
      valuesByLabel,
    };
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "assembly-companion.actions",
      operation: "getManagementBoardForLine",
      fallback: "Unable to open the Production Management Board.",
    });
  }
}
