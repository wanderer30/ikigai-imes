"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { FieldType, SubmissionStatus } from "@prisma/client";
import { ArrowUpDown, ClipboardList, Pencil, Plus } from "lucide-react";
import { submissionStatusLabels } from "@/lib/constants";
import { statusBadge, surfaces } from "@/lib/ui/theme";
import { cn } from "@/lib/utils";
import { DataPanel, NestedTable } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type SubmissionRow = {
  id: string;
  status: SubmissionStatus;
  createdAt: Date;
  updatedAt: Date;
  creator: { fullName: string; username: string };
  values: {
    value: string;
    field: { id: string; label: string; fieldType: FieldType; order: number };
  }[];
};

type RecordsTableProps = {
  formId: string;
  fillHref?: string;
  submissions: SubmissionRow[];
  total: number;
  page: number;
  pageSize: number;
  search: string;
  status?: SubmissionStatus;
  sortBy: string;
  sortOrder: "asc" | "desc";
};

function SubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  return (
    <span className={statusBadge(status === SubmissionStatus.DONE ? "primary" : "muted")}>
      {submissionStatusLabels[status]}
    </span>
  );
}

export function RecordsTable({
  formId,
  fillHref,
  submissions,
  total,
  page,
  pageSize,
  search,
  status,
  sortBy,
  sortOrder,
}: RecordsTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = useState(search);

  const previewFields = useMemo(() => {
    const fieldMap = new Map<string, { label: string; order: number }>();
    for (const sub of submissions) {
      for (const val of sub.values) {
        if (!fieldMap.has(val.field.id)) {
          fieldMap.set(val.field.id, {
            label: val.field.label,
            order: val.field.order,
          });
        }
      }
    }
    return Array.from(fieldMap.entries())
      .sort((a, b) => a[1].order - b[1].order)
      .slice(0, 3);
  }, [submissions]);

  const columns: ColumnDef<SubmissionRow>[] = [
    {
      accessorKey: "id",
      header: "ID",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          {row.original.id.slice(0, 8)}...
        </span>
      ),
    },
    ...previewFields.map(([fieldId, meta]) => ({
      id: fieldId,
      header: meta.label,
      cell: ({ row }: { row: { original: SubmissionRow } }) => {
        const val = row.original.values.find((v) => v.field.id === fieldId);
        return val?.value ?? "—";
      },
    })),
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <SubmissionStatusBadge status={row.original.status} />,
    },
    {
      accessorKey: "creator",
      header: "Created By",
      cell: ({ row }) => row.original.creator.fullName,
    },
    {
      accessorKey: "createdAt",
      header: "Created",
      cell: ({ row }) =>
        new Date(row.original.createdAt).toLocaleString(undefined, {
          dateStyle: "short",
          timeStyle: "short",
        }),
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <ButtonLink
          variant="ghost"
          size="sm"
          href={`/submissions/${row.original.id}/edit?formId=${formId}`}
          className="h-8 px-2 text-slate-600 hover:text-slate-900 dark:text-slate-400"
        >
          <Pencil className="size-3.5" />
        </ButtonLink>
      ),
    },
  ];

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
    router.push(`/forms/${formId}/records?${params.toString()}`);
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    updateParams({ search: searchInput, page: "1" });
  }

  function toggleSort(column: string) {
    if (sortBy === column) {
      updateParams({
        sortOrder: sortOrder === "asc" ? "desc" : "asc",
      });
    } else {
      updateParams({ sortBy: column, sortOrder: "desc" });
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      <DataPanel>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <form onSubmit={handleSearch} className="flex min-w-0 flex-1 gap-2">
            <Input
              placeholder="Search records..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-10 w-full"
            />
            <Button type="submit" variant="outline" className="h-10 shrink-0">
              Search
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={status ?? "all"}
              onValueChange={(val) =>
                updateParams({
                  status: !val || val === "all" ? undefined : val,
                  page: "1",
                })
              }
            >
              <SelectTrigger className="h-10 w-40">
                <SelectValue placeholder="Filter status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {Object.entries(submissionStatusLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              className="h-10"
              onClick={() => toggleSort("createdAt")}
            >
              <ArrowUpDown className="mr-2 size-4" />
              Sort by date
            </Button>
          </div>

          {fillHref ? (
            <ButtonLink
              href={fillHref}
              className="h-10 shrink-0 bg-blue-600 px-4 text-white hover:bg-blue-700 lg:ml-auto"
            >
              <Plus className="mr-2 size-4" />
              New Entry
            </ButtonLink>
          ) : null}
        </div>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          {total} record{total === 1 ? "" : "s"}
          {search ? ` · "${search}"` : ""}
        </p>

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
                <TableCell colSpan={columns.length} className="h-24 text-center">
                  <div className="flex flex-col items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                    <ClipboardList className="size-8 opacity-50" />
                    <p>No records found.</p>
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
                    <TableCell key={cell.id} className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        </NestedTable>
      </DataPanel>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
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
          <span className="text-sm text-slate-500 dark:text-slate-400">
            Page {page} of {totalPages}
          </span>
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
