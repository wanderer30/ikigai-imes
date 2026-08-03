import { UserRole } from "@prisma/client";
import {
  aggregateQuantitiesFromValues,
  getProductionDayKey,
  getProductionDayStart,
  isSubmissionForProductionDay,
} from "@mes/shared";
import { AUDIT_ACTION_LABELS } from "@/lib/constants/audit-actions";
import { db } from "@/lib/db";

export type ActivityItem = {
  id: string;
  timestamp: Date;
  userName: string;
  userRole: UserRole;
  message: string;
  submissionId?: string;
  entityHref?: string;
};

export type DailyProductionTotals = {
  plannedQty: number;
  actualQty: number;
  defectiveQty: number;
};

async function getDailyProductionTotals(
  userId?: string,
): Promise<DailyProductionTotals> {
  const productionDayKey = getProductionDayKey();
  const fetchFrom = getProductionDayStart();
  fetchFrom.setDate(fetchFrom.getDate() - 1);

  const submissions = await db.formSubmission.findMany({
    where: {
      createdAt: { gte: fetchFrom },
      ...(userId ? { createdBy: userId } : {}),
    },
    select: {
      createdAt: true,
      values: {
        select: {
          value: true,
          field: { select: { label: true } },
        },
      },
    },
  });

  let plannedQty = 0;
  let actualQty = 0;
  let defectiveQty = 0;

  for (const submission of submissions) {
    if (
      !isSubmissionForProductionDay(
        submission.values,
        submission.createdAt,
        productionDayKey,
      )
    ) {
      continue;
    }
    const totals = aggregateQuantitiesFromValues(submission.values);
    plannedQty += totals.plannedQty;
    actualQty += totals.actualQty;
    defectiveQty += totals.defectiveQty;
  }

  return { plannedQty, actualQty, defectiveQty };
}

function entityHref(entityType: string, entityId: string): string | undefined {
  switch (entityType) {
    case "FormSubmission":
      return `/records/${entityId}`;
    case "Form":
      return `/forms/${entityId}`;
    case "User":
      return "/users";
    default:
      return undefined;
  }
}

async function buildRecentActivityFromAudit(
  limit = 10,
  actorId?: string,
): Promise<ActivityItem[]> {
  const logs = await db.auditLog.findMany({
    where: actorId ? { actorId } : undefined,
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return logs.map((log) => {
    const actionLabel = AUDIT_ACTION_LABELS[log.action] ?? log.action;
    const entityPart = log.entityName ? ` — ${log.entityName}` : "";
    const href = entityHref(log.entityType, log.entityId);

    return {
      id: log.id,
      timestamp: log.createdAt,
      userName: log.actorName,
      userRole: log.actorRole as UserRole,
      message: `${actionLabel}${entityPart}`,
      submissionId: log.entityType === "FormSubmission" ? log.entityId : undefined,
      entityHref: href,
    };
  });
}

export async function getAdminDashboardStats() {
  const [dailyTotals, recentActivity] = await Promise.all([
    getDailyProductionTotals(),
    buildRecentActivityFromAudit(10),
  ]);

  return {
    ...dailyTotals,
    recentActivity,
    lastUpdated: new Date(),
  };
}

export async function getUserDashboardStats(userId: string) {
  const [dailyTotals, recentActivity] = await Promise.all([
    getDailyProductionTotals(userId),
    buildRecentActivityFromAudit(10, userId),
  ]);

  return {
    ...dailyTotals,
    recentActivity,
    lastUpdated: new Date(),
  };
}
