"use client";

import { useState } from "react";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import {
  exportReportCsvAction,
  generateReportAction,
} from "@/lib/actions/reports.actions";
import type {
  FormActivityResult,
  SubmissionsSummaryResult,
  UserActivityResult,
  WorkflowCaseResult,
} from "@/lib/services/reports.service";
import type { ReportType } from "@/lib/validation/reports.schema";
import { AppHeader, DataPanel } from "@/components/layout/app-header";
import { ReportChart } from "@/components/reports/ReportChart";
import {
  ReportFilters,
  type ReportFilterValues,
} from "@/components/reports/ReportFilters";
import { ReportTable } from "@/components/reports/ReportTable";
import { ReportTypeSelector } from "@/components/reports/ReportTypeSelector";
import { Button } from "@/components/ui/button";

type FormOption = { id: string; name: string };
type UserOption = { id: string; fullName: string };

type ReportData =
  | { type: "submissions-summary"; data: SubmissionsSummaryResult }
  | { type: "form-activity"; data: FormActivityResult }
  | { type: "user-activity"; data: UserActivityResult }
  | { type: "workflow-case"; data: WorkflowCaseResult };

type ReportsPageClientProps = {
  forms: FormOption[];
  users: UserOption[];
};

const EMPTY_FILTERS: ReportFilterValues = {
  dateFrom: "",
  dateTo: "",
  formId: "",
  userId: "",
  status: "",
};

export function ReportsPageClient({ forms, users }: ReportsPageClientProps) {
  const [reportType, setReportType] = useState<ReportType>("submissions-summary");
  const [filters, setFilters] = useState<ReportFilterValues>(EMPTY_FILTERS);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<ReportData | null>(null);

  async function handleGenerate() {
    setLoading(true);
    const result = await generateReportAction(reportType, filters);
    setLoading(false);

    if (!result.success) {
      toast.error(result.error ?? "Failed to generate report");
      return;
    }

    setReport({ type: reportType, data: result.data } as ReportData);
  }

  async function handleExport() {
    const result = await exportReportCsvAction(reportType, filters);
    if (!result.success || !result.data) {
      toast.error(result.error ?? "Export failed");
      return;
    }

    const blob = new Blob([result.data], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const from = filters.dateFrom || "all";
    const to = filters.dateTo || "all";
    link.href = url;
    link.download = `${reportType}-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Export downloaded");
  }

  const chartData =
    report?.type === "submissions-summary"
      ? report.data.chartData
      : report?.type === "form-activity"
        ? report.data.chartData
        : report?.type === "user-activity"
          ? report.data.chartData
          : [];

  const reportTitle =
    reportType === "submissions-summary"
      ? "Submissions Summary"
      : reportType === "form-activity"
        ? "Form Activity Report"
        : reportType === "user-activity"
          ? "User Activity Report"
          : "Workflow / Case Report";

  return (
    <div className="space-y-6">
      <AppHeader description="Generate and export system reports" />

      <DataPanel className="no-print space-y-6">
        <ReportTypeSelector value={reportType} onChange={setReportType} />
        <div className="border-t border-gray-200 pt-4 dark:border-gray-800" />
        <ReportFilters
          reportType={reportType}
          values={filters}
          onChange={setFilters}
          forms={forms}
          users={users}
          onGenerate={handleGenerate}
          loading={loading}
        />
        <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
          <Button variant="outline" size="sm" onClick={handleExport} disabled={!report}>
            <Download className="mr-2 size-4" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            disabled={!report}
          >
            <Printer className="mr-2 size-4" />
            Print
          </Button>
        </div>
      </DataPanel>

      {report ? (
        <div className="report-print space-y-4">
          <div className="hidden print:block">
            <h2 className="font-heading text-xl font-semibold">{reportTitle}</h2>
            <p className="text-sm text-muted-foreground">
              {filters.dateFrom || filters.dateTo
                ? `${filters.dateFrom || "…"} to ${filters.dateTo || "…"}`
                : "All dates"}
            </p>
          </div>

          {chartData.length > 0 && report.type !== "workflow-case" ? (
            <DataPanel>
              <ReportChart
                reportType={report.type}
                chartData={chartData}
                horizontal={report.type === "form-activity"}
              />
            </DataPanel>
          ) : null}

          <DataPanel>
            <h3 className="mb-4 text-sm font-semibold text-foreground print:hidden">
              Report Results
            </h3>
            <ReportTable
              reportType={report.type}
              submissionsSummary={
                report.type === "submissions-summary" ? report.data : undefined
              }
              formActivity={report.type === "form-activity" ? report.data : undefined}
              userActivity={report.type === "user-activity" ? report.data : undefined}
              workflowCase={report.type === "workflow-case" ? report.data : undefined}
            />
          </DataPanel>
        </div>
      ) : null}
    </div>
  );
}
