"use client";

import { useMemo, useState } from "react";
import { FormStatus } from "@prisma/client";
import {
  ClipboardList,
  FileText,
  Pencil,
  Plus,
  Search,
  Settings2,
} from "lucide-react";
import { formStatusLabels } from "@/lib/constants";
import {
  MOLDING_TALLY_SHEET_NAME,
  getMoldingFillPath,
} from "@/lib/constants/molding-tally-sheet";
import { cn } from "@/lib/utils";
import { ButtonLink } from "@/components/ui/button-link";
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

export type ManageFormRow = {
  id: string;
  name: string;
  status: FormStatus;
  createdAt: Date;
  creator: { fullName: string };
  versionCount: number;
  fieldCount: number;
  submissionCount: number;
};

type ManageFormsClientProps = {
  forms: ManageFormRow[];
};

function FormStatusBadge({ status }: { status: FormStatus }) {
  const isPublished = status === FormStatus.PUBLISHED;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        isPublished
          ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400"
          : "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400",
      )}
    >
      {formStatusLabels[status]}
    </span>
  );
}

export function ManageFormsClient({ forms }: ManageFormsClientProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<FormStatus | "ALL">("ALL");

  const filteredForms = useMemo(() => {
    return forms.filter((form) => {
      const matchesSearch = form.name.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === "ALL" || form.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [forms, search, statusFilter]);

  if (forms.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white py-16 text-center dark:border-gray-700 dark:bg-gray-900">
        <Settings2 className="mb-4 h-12 w-12 text-gray-400" />
        <p className="text-lg font-medium text-gray-900 dark:text-gray-100">No forms yet</p>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Create your first form to get started.
        </p>
        <ButtonLink href="/forms/new" className="mt-6 bg-blue-600 text-white hover:bg-blue-700">
          <Plus className="mr-2 h-4 w-4" />
          Create your first form
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
          <Input
            placeholder="Search by form name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(val) => setStatusFilter(val as FormStatus | "ALL")}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Filter status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            <SelectItem value={FormStatus.PUBLISHED}>Published</SelectItem>
            <SelectItem value={FormStatus.DRAFT}>Draft</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <Table>
          <TableHeader>
            <TableRow className="border-gray-200 bg-gray-50 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900/50">
              <TableHead>Name</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Versions</TableHead>
              <TableHead>Fields</TableHead>
              <TableHead>Created By</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredForms.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-gray-500 dark:text-gray-400">
                  No forms match your search.
                </TableCell>
              </TableRow>
            ) : (
              filteredForms.map((form) => {
                const fillHref =
                  form.status === FormStatus.PUBLISHED
                    ? form.name === MOLDING_TALLY_SHEET_NAME
                      ? getMoldingFillPath(form.id)
                      : `/forms/${form.id}/fill`
                    : null;

                return (
                  <TableRow
                    key={form.id}
                    className="transition-colors duration-150 hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <TableCell className="font-medium text-gray-900 dark:text-gray-100">
                      {form.name}
                    </TableCell>
                    <TableCell>
                      <FormStatusBadge status={form.status} />
                    </TableCell>
                    <TableCell>{form.versionCount}</TableCell>
                    <TableCell>{form.fieldCount}</TableCell>
                    <TableCell>{form.creator.fullName}</TableCell>
                    <TableCell>
                      {new Date(form.createdAt).toLocaleDateString(undefined, {
                        dateStyle: "medium",
                      })}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <ButtonLink variant="ghost" size="sm" href={`/forms/${form.id}`}>
                          <Pencil className="mr-1 h-3 w-3" />
                          Edit
                        </ButtonLink>
                        {form.status === FormStatus.PUBLISHED ? (
                          <>
                            <ButtonLink
                              variant="ghost"
                              size="sm"
                              href={`/forms/${form.id}/records`}
                            >
                              <ClipboardList className="mr-1 h-3 w-3" />
                              Records ({form.submissionCount})
                            </ButtonLink>
                            {fillHref ? (
                              <ButtonLink variant="ghost" size="sm" href={fillHref}>
                                <FileText className="mr-1 h-3 w-3" />
                                Fill
                              </ButtonLink>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
