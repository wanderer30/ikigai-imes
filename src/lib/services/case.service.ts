import { SubmissionStatus, UserRole } from "@prisma/client";
import { db } from "@/lib/db";

export async function getActiveWorkflows() {
  return db.workflow.findMany({
    where: { status: "ACTIVE" },
    orderBy: { name: "asc" },
    include: {
      _count: { select: { processes: true } },
      cases: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true },
      },
    },
  });
}

export async function startCase(
  workflowId: string,
  userId: string,
  name?: string,
) {
  const workflow = await db.workflow.findUnique({
    where: { id: workflowId, status: "ACTIVE" },
    include: { processes: true },
  });

  if (!workflow) throw new Error("Workflow not found");
  if (workflow.processes.length === 0) {
    throw new Error("This workflow has no processes configured");
  }

  const caseName =
    name?.trim() ||
    `${workflow.name} — ${new Date().toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })}`;

  return db.$transaction(async (tx) => {
    const newCase = await tx.case.create({
      data: {
        workflowId,
        name: caseName,
        startedBy: userId,
      },
    });

    await tx.processInstance.createMany({
      data: workflow.processes.map((p) => ({
        caseId: newCase.id,
        processId: p.id,
        status: "PENDING",
      })),
    });

    return newCase;
  });
}

export async function getCasesForWorkflow(
  workflowId: string,
  userId: string,
  role: UserRole,
) {
  return db.case.findMany({
    where: {
      workflowId,
      ...(role === UserRole.STANDARD_USER ? { startedBy: userId } : {}),
    },
    orderBy: { updatedAt: "desc" },
    include: {
      starter: { select: { fullName: true } },
      _count: { select: { instances: true } },
    },
  });
}

export async function getCaseDetail(
  caseId: string,
  userId: string,
  role: UserRole,
) {
  const caseRecord = await db.case.findUnique({
    where: { id: caseId },
    include: {
      workflow: {
        include: {
          processes: {
            orderBy: { order: "asc" },
            include: {
              form: { select: { id: true, name: true } },
              incoming: { select: { sourceId: true } },
              outgoing: { select: { targetId: true } },
            },
          },
        },
      },
      starter: { select: { fullName: true } },
      instances: {
        include: {
          process: {
            include: {
              form: { select: { id: true, name: true } },
              incoming: { select: { sourceId: true } },
            },
          },
          submission: { select: { id: true, status: true } },
        },
      },
    },
  });

  if (!caseRecord) return null;
  if (
    role === UserRole.STANDARD_USER &&
    caseRecord.startedBy !== userId
  ) {
    throw new Error("You do not have permission to view this case");
  }

  const instanceMap = new Map(
    caseRecord.instances.map((i) => [i.processId, i]),
  );

  const steps = caseRecord.workflow.processes.map((process) => {
    const instance = instanceMap.get(process.id);
    const unlocked = isProcessUnlocked(
      process.id,
      caseRecord.workflow.processes,
      caseRecord.instances,
    );

    return {
      processId: process.id,
      processName: process.name,
      formId: process.form.id,
      formName: process.form.name,
      order: process.order,
      isInitial: process.isInitial,
      instanceId: instance?.id ?? null,
      instanceStatus: instance?.status ?? "PENDING",
      submissionId: instance?.submissionId ?? null,
      submissionStatus: instance?.submission?.status ?? null,
      unlocked,
      isCurrent:
        unlocked &&
        instance?.status !== "DONE" &&
        instance?.submission?.status !== SubmissionStatus.DONE,
    };
  });

  return { ...caseRecord, steps };
}

function isProcessUnlocked(
  processId: string,
  processes: { id: string; incoming: { sourceId: string }[] }[],
  instances: {
    processId: string;
    status: string;
    submission: { status: SubmissionStatus } | null;
  }[],
): boolean {
  const process = processes.find((p) => p.id === processId);
  if (!process) return false;

  if (process.incoming.length === 0) return true;

  return process.incoming.every((edge) => {
    const parentInstance = instances.find((i) => i.processId === edge.sourceId);
    return (
      parentInstance?.status === "DONE" &&
      parentInstance.submission?.status === SubmissionStatus.DONE
    );
  });
}

export async function assertProcessUnlocked(
  caseId: string,
  processId: string,
  userId: string,
  role: UserRole,
) {
  const detail = await getCaseDetail(caseId, userId, role);
  if (!detail) throw new Error("Case not found");

  const step = detail.steps.find((s) => s.processId === processId);
  if (!step) throw new Error("Process not found in this case");
  if (!step.unlocked) {
    throw new Error("Complete previous steps before filling this form");
  }
  if (
    step.instanceStatus === "DONE" &&
    step.submissionStatus === SubmissionStatus.DONE
  ) {
    throw new Error("This step is already completed");
  }

  return detail;
}

export async function completeProcessInstance(
  instanceId: string,
  submissionId: string,
) {
  const existing = await db.processInstance.findUnique({
    where: { id: instanceId },
    select: { caseId: true },
  });
  if (!existing) throw new Error("Process instance not found");

  await db.processInstance.update({
    where: { id: instanceId },
    data: {
      submissionId,
      status: "DONE",
      updatedAt: new Date(),
    },
  });

  const pendingCount = await db.processInstance.count({
    where: { caseId: existing.caseId, status: { not: "DONE" } },
  });

  if (pendingCount === 0) {
    await db.case.update({
      where: { id: existing.caseId },
      data: { status: "COMPLETED", updatedAt: new Date() },
    });
  } else {
    await db.case.update({
      where: { id: existing.caseId },
      data: { updatedAt: new Date() },
    });
  }

  return db.processInstance.findUniqueOrThrow({
    where: { id: instanceId },
    include: { case: true },
  });
}

export async function getProcessInstanceForFill(
  caseId: string,
  processId: string,
  userId: string,
  role: UserRole,
) {
  await assertProcessUnlocked(caseId, processId, userId, role);

  const instance = await db.processInstance.findUnique({
    where: { caseId_processId: { caseId, processId } },
    include: {
      process: {
        include: {
          form: true,
        },
      },
      case: {
        include: { workflow: { select: { id: true, name: true } } },
      },
    },
  });

  if (!instance) throw new Error("Process instance not found");
  return instance;
}
