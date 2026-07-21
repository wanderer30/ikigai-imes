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
  | { type: "user-activity"; data: UserActivityResult };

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

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h3>
  );
}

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
        : "User Activity Report";

  return (
    <div className="space-y-6">
      <AppHeader description="Generate and export system reports" />

      <DataPanel className="no-print space-y-6 p-5 sm:p-6">
        <section className="space-y-3">
          <SectionHeading>Report Type</SectionHeading>
          <ReportTypeSelector value={reportType} onChange={setReportType} />
        </section>

        <section className="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-700">
          <SectionHeading>Filters</SectionHeading>
          <ReportFilters
            reportType={reportType}
            values={filters}
            onChange={setFilters}
            forms={forms}
            users={users}
          />
        </section>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-end dark:border-slate-700">
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={!report}
              className="flex-1 sm:flex-none"
            >
              <Download className="mr-2 size-4" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              disabled={!report}
              className="flex-1 sm:flex-none"
            >
              <Printer className="mr-2 size-4" />
              Print
            </Button>
          </div>
          <Button onClick={handleGenerate} disabled={loading} className="sm:min-w-[140px]">
            {loading ? "Generating..." : "Generate Report"}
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

          {chartData.length > 0 ? (
            <DataPanel className="p-5 sm:p-6">
              <ReportChart
                reportType={report.type}
                chartData={chartData}
                horizontal={report.type === "form-activity"}
              />
            </DataPanel>
          ) : null}

          <DataPanel className="p-5 sm:p-6">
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
            />
          </DataPanel>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/30">
          <p className="text-sm text-muted-foreground">
            Choose a report type, set filters, then click Generate Report.
          </p>
        </div>
      )}
    </div>
  );
}
