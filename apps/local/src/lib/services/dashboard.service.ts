import { LifecycleStatus, UserRole } from "@prisma/client";
import {
  aggregateQuantitiesFromValues,
  getProductionDayKey,
  getProductionDayStart,
  isSubmissionForProductionDay,
} from "@mes/shared";
import { AuditAction, AUDIT_ACTION_LABELS } from "@/lib/constants/audit-actions";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import {
  buildProductionOutputSeries,
  type ProductionOutputPoint,
} from "@/lib/dashboard/production-output-series";
import { db } from "@/lib/db";

/** Consider device "Receiving Data" if a successful count arrived within this window. */
const RECEIVING_DATA_MS = 15 * 60 * 1000;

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

export type ProductionCounterStatusKind =
  | "receiving"
  | "stale"
  | "none";

export type ProductionCounterItem = {
  id: string;
  deviceCode: string;
  name: string;
  lineCode: string | null;
  lastSeenAt: Date | null;
  statusKind: ProductionCounterStatusKind;
  /** Today's ACTIVE Management Board Actual Qty for the device owner (0 if none). */
  actualQty: number;
};

export type CounterActivityItem = {
  id: string;
  timestamp: Date;
  deviceCode: string;
  deviceName: string;
  acceptedQuantity: number;
  slotLabel: string;
  submissionId: string;
};

export type { ProductionOutputPoint };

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
      NOT: { lifecycleStatus: LifecycleStatus.ARCHIVED },
    },
    select: {
      createdAt: true,
      lifecycleStatus: true,
      productionDayKey: true,
      values: {
        select: {
          value: true,
          field: { select: { label: true } },
        },
      },
      formVersion: {
        select: { form: { select: { name: true } } },
      },
    },
  });

  let plannedQty = 0;
  let actualQty = 0;
  let defectiveQty = 0;

  for (const submission of submissions) {
    const isMgmtBoard =
      submission.formVersion.form.name === MANAGEMENT_BOARD_FORM_NAME;
    // For Management Board prefer productionDayKey / ACTIVE; skip archived (already filtered).
    if (isMgmtBoard) {
      if (
        submission.productionDayKey &&
        submission.productionDayKey !== productionDayKey
      ) {
        continue;
      }
      if (
        !submission.productionDayKey &&
        !isSubmissionForProductionDay(
          submission.values,
          submission.createdAt,
          productionDayKey,
        )
      ) {
        continue;
      }
    } else if (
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

/**
 * Actual Qty for today's ACTIVE Management Board(s) owned by a specific user.
 * Sum of the same `{slot} — Actual Quantity` values as the Plan vs Actual chart.
 */
async function getOwnerActiveBoardActualQty(ownerUserId: string): Promise<number> {
  const series = await getProductionOutputSeries(ownerUserId);
  return series.reduce((sum, point) => sum + point.actualQty, 0);
}

async function getTodayActiveManagementBoardRows(userId?: string) {
  const fetchFrom = getProductionDayStart();
  fetchFrom.setDate(fetchFrom.getDate() - 1);

  return db.formSubmission.findMany({
    where: {
      createdAt: { gte: fetchFrom },
      ...(userId ? { createdBy: userId } : {}),
      NOT: { lifecycleStatus: LifecycleStatus.ARCHIVED },
      formVersion: { form: { name: MANAGEMENT_BOARD_FORM_NAME } },
    },
    select: {
      createdAt: true,
      productionDayKey: true,
      lifecycleStatus: true,
      values: {
        select: {
          value: true,
          field: { select: { label: true } },
        },
      },
    },
  });
}

/**
 * Per-slot Plan Quantity (line) and Actual Quantity (bars) for today's
 * ACTIVE Management Board(s). Same Actual fields as Production Counters.
 */
async function getProductionOutputSeries(
  userId?: string,
): Promise<ProductionOutputPoint[]> {
  const productionDayKey = getProductionDayKey();
  const boards = await getTodayActiveManagementBoardRows(userId);
  return buildProductionOutputSeries(boards, productionDayKey);
}

function counterStatusKind(lastSeenAt: Date | null, now: Date): ProductionCounterStatusKind {
  if (!lastSeenAt) return "none";
  const age = now.getTime() - lastSeenAt.getTime();
  if (age >= 0 && age <= RECEIVING_DATA_MS) return "receiving";
  return "stale";
}

async function getProductionCounters(
  ownerUserId?: string,
): Promise<ProductionCounterItem[]> {
  const now = new Date();
  const devices = await db.device.findMany({
    where: {
      isActive: true,
      ...(ownerUserId ? { ownerUserId } : {}),
    },
    orderBy: [{ lastSeenAt: "desc" }, { deviceCode: "asc" }],
    select: {
      id: true,
      deviceCode: true,
      name: true,
      lineCode: true,
      lastSeenAt: true,
      ownerUserId: true,
    },
  });

  const ownerIds = [...new Set(devices.map((d) => d.ownerUserId))];
  const actualByOwner = new Map<string, number>();
  await Promise.all(
    ownerIds.map(async (id) => {
      actualByOwner.set(id, await getOwnerActiveBoardActualQty(id));
    }),
  );

  return devices.map((device) => ({
    id: device.id,
    deviceCode: device.deviceCode,
    name: device.name,
    lineCode: device.lineCode,
    lastSeenAt: device.lastSeenAt,
    statusKind: counterStatusKind(device.lastSeenAt, now),
    actualQty: actualByOwner.get(device.ownerUserId) ?? 0,
  }));
}

async function getCounterActivity(
  limit = 10,
  ownerUserId?: string,
): Promise<CounterActivityItem[]> {
  const events = await db.productionCountEvent.findMany({
    where: ownerUserId
      ? { device: { ownerUserId } }
      : undefined,
    orderBy: { occurredAt: "desc" },
    take: limit,
    select: {
      id: true,
      occurredAt: true,
      acceptedQuantity: true,
      slotLabel: true,
      submissionId: true,
      device: { select: { deviceCode: true, name: true } },
    },
  });

  return events.map((event) => ({
    id: event.id,
    timestamp: event.occurredAt,
    deviceCode: event.device.deviceCode,
    deviceName: event.device.name,
    acceptedQuantity: event.acceptedQuantity,
    slotLabel: event.slotLabel,
    submissionId: event.submissionId,
  }));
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

const FORM_ACTIVITY_EXCLUDED = [
  AuditAction.DEVICE_PRODUCTION_COUNT,
  AuditAction.USER_LOGIN,
  AuditAction.USER_LOGOUT,
] as const;

async function buildFormActivityFromAudit(
  limit = 10,
  actorId?: string,
): Promise<ActivityItem[]> {
  const logs = await db.auditLog.findMany({
    where: {
      action: { notIn: [...FORM_ACTIVITY_EXCLUDED] },
      ...(actorId ? { actorId } : {}),
    },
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
  const [dailyTotals, productionCounters, productionOutputSeries, counterActivity, formActivity] =
    await Promise.all([
      getDailyProductionTotals(),
      getProductionCounters(),
      getProductionOutputSeries(),
      getCounterActivity(10),
      buildFormActivityFromAudit(10),
    ]);

  return {
    ...dailyTotals,
    productionCounters,
    productionOutputSeries,
    counterActivity,
    formActivity,
    lastUpdated: new Date(),
  };
}

export async function getUserDashboardStats(userId: string) {
  const [dailyTotals, productionCounters, productionOutputSeries, counterActivity, formActivity] =
    await Promise.all([
      getDailyProductionTotals(userId),
      getProductionCounters(userId),
      getProductionOutputSeries(userId),
      getCounterActivity(10, userId),
      buildFormActivityFromAudit(10, userId),
    ]);

  return {
    ...dailyTotals,
    productionCounters,
    productionOutputSeries,
    counterActivity,
    formActivity,
    lastUpdated: new Date(),
  };
}

export type DashboardStats = Awaited<ReturnType<typeof getAdminDashboardStats>>;
