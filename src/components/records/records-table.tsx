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
import { ArrowUpDown, ClipboardList, Pencil } from "lucide-react";
import { submissionStatusLabels } from "@/lib/constants";
import { cn } from "@/lib/utils";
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
  const styles: Record<SubmissionStatus, string> = {
    [SubmissionStatus.DONE]:
      "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400",
    [SubmissionStatus.PENDING]:
      "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400",
    [SubmissionStatus.NEEDS_REVISION]:
      "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-400",
    [SubmissionStatus.CANCELLED]:
      "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        styles[status],
      )}
    >
      {submissionStatusLabels[status]}
    </span>
  );
}

export function RecordsTable({
  formId,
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
        <span className="font-mono text-xs text-gray-600 dark:text-gray-400">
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
        >
          <Pencil className="mr-1 h-3 w-3" />
          Edit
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <form onSubmit={handleSearch} className="flex gap-2">
          <Input
            placeholder="Search records..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full sm:w-64"
          />
          <Button type="submit" variant="outline" className="transition-colors duration-200">
            Search
          </Button>
        </form>
        <div className="flex items-center gap-2">
          <Select
            value={status ?? "all"}
            onValueChange={(val) =>
              updateParams({
                status: !val || val === "all" ? undefined : val,
                page: "1",
              })
            }
          >
            <SelectTrigger className="w-44">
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
          <Button variant="outline" size="sm" onClick={() => toggleSort("createdAt")}>
            <ArrowUpDown className="mr-1 h-3 w-3" />
            Sort by date
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="border-gray-200 bg-gray-50 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900/50 dark:hover:bg-gray-900/50"
              >
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className="sticky top-0 z-10 bg-gray-50 text-gray-700 dark:bg-gray-900/50 dark:text-gray-300"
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
                  <div className="flex flex-col items-center gap-2 text-gray-500 dark:text-gray-400">
                    <ClipboardList className="h-8 w-8 opacity-50" />
                    <p>No records found.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="transition-colors duration-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-500 dark:text-gray-400">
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
          <span className="text-sm text-gray-500 dark:text-gray-400">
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
