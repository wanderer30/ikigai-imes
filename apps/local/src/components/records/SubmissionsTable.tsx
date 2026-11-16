"use client";

import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { UserRole } from "@prisma/client";
import { ClipboardList, Eye, Pencil } from "lucide-react";
import { recordLineLabel } from "@/lib/assembly/record-line-label";
import { canDeleteSubmission, canEditSubmission } from "@/lib/submission-access";
import type { SubmissionListRow } from "@/lib/services/submission.service";
import { formatRelativeTime, formatSubmissionDate, shortRecordId } from "@/lib/utils/dates";
import { SubmissionStatusBadge } from "@/components/records/SubmissionStatusBadge";
import { NestedTable } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SubmissionStatusMenu } from "@/components/records/SubmissionStatusMenu";

type SubmissionsTableProps = {
  submissions: SubmissionListRow[];
  total: number;
  page: number;
  pageSize: number;
  basePath: string;
  isAdmin: boolean;
  currentUserId: string;
  isLoading?: boolean;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
};

export function SubmissionsTable({
  submissions,
  total,
  page,
  pageSize,
  basePath,
  isAdmin,
  currentUserId,
  isLoading,
  hasActiveFilters,
  onClearFilters,
}: SubmissionsTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const columns = useMemo<ColumnDef<SubmissionListRow>[]>(
    () => [
      {
        accessorKey: "formName",
        header: "Form Name",
        cell: ({ row }) => (
          <ButtonLink
            variant="link"
            href={`/records/${row.original.id}`}
            className="h-auto p-0 font-medium text-primary"
          >
            {row.original.formName}
          </ButtonLink>
        ),
      },
      {
        id: "line",
        header: "Line",
        cell: ({ row }) => recordLineLabel(row.original) ?? "—",
      },
      {
        accessorKey: "id",
        header: "Record ID",
        cell: ({ row }) => (
          <span
            className="font-mono text-xs text-slate-500 dark:text-slate-400"
            title={row.original.id}
          >
            {shortRecordId(row.original.id)}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <SubmissionStatusBadge status={row.original.status} />,
      },
      {
        accessorKey: "creator",
        header: "Submitted By",
        cell: ({ row }) => row.original.creator.fullName,
      },
      {
        accessorKey: "createdAt",
        header: "Date Submitted",
        cell: ({ row }) => formatSubmissionDate(row.original.createdAt),
      },
      {
        accessorKey: "updatedAt",
        header: "Last Updated",
        cell: ({ row }) => (
          <span title={formatSubmissionDate(row.original.updatedAt)}>
            {formatRelativeTime(row.original.updatedAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const sub = row.original;
          const role = isAdmin ? UserRole.ADMIN : UserRole.STANDARD_USER;
          const editable = canEditSubmission(
            { createdBy: sub.createdBy, status: sub.status, formName: sub.formName },
            currentUserId,
            role,
          );

          return (
            <div className="flex items-center gap-1">
              <ButtonLink
                variant="ghost"
                size="sm"
                href={`/records/${sub.id}`}
                className="h-8 w-8 p-0"
                title="View"
              >
                <Eye className="size-3.5" />
              </ButtonLink>
              {editable ? (
                <ButtonLink
                  variant="ghost"
                  size="sm"
                  href={`/records/${sub.id}/edit`}
                  className="h-8 w-8 p-0"
                  title="Edit"
                >
                  <Pencil className="size-3.5" />
                </ButtonLink>
              ) : null}
              {isAdmin ? (
                <SubmissionStatusMenu
                  submissionId={sub.id}
                  currentStatus={sub.status}
                  canDelete={canDeleteSubmission(
                    { formName: sub.formName, idempotencyKey: sub.idempotencyKey },
                    role,
                  )}
                />
              ) : null}
            </div>
          );
        },
      },
    ],
    [currentUserId, isAdmin],
  );

  const table = useReactTable({
    data: submissions,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: Math.ceil(total / pageSize),
  });

  function updateParams(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined || value === "") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    router.push(`${basePath}?${params.toString()}`);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  if (isLoading) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        Loading records...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <NestedTable>
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="border-b border-slate-200 bg-white hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-900"
              >
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-32 text-center">
                  <div className="flex flex-col items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                    <ClipboardList className="size-10 opacity-40" />
                    <p>
                      {hasActiveFilters
                        ? "No records match your filters"
                        : "No records found"}
                    </p>
                    {hasActiveFilters && onClearFilters ? (
                      <Button variant="outline" size="sm" onClick={onClearFilters}>
                        Clear Filters
                      </Button>
                    ) : !hasActiveFilters ? (
                      <ButtonLink href="/forms" size="sm">
                        Fill a form to get started
                      </ButtonLink>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/50"
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className="px-3 py-2.5 text-slate-600 dark:text-slate-400"
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </NestedTable>

      {total > 0 ? (
        <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Showing {start}–{end} of {total} record{total === 1 ? "" : "s"}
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
            <div className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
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
      ) : null}
    </div>
  );
}
