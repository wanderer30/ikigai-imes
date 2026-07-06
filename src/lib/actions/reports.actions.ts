"use server";

import { requireAdmin } from "@/lib/session";
import {
  formActivityToCsv,
  getFormActivityReport,
  getSubmissionsSummary,
  getUserActivityReport,
  getWorkflowCaseReport,
  submissionsSummaryToCsv,
  userActivityToCsv,
  workflowCaseToCsv,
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
  await requireAdmin();
  try {
    const parsed = parseFilters(filters);

    switch (reportType) {
      case "submissions-summary": {
        const data = await getSubmissionsSummary(parsed);
        return { success: true as const, data };
      }
      case "form-activity": {
        const data = await getFormActivityReport(parsed);
        return { success: true as const, data };
      }
      case "user-activity": {
        const data = await getUserActivityReport(parsed);
        return { success: true as const, data };
      }
      case "workflow-case": {
        const data = await getWorkflowCaseReport(parsed);
        return { success: true as const, data };
      }
      default:
        return { success: false as const, error: "Unknown report type" };
    }
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to generate report",
    };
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
  await requireAdmin();
  try {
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
      case "workflow-case":
        csv = workflowCaseToCsv((await getWorkflowCaseReport(parsed)).rows);
        break;
      default:
        return { success: false as const, error: "Unknown report type" };
    }

    return { success: true as const, data: csv };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to export report",
    };
  }
}
