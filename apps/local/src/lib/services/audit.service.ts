import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { AuditAction } from "@/lib/constants/audit-actions";
import { getActionsForCategory } from "@/lib/constants/audit-actions";
import { createLogger } from "@/lib/logger";
import {
  auditLogFiltersSchema,
  type AuditLogFiltersInput,
} from "@/lib/validation/audit.schema";

const log = createLogger("audit");

export type AuditLogRow = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  entityName: string | null;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  details: Prisma.JsonValue;
  ipAddress: string | null;
  createdAt: Date;
};

interface LogEventParams {
  action: AuditAction;
  entityType: string;
  entityId: string;
  entityName?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export async function logEvent(params: LogEventParams): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        entityName: params.entityName,
        actorId: params.actorId,
        actorName: params.actorName,
        actorRole: params.actorRole,
        details: (params.details ?? {}) as Prisma.InputJsonValue,
        ipAddress: params.ipAddress,
      },
    });
  } catch (error) {
    log.error("Failed to write audit log", {
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      err: error instanceof Error ? error : { message: String(error) },
    });
  }
}

function buildAuditWhere(
  filters: AuditLogFiltersInput,
): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};

  if (filters.action) {
    where.action = filters.action;
  } else if (filters.category) {
    const actions = getActionsForCategory(filters.category);
    if (actions?.length) {
      where.action = { in: actions };
    }
  }

  if (filters.entityType && filters.entityType !== "all") {
    where.entityType = filters.entityType;
  }

  if (filters.actorId && filters.actorId !== "all") {
    where.actorId = filters.actorId;
  }

  if (filters.dateFrom || filters.dateTo) {
    where.createdAt = {
      ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
      ...(filters.dateTo
        ? {
            lte: new Date(
              filters.dateTo.getFullYear(),
              filters.dateTo.getMonth(),
              filters.dateTo.getDate(),
              23,
              59,
              59,
              999,
            ),
          }
        : {}),
    };
  }

  if (filters.search?.trim()) {
    const search = filters.search.trim();
    where.OR = [
      { actorName: { contains: search } },
      { entityName: { contains: search } },
    ];
  }

  return where;
}

export async function getAuditLogs(
  filters: AuditLogFiltersInput,
): Promise<{ logs: AuditLogRow[]; total: number; page: number; pageSize: number }> {
  const params = auditLogFiltersSchema.parse(filters);
  const where = buildAuditWhere(params);

  const [logs, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    db.auditLog.count({ where }),
  ]);

  return { logs, total, page: params.page, pageSize: params.pageSize };
}

export async function getAuditLogsForExport(
  filters: Omit<AuditLogFiltersInput, "page" | "pageSize">,
): Promise<AuditLogRow[]> {
  const where = buildAuditWhere(
    auditLogFiltersSchema.parse({ ...filters, page: 1, pageSize: 50 }),
  );

  return db.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });
}

export async function listAuditActorOptions() {
  return db.user.findMany({
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true },
  });
}

export function auditLogsToCsv(logs: AuditLogRow[]): string {
  const header = [
    "Timestamp",
    "Action",
    "Actor",
    "Actor Role",
    "Entity Type",
    "Entity Name",
    "Details",
  ];

  const lines = logs.map((log) =>
    [
      log.createdAt.toISOString(),
      log.action,
      `"${log.actorName.replace(/"/g, '""')}"`,
      log.actorRole,
      log.entityType,
      `"${(log.entityName ?? "").replace(/"/g, '""')}"`,
      `"${JSON.stringify(log.details ?? {}).replace(/"/g, '""')}"`,
    ].join(","),
  );

  return [header.join(","), ...lines].join("\n");
}
