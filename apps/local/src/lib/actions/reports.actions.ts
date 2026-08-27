"use server";

import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { requireAdmin } from "@/lib/session";
import {
  formActivityToCsv,
  getFormActivityReport,
  getSubmissionsSummary,
  getUserActivityReport,
  submissionsSummaryToCsv,
  userActivityToCsv,
} from "@/lib/services/reports.service";
import {
  reportFiltersSchema,
  type ReportType,
} from "@/lib/validation/reports.schema";

function parseFilters(filters: {
  dateFrom?: string;
  dateTo?: string;
  formId?: string;
  userId?: string;
  status?: string;
}) {
  return reportFiltersSchema.parse({
    dateFrom: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
    dateTo: filters.dateTo ? new Date(filters.dateTo) : undefined,
    formId: filters.formId || undefined,
    userId: filters.userId || undefined,
    status: filters.status || undefined,
  });
}

export async function generateReportAction(
  reportType: ReportType,
  filters: {
    dateFrom?: string;
    dateTo?: string;
    formId?: string;
    userId?: string;
    status?: string;
  },
) {
  try {
    await requireAdmin();
    const parsed = parseFilters(filters);

    switch (reportType) {
      case "submissions-summary": {
        const data = await getSubmissionsSummary(parsed);
        return actionOk(data);
      }
      case "form-activity": {
        const data = await getFormActivityReport(parsed);
        return actionOk(data);
      }
      case "user-activity": {
        const data = await getUserActivityReport(parsed);
        return actionOk(data);
      }
      default:
        return { success: false as const, error: "Unknown report type" };
    }
  } catch (error) {
    return actionFailure(error, {
      module: "reports.actions",
      operation: "generateReport",
      fallback: "Failed to generate report",
      context: { reportType },
    });
  }
}

export async function exportReportCsvAction(
  reportType: ReportType,
  filters: {
    dateFrom?: string;
    dateTo?: string;
    formId?: string;
    userId?: string;
    status?: string;
  },
) {
  try {
    await requireAdmin();
    const parsed = parseFilters(filters);
    let csv = "";

    switch (reportType) {
      case "submissions-summary":
        csv = submissionsSummaryToCsv((await getSubmissionsSummary(parsed)).rows);
        break;
      case "form-activity":
        csv = formActivityToCsv((await getFormActivityReport(parsed)).rows);
        break;
      case "user-activity":
        csv = userActivityToCsv((await getUserActivityReport(parsed)).rows);
        break;
      default:
        return { success: false as const, error: "Unknown report type" };
    }

    return actionOk(csv);
  } catch (error) {
    return actionFailure(error, {
      module: "reports.actions",
      operation: "exportReportCsv",
      fallback: "Failed to export report",
      context: { reportType },
    });
  }
}
