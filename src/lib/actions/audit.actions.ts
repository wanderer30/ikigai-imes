"use server";

import { requireAdmin } from "@/lib/session";
import {
  auditLogsToCsv,
  getAuditLogsForExport,
} from "@/lib/services/audit.service";

export async function exportAuditLogsCsvAction(filters: {
  search?: string;
  action?: string;
  category?: string;
  entityType?: string;
  actorId?: string;
  dateFrom?: string;
  dateTo?: string;
}) {
  await requireAdmin();
  try {
    const logs = await getAuditLogsForExport({
      search: filters.search,
      action: filters.action,
      category: filters.category,
      entityType: filters.entityType,
      actorId: filters.actorId,
      dateFrom: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
      dateTo: filters.dateTo ? new Date(filters.dateTo) : undefined,
    });
    return { success: true, data: auditLogsToCsv(logs) };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to export audit log",
    };
  }
}
