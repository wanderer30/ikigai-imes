"use server";

import { actionFailure, actionOk } from "@/lib/actions/action-result";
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
  try {
    await requireAdmin();
    const logs = await getAuditLogsForExport({
      search: filters.search,
      action: filters.action,
      category: filters.category,
      entityType: filters.entityType,
      actorId: filters.actorId,
      dateFrom: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
      dateTo: filters.dateTo ? new Date(filters.dateTo) : undefined,
    });
    return actionOk(auditLogsToCsv(logs));
  } catch (error) {
    return actionFailure(error, {
      module: "audit.actions",
      operation: "exportAuditLogsCsv",
      fallback: "Unable to export the audit log. Please try again.",
    });
  }
}
