"use server";

import { revalidatePath } from "next/cache";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/audit.service";
import {
  addEdge,
  addProcess,
  archiveWorkflow,
  createWorkflow,
  deleteWorkflow,
  removeEdge,
  removeProcess,
  saveFlowLayout,
  saveNodePositions,
  setInitialProcess,
  updateWorkflow,
  type FlowEdgeInput,
  type FlowNodeInput,
} from "@/lib/services/workflow.service";
import { requireAdmin } from "@/lib/session";

export async function createWorkflowAction(data: {
  name: string;
  description?: string;
}) {
  const session = await requireAdmin();
  try {
    const workflow = await createWorkflow(data, session.user.id);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.WORKFLOW_CREATED,
      entityType: "Workflow",
      entityId: workflow.id,
      entityName: workflow.name,
      ...actor,
    });
    revalidatePath("/workflows");
    return { success: true, data: workflow };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create workflow",
    };
  }
}

export async function updateWorkflowAction(
  workflowId: string,
  data: { name?: string; description?: string; status?: string },
) {
  const session = await requireAdmin();
  try {
    const workflow = await updateWorkflow(workflowId, data);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.WORKFLOW_UPDATED,
      entityType: "Workflow",
      entityId: workflow.id,
      entityName: workflow.name,
      ...actor,
      details: data,
    });
    revalidatePath("/workflows");
    revalidatePath(`/workflows/${workflowId}`);
    revalidatePath(`/workflows/${workflowId}/settings`);
    return { success: true, data: workflow };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update workflow",
    };
  }
}

export async function archiveWorkflowAction(workflowId: string) {
  const session = await requireAdmin();
  try {
    const workflow = await archiveWorkflow(workflowId);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.WORKFLOW_ARCHIVED,
      entityType: "Workflow",
      entityId: workflow.id,
      entityName: workflow.name,
      ...actor,
    });
    revalidatePath("/workflows");
    revalidatePath("/run");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to archive workflow",
    };
  }
}

export async function deleteWorkflowAction(workflowId: string) {
  const session = await requireAdmin();
  try {
    const workflow = await db.workflow.findUnique({ where: { id: workflowId } });
    if (!workflow) throw new Error("Workflow not found");
    await deleteWorkflow(workflowId);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.WORKFLOW_UPDATED,
      entityType: "Workflow",
      entityId: workflowId,
      entityName: workflow.name,
      ...actor,
      details: { deleted: true },
    });
    revalidatePath("/workflows");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete workflow",
    };
  }
}

export async function addProcessAction(
  workflowId: string,
  formId: string,
  positionX: number,
  positionY: number,
) {
  await requireAdmin();
  try {
    const process = await addProcess(workflowId, formId, positionX, positionY);
    revalidatePath(`/workflows/${workflowId}`);
    return { success: true, data: process };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to add process",
    };
  }
}

export async function removeProcessAction(workflowId: string, processId: string) {
  await requireAdmin();
  try {
    await removeProcess(processId);
    revalidatePath(`/workflows/${workflowId}`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to remove process",
    };
  }
}

export async function setInitialProcessAction(
  workflowId: string,
  processId: string,
) {
  await requireAdmin();
  try {
    await setInitialProcess(workflowId, processId);
    revalidatePath(`/workflows/${workflowId}`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to set initial step",
    };
  }
}

export async function saveFlowLayoutAction(
  workflowId: string,
  nodes: FlowNodeInput[],
  edges: FlowEdgeInput[],
) {
  await requireAdmin();
  try {
    await saveFlowLayout(workflowId, nodes, edges);
    revalidatePath(`/workflows/${workflowId}`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to save flow",
    };
  }
}

export async function saveNodePositionsAction(
  workflowId: string,
  nodes: FlowNodeInput[],
) {
  await requireAdmin();
  try {
    await saveNodePositions(workflowId, nodes);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to save positions",
    };
  }
}

export async function addEdgeAction(
  workflowId: string,
  sourceId: string,
  targetId: string,
) {
  await requireAdmin();
  try {
    const edge = await addEdge(workflowId, sourceId, targetId);
    revalidatePath(`/workflows/${workflowId}`);
    return { success: true, data: edge };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to connect processes",
    };
  }
}

export async function removeEdgeAction(workflowId: string, edgeId: string) {
  await requireAdmin();
  try {
    await removeEdge(edgeId);
    revalidatePath(`/workflows/${workflowId}`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to remove connection",
    };
  }
}
