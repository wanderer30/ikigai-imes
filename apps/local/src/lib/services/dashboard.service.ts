import { LifecycleStatus, UserRole } from "@prisma/client";
import {
  aggregateQuantitiesFromValues,
  getProductionDayKey,
  getProductionDayStart,
  isSubmissionForProductionDay,
} from "@mes/shared";
import {
  normalizeLineKey,
  selectCanonicalBoardsByLine,
} from "@/lib/assembly/shared-records";
import { AuditAction, AUDIT_ACTION_LABELS } from "@/lib/constants/audit-actions";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import {
  DASHBOARD_QUANTITY_EXCLUDED_FORM_NAMES,
  SHARED_ASSEMBLY_FORM_NAMES,
} from "@/lib/constants/shared-assembly-forms";
import {
  ASSEMBLY_BOARD_VALUE_LABELS,
  assemblyBoardDayKeys,
  buildAssemblyBoardLayout,
  type AssemblyBoardLayout,
} from "@/lib/dashboard/assembly-board-layout";
import {
  addBoardValuesToSeries,
  buildProductionOutputSeries,
  emptyProductionOutputSeries,
  isActiveBoardForProductionDay,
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
  /** Actual Qty on today's shared ACTIVE Management Board for the device's line (0 if none). */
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
      ...(userId ? { OR: ownOrSharedAssembly(userId) } : {}),
      NOT: { lifecycleStatus: LifecycleStatus.ARCHIVED },
      formVersion: { form: { name: { notIn: [...DASHBOARD_QUANTITY_EXCLUDED_FORM_NAMES] } } },
    },
    select: {
      id: true,
      createdAt: true,
      updatedAt: true,
      lifecycleStatus: true,
      productionDayKey: true,
      productionLineKey: true,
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

  // Management Board: one shared canonical board per line (assembly defects come only from PMB cells).
  const canonicalBoardIds = new Set(
    selectCanonicalBoardsByLine(
      submissions.filter((s) => s.formVersion.form.name === MANAGEMENT_BOARD_FORM_NAME),
      productionDayKey,
    ).map((board) => board.id),
  );

  for (const submission of submissions) {
    const isMgmtBoard =
      submission.formVersion.form.name === MANAGEMENT_BOARD_FORM_NAME;
    if (isMgmtBoard) {
      if (!canonicalBoardIds.has(submission.id)) continue;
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

/** Own records plus shared Assembly records (PMB, PCR, DLR) regardless of creator. */
function ownOrSharedAssembly(userId: string) {
  return [
    { createdBy: userId },
    { formVersion: { form: { name: { in: [...SHARED_ASSEMBLY_FORM_NAMES] } } } },
  ];
}

/** Today's shared ACTIVE Management Boards, one canonical board per line. */
async function getTodayCanonicalActiveBoards() {
  const productionDayKey = getProductionDayKey();
  const fetchFrom = getProductionDayStart();
  fetchFrom.setDate(fetchFrom.getDate() - 1);

  const rows = await db.formSubmission.findMany({
    where: {
      createdAt: { gte: fetchFrom },
      NOT: { lifecycleStatus: LifecycleStatus.ARCHIVED },
      formVersion: { form: { name: MANAGEMENT_BOARD_FORM_NAME } },
    },
    select: {
      id: true,
      createdAt: true,
      updatedAt: true,
      productionDayKey: true,
      productionLineKey: true,
      lifecycleStatus: true,
      values: {
        select: {
          value: true,
          field: { select: { label: true } },
        },
      },
    },
  });

  return selectCanonicalBoardsByLine(
    rows.filter((row) => isActiveBoardForProductionDay(row, productionDayKey)),
    productionDayKey,
  );
}

/**
 * Per-slot Plan Quantity (line) and Actual Quantity (bars) for today's shared
 * ACTIVE Management Boards (one per line). Same Actual fields as Production Counters.
 */
async function getProductionOutputSeries(): Promise<ProductionOutputPoint[]> {
  const productionDayKey = getProductionDayKey();
  const boards = await getTodayCanonicalActiveBoards();
  return buildProductionOutputSeries(boards, productionDayKey);
}

/**
 * Assembly board read model: shared canonical Management Board per line for
 * each production day of the current week, Monday–Sunday (ACTIVE or ARCHIVED),
 * so today's boards are always loaded, including on a Sunday.
 */
async function getAssemblyBoard(): Promise<AssemblyBoardLayout> {
  const now = new Date();
  const weekKeys = assemblyBoardDayKeys(getProductionDayKey(now));
  const [y, m, d] = weekKeys[0]!.split("-").map(Number);
  // Legacy rows (no productionDayKey) are matched by Date/createdAt; one day of slack before Monday 06:00 Manila.
  const legacyFrom = new Date(Date.UTC(y!, m! - 1, d!) - 26 * 60 * 60 * 1000);

  const [rows, devices] = await Promise.all([
    db.formSubmission.findMany({
      where: {
        formVersion: { form: { name: MANAGEMENT_BOARD_FORM_NAME } },
        OR: [
          { productionDayKey: { in: weekKeys } },
          { productionDayKey: null, createdAt: { gte: legacyFrom } },
        ],
      },
      select: {
        id: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        productionDayKey: true,
        productionLineKey: true,
        lifecycleStatus: true,
        values: {
          where: { field: { label: { in: ASSEMBLY_BOARD_VALUE_LABELS } } },
          select: {
            value: true,
            field: { select: { label: true } },
          },
        },
      },
    }),
    // Line codes only, the same visibility as the Assembly line list.
    db.device.findMany({
      where: { isActive: true, lineCode: { not: null } },
      select: { lineCode: true },
    }),
  ]);

  return buildAssemblyBoardLayout(rows, now, {
    deviceLineKeys: devices.map((device) => device.lineCode),
  });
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

  const actualByLine = new Map<string, number>();
  if (devices.length > 0) {
    for (const board of await getTodayCanonicalActiveBoards()) {
      const series = emptyProductionOutputSeries();
      addBoardValuesToSeries(series, board.values);
      actualByLine.set(
        normalizeLineKey(board.productionLineKey) ?? "",
        series.reduce((sum, point) => sum + point.actualQty, 0),
      );
    }
  }

  return devices.map((device) => ({
    id: device.id,
    deviceCode: device.deviceCode,
    name: device.name,
    lineCode: device.lineCode,
    lastSeenAt: device.lastSeenAt,
    statusKind: counterStatusKind(device.lastSeenAt, now),
    actualQty: actualByLine.get(normalizeLineKey(device.lineCode) ?? "") ?? 0,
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
  const [
    dailyTotals,
    productionCounters,
    productionOutputSeries,
    counterActivity,
    formActivity,
    assemblyBoard,
  ] = await Promise.all([
    getDailyProductionTotals(),
    getProductionCounters(),
    getProductionOutputSeries(),
    getCounterActivity(10),
    buildFormActivityFromAudit(10),
    getAssemblyBoard(),
  ]);

  return {
    ...dailyTotals,
    productionCounters,
    productionOutputSeries,
    counterActivity,
    formActivity,
    assemblyBoard,
    lastUpdated: new Date(),
  };
}

export async function getUserDashboardStats(userId: string) {
  const [
    dailyTotals,
    productionCounters,
    productionOutputSeries,
    counterActivity,
    formActivity,
    assemblyBoard,
  ] = await Promise.all([
    getDailyProductionTotals(userId),
    getProductionCounters(userId),
    getProductionOutputSeries(),
    getCounterActivity(10, userId),
    buildFormActivityFromAudit(10, userId),
    getAssemblyBoard(),
  ]);

  return {
    ...dailyTotals,
    productionCounters,
    productionOutputSeries,
    counterActivity,
    formActivity,
    assemblyBoard,
    lastUpdated: new Date(),
  };
}

export type DashboardStats = Awaited<ReturnType<typeof getAdminDashboardStats>>;

/** Client-side stats: `assemblyBoard` may be absent in a payload from an older server. */
export type LiveDashboardStats = Omit<DashboardStats, "assemblyBoard"> & {
  assemblyBoard: AssemblyBoardLayout | null;
};
