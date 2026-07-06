"use server";

import { revalidatePath } from "next/cache";
import { SubmissionStatus } from "@prisma/client";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/audit.service";
import {
  completeProcessInstance,
  getProcessInstanceForFill,
  startCase,
} from "@/lib/services/case.service";
import { createSubmission } from "@/lib/services/submission.service";
import type { CreateSubmissionInput } from "@/lib/validation/submission.schema";
import { requireAuth } from "@/lib/session";

export async function startCaseAction(workflowId: string, name?: string) {
  const session = await requireAuth();
  try {
    const newCase = await startCase(workflowId, session.user.id, name);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.CASE_STARTED,
      entityType: "Case",
      entityId: newCase.id,
      entityName: newCase.name ?? undefined,
      ...actor,
      details: { workflowId },
    });
    revalidatePath("/run");
    revalidatePath(`/run/${workflowId}`);
    return { success: true, data: newCase };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to start case",
    };
  }
}

export async function submitWorkflowProcessAction(
  caseId: string,
  processId: string,
  input: CreateSubmissionInput,
) {
  const session = await requireAuth();
  try {
    const instance = await getProcessInstanceForFill(
      caseId,
      processId,
      session.user.id,
      session.user.role,
    );

    const submission = await createSubmission(input, session.user.id);

    await db.formSubmission.update({
      where: { id: submission.id },
      data: { status: SubmissionStatus.DONE, updatedAt: new Date() },
    });

    const completed = await completeProcessInstance(instance.id, submission.id);
    const actor = getActorFromSession(session);

    await logEvent({
      action: AuditAction.PROCESS_COMPLETED,
      entityType: "ProcessInstance",
      entityId: instance.id,
      entityName: instance.process.name,
      ...actor,
      details: { caseId, processId, submissionId: submission.id },
    });

    if (completed.case.status === "COMPLETED") {
      await logEvent({
        action: AuditAction.CASE_COMPLETED,
        entityType: "Case",
        entityId: caseId,
        entityName: instance.case.workflow.name,
        ...actor,
      });
    }

    revalidatePath(`/run/${instance.case.workflowId}/cases/${caseId}`);
    revalidatePath("/run");
    revalidatePath("/records");
    revalidatePath("/dashboard");

    return { success: true, data: { submissionId: submission.id } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to submit process",
    };
  }
}
