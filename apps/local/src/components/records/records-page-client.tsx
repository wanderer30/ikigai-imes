"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { toast } from "sonner";
import type { SubmissionListRow } from "@/lib/services/submission.service";
import { exportSubmissionsCsvAction } from "@/lib/actions/submission.actions";
import { AppHeader, DataPanel } from "@/components/layout/app-header";
import { SubmissionFilters } from "@/components/records/SubmissionFilters";
import { SubmissionsTable } from "@/components/records/SubmissionsTable";
import { Button } from "@/components/ui/button";

type FormOption = { id: string; name: string };

type RecordsPageClientProps = {
  submissions: SubmissionListRow[];
  total: number;
  page: number;
  pageSize: number;
  forms: FormOption[];
  basePath: string;
  fixedFormId?: string;
  isAdmin: boolean;
  currentUserId: string;
  search: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  productionDayKey?: string;
  lifecycleStatus?: string;
  breadcrumb?: React.ReactNode;
  description?: string;
};

export function RecordsPageClient({
  submissions,
  total,
  page,
  pageSize,
  forms,
  basePath,
  fixedFormId,
  isAdmin,
  currentUserId,
  search,
  status,
  dateFrom,
  dateTo,
  productionDayKey,
  lifecycleStatus,
  breadcrumb,
  description = "All submitted forms and their status",
}: RecordsPageClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const hasActiveFilters = Boolean(
    search ||
      status ||
      dateFrom ||
      dateTo ||
      productionDayKey ||
      lifecycleStatus ||
      (!fixedFormId && searchParams.get("formId")),
  );

  async function handleExport() {
    const result = await exportSubmissionsCsvAction({
      formId: fixedFormId ?? searchParams.get("formId") ?? undefined,
      search: search || undefined,
      status: status as never,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      productionDayKey: productionDayKey || undefined,
      lifecycleStatus: lifecycleStatus as never,
    });

    if (!result.success) {
      toast.error(result.error ?? "Export failed");
      return;
    }

    const blob = new Blob([result.data], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `records-export-${date}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Export downloaded");
  }

  return (
    <div className="space-y-4">
      {breadcrumb}

      <AppHeader
        description={description}
        actions={
          <Button
            variant="outline"
            size="sm"
            className="no-print"
            onClick={handleExport}
          >
            <Download className="mr-2 size-4" />
            Export CSV
          </Button>
        }
      />

      <SubmissionFilters
        basePath={basePath}
        forms={forms}
        fixedFormId={fixedFormId}
        search={search}
        status={status as never}
        dateFrom={dateFrom}
        dateTo={dateTo}
        productionDayKey={productionDayKey}
        lifecycleStatus={lifecycleStatus}
        isAdmin={isAdmin}
      />

      <DataPanel>
        <SubmissionsTable
          submissions={submissions}
          total={total}
          page={page}
          pageSize={pageSize}
          basePath={basePath}
          isAdmin={isAdmin}
          currentUserId={currentUserId}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={() => router.push(basePath)}
        />
      </DataPanel>
    </div>
  );
}
