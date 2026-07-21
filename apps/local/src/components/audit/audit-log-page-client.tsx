"use client";

import { Download } from "lucide-react";
import { toast } from "sonner";
import type { AuditLogRow } from "@/lib/services/audit.service";
import { exportAuditLogsCsvAction } from "@/lib/actions/audit.actions";
import { AppHeader, DataPanel } from "@/components/layout/app-header";
import { AuditLogFilters } from "@/components/audit/AuditLogFilters";
import { AuditLogTable } from "@/components/audit/AuditLogTable";
import { Button } from "@/components/ui/button";

type UserOption = { id: string; fullName: string };

type AuditLogPageClientProps = {
  logs: AuditLogRow[];
  total: number;
  page: number;
  pageSize: number;
  users: UserOption[];
  search: string;
  category?: string;
  action?: string;
  actorId?: string;
  dateFrom?: string;
  dateTo?: string;
};

export function AuditLogPageClient({
  logs,
  total,
  page,
  pageSize,
  users,
  search,
  category,
  action,
  actorId,
  dateFrom,
  dateTo,
}: AuditLogPageClientProps) {
  async function handleExport() {
    const result = await exportAuditLogsCsvAction({
      search: search || undefined,
      category: category || undefined,
      action: action || undefined,
      actorId: actorId || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    });

    if (!result.success || !result.data) {
      toast.error(result.error ?? "Export failed");
      return;
    }

    const blob = new Blob([result.data], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Export downloaded");
  }

  return (
    <div className="space-y-4">
      <AppHeader
        description="Complete history of all system actions"
        actions={
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="mr-2 size-4" />
            Export CSV
          </Button>
        }
      />

      <AuditLogFilters
        users={users}
        search={search}
        category={category}
        action={action}
        actorId={actorId}
        dateFrom={dateFrom}
        dateTo={dateTo}
      />

      <DataPanel>
        <AuditLogTable
          logs={logs}
          total={total}
          page={page}
          pageSize={pageSize}
        />
      </DataPanel>
    </div>
  );
}
