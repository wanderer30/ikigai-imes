"use client";

import { Fragment, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { UserRole } from "@prisma/client";
import { ChevronDown, ChevronRight, ScrollText } from "lucide-react";
import type { AuditLogRow } from "@/lib/services/audit.service";
import { userRoleLabels } from "@/lib/constants";
import { AuditActionBadge } from "@/components/audit/AuditActionBadge";
import { AuditLogDetail } from "@/components/audit/AuditLogDetail";
import { NestedTable } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type AuditLogTableProps = {
  logs: AuditLogRow[];
  total: number;
  page: number;
  pageSize: number;
  isLoading?: boolean;
};

function getInitials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatTimestamp(date: Date) {
  return new Date(date).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function AuditLogTable({
  logs,
  total,
  page,
  pageSize,
  isLoading,
}: AuditLogTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  function updateParams(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined || value === "") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    router.push(`/audit-log?${params.toString()}`);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  if (isLoading) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Loading audit log...
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-muted-foreground">
        <ScrollText className="size-10 opacity-40" />
        <p>
          No audit logs found. Actions will be recorded here as users interact with
          the system.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <NestedTable>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                <th className="h-9 w-8 px-2" />
                <th className="h-9 px-3 text-left text-xs font-normal text-slate-500 dark:text-slate-400">
                  Timestamp
                </th>
                <th className="h-9 px-3 text-left text-xs font-normal text-slate-500 dark:text-slate-400">
                  Action
                </th>
                <th className="h-9 px-3 text-left text-xs font-normal text-slate-500 dark:text-slate-400">
                  Actor
                </th>
                <th className="h-9 px-3 text-left text-xs font-normal text-slate-500 dark:text-slate-400">
                  Entity
                </th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => {
                const expanded = expandedId === log.id;
                return (
                  <Fragment key={log.id}>
                    <tr
                      className="cursor-pointer border-b border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/50"
                      onClick={() => setExpandedId(expanded ? null : log.id)}
                    >
                      <td className="px-2 py-2.5 text-muted-foreground">
                        {expanded ? (
                          <ChevronDown className="size-4" />
                        ) : (
                          <ChevronRight className="size-4" />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-600 dark:text-slate-400">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <AuditActionBadge action={log.action} />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div
                            className={cn(
                              "flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                              log.actorRole === UserRole.ADMIN
                                ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
                                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
                            )}
                          >
                            {getInitials(log.actorName)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {log.actorName}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {userRoleLabels[log.actorRole as UserRole] ??
                                log.actorRole}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                        <span className="text-muted-foreground">{log.entityType}</span>
                        {log.entityName ? (
                          <>
                            <span className="mx-1">·</span>
                            <span className="text-foreground">{log.entityName}</span>
                          </>
                        ) : null}
                      </td>
                    </tr>
                    {expanded ? (
                      <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-950/50">
                        <td colSpan={5} className="px-6 py-3">
                          <AuditLogDetail action={log.action} details={log.details} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </NestedTable>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Showing {start}–{end} of {total} log{total === 1 ? "" : "s"}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => updateParams({ page: String(page - 1) })}
          >
            Previous
          </Button>
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <span>Page</span>
            <Input
              type="number"
              min={1}
              max={totalPages}
              defaultValue={page}
              key={page}
              className="h-8 w-14 px-2 text-center"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const val = Number((e.target as HTMLInputElement).value);
                  if (val >= 1 && val <= totalPages) {
                    updateParams({ page: String(val) });
                  }
                }
              }}
            />
            <span>of {totalPages}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => updateParams({ page: String(page + 1) })}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
