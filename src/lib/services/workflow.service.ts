import { FormStatus } from "@prisma/client";
import { db } from "@/lib/db";

export type FlowNodeInput = {
  id: string;
  positionX: number;
  positionY: number;
  isInitial?: boolean;
};

export type FlowEdgeInput = {
  sourceId: string;
  targetId: string;
};

function buildAdjacency(edges: FlowEdgeInput[]): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adj.get(edge.sourceId) ?? [];
    list.push(edge.targetId);
    adj.set(edge.sourceId, list);
    if (!adj.has(edge.targetId)) adj.set(edge.targetId, []);
  }
  return adj;
}

function hasCycleInGraph(adj: Map<string, string[]>): boolean {
  const visited = new Set<string>();
  const stack = new Set<string>();

  function dfs(node: string): boolean {
    if (stack.has(node)) return true;
    if (visited.has(node)) return false;
    visited.add(node);
    stack.add(node);
    for (const next of adj.get(node) ?? []) {
      if (dfs(next)) return true;
    }
    stack.delete(node);
    return false;
  }

  for (const node of adj.keys()) {
    if (!visited.has(node) && dfs(node)) return true;
  }
  return false;
}

export function wouldCreateCycle(
  edges: FlowEdgeInput[],
  newSource: string,
  newTarget: string,
): boolean {
  if (newSource === newTarget) return true;
  const adj = buildAdjacency([
    ...edges,
    { sourceId: newSource, targetId: newTarget },
  ]);
  return hasCycleInGraph(adj);
}

export function hasCycleInEdges(edges: FlowEdgeInput[]): boolean {
  return hasCycleInGraph(buildAdjacency(edges));
}

export async function getWorkflows() {
  return db.workflow.findMany({
    orderBy: { updatedAt: "desc" },
    include: {
      creator: { select: { fullName: true } },
      _count: { select: { processes: true, cases: true } },
    },
  });
}

export async function getWorkflowWithProcesses(workflowId: string) {
  const workflow = await db.workflow.findUnique({
    where: { id: workflowId },
    include: {
      creator: { select: { fullName: true } },
      processes: {
        orderBy: { order: "asc" },
        include: {
          form: {
            select: {
              id: true,
              name: true,
              status: true,
              versions: {
                where: { publishedAt: { not: null } },
                orderBy: { versionNumber: "desc" },
                take: 1,
                include: { _count: { select: { fields: true } } },
              },
            },
          },
          incoming: true,
          outgoing: true,
        },
      },
    },
  });

  if (!workflow) return null;

  const edges = await db.processEdge.findMany({
    where: { workflowId },
  });

  return { ...workflow, edges };
}

export async function createWorkflow(
  data: { name: string; description?: string },
  userId: string,
) {
  return db.workflow.create({
    data: {
      name: data.name,
      description: data.description ?? null,
      createdBy: userId,
    },
  });
}

export async function updateWorkflow(
  workflowId: string,
  data: { name?: string; description?: string; status?: string },
) {
  return db.workflow.update({
    where: { id: workflowId },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
      updatedAt: new Date(),
    },
  });
}

export async function listPublishedFormsForPalette() {
  const forms = await db.form.findMany({
    where: { status: FormStatus.PUBLISHED },
    orderBy: { name: "asc" },
    include: {
      versions: {
        where: { publishedAt: { not: null } },
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: { _count: { select: { fields: true } } },
      },
    },
  });

  return forms
    .filter((f) => f.versions.length > 0)
    .map((f) => ({
      id: f.id,
      name: f.name,
      fieldCount: f.versions[0]._count.fields,
    }));
}

export async function addProcess(
  workflowId: string,
  formId: string,
  positionX: number,
  positionY: number,
) {
  const form = await db.form.findUnique({
    where: { id: formId, status: FormStatus.PUBLISHED },
  });
  if (!form) {
    throw new Error("Only published forms can be added to a workflow");
  }

  const count = await db.process.count({ where: { workflowId } });

  return db.process.create({
    data: {
      workflowId,
      formId,
      name: form.name,
      order: count + 1,
      positionX,
      positionY,
      isInitial: count === 0,
    },
    include: {
      form: { select: { name: true } },
    },
  });
}

export async function removeProcess(processId: string) {
  await db.process.delete({ where: { id: processId } });
}

export async function setInitialProcess(workflowId: string, processId: string) {
  await db.$transaction([
    db.process.updateMany({
      where: { workflowId },
      data: { isInitial: false },
    }),
    db.process.update({
      where: { id: processId },
      data: { isInitial: true },
    }),
  ]);
}

export async function saveFlowLayout(
  workflowId: string,
  nodes: FlowNodeInput[],
  edges: FlowEdgeInput[],
) {
  if (hasCycleInEdges(edges)) {
    throw new Error("Cannot create a loop in the process flow");
  }

  await db.$transaction(async (tx) => {
    await tx.processEdge.deleteMany({ where: { workflowId } });

    for (const node of nodes) {
      await tx.process.update({
        where: { id: node.id },
        data: {
          positionX: node.positionX,
          positionY: node.positionY,
          ...(node.isInitial !== undefined ? { isInitial: node.isInitial } : {}),
        },
      });
    }

    if (edges.length > 0) {
      await tx.processEdge.createMany({
        data: edges.map((e) => ({
          workflowId,
          sourceId: e.sourceId,
          targetId: e.targetId,
        })),
      });
    }
  });
}

export async function saveNodePositions(
  workflowId: string,
  nodes: FlowNodeInput[],
) {
  await db.$transaction(
    nodes.map((node) =>
      db.process.update({
        where: { id: node.id, workflowId },
        data: { positionX: node.positionX, positionY: node.positionY },
      }),
    ),
  );
}

export async function addEdge(
  workflowId: string,
  sourceId: string,
  targetId: string,
) {
  const existing = await db.processEdge.findMany({ where: { workflowId } });
  const edgeList = existing.map((e) => ({
    sourceId: e.sourceId,
    targetId: e.targetId,
  }));

  if (wouldCreateCycle(edgeList, sourceId, targetId)) {
    throw new Error("Cannot create a loop in the process flow");
  }

  return db.processEdge.create({
    data: { workflowId, sourceId, targetId },
  });
}

export async function removeEdge(edgeId: string) {
  await db.processEdge.delete({ where: { id: edgeId } });
}

export async function archiveWorkflow(workflowId: string) {
  return db.workflow.update({
    where: { id: workflowId },
    data: { status: "ARCHIVED", updatedAt: new Date() },
  });
}

export async function deleteWorkflow(workflowId: string) {
  const caseCount = await db.case.count({ where: { workflowId } });
  if (caseCount > 0) {
    throw new Error("Cannot delete a workflow that has cases. Archive it instead.");
  }
  await db.workflow.delete({ where: { id: workflowId } });
}
