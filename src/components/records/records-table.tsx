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
import { ArrowUpDown, Pencil } from "lucide-react";
import { submissionStatusLabels } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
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

function statusVariant(status: SubmissionStatus) {
  switch (status) {
    case SubmissionStatus.DONE:
      return "default" as const;
    case SubmissionStatus.PENDING:
      return "secondary" as const;
    case SubmissionStatus.NEEDS_REVISION:
      return "outline" as const;
    default:
      return "destructive" as const;
  }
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
        <span className="font-mono text-xs">{row.original.id.slice(0, 8)}...</span>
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
      cell: ({ row }) => (
        <Badge variant={statusVariant(row.original.status)}>
          {submissionStatusLabels[row.original.status]}
        </Badge>
      ),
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
        <ButtonLink variant="ghost" size="sm" href={`/submissions/${row.original.id}/edit?formId=${formId}`}>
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
            className="w-64"
          />
          <Button type="submit" variant="secondary">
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

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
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
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center text-muted-foreground"
                >
                  No records found.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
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

      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => updateParams({ page: String(page - 1) })}
          >
            Previous
          </Button>
          <span className="flex items-center text-sm text-muted-foreground">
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
