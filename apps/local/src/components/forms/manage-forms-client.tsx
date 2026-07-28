"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FormStatus } from "@prisma/client";
import {
  ClipboardList,
  FileText,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { formStatusLabels } from "@/lib/constants";
import { FORM_DEPARTMENTS, normalizeFormDepartment, type FormDepartment } from "@/lib/constants/form-departments";
import { getDedicatedFillPath } from "@/lib/constants/form-routing";
import { cn } from "@/lib/utils";
import { surfaces } from "@/lib/ui/theme";
import { deleteFormAction } from "@/lib/actions/form.actions";
import { DataPanel, NestedTable } from "@/components/layout/app-header";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export type ManageFormRow = {
  id: string;
  name: string;
  department: string;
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

type StatusFilter = FormStatus | "ALL";
type DepartmentFilter = "ALL" | FormDepartment;

const FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: FormStatus.PUBLISHED, label: "Published" },
  { value: FormStatus.DRAFT, label: "Draft" },
];

const DEPARTMENT_FILTER_OPTIONS: { value: DepartmentFilter; label: string }[] = [
  { value: "ALL", label: "All Departments" },
  ...FORM_DEPARTMENTS.map((dept) => ({ value: dept, label: dept })),
];

function FormStatusBadge({ status }: { status: FormStatus }) {
  return (
    <span className="text-xs text-slate-600 dark:text-slate-400">
      {formStatusLabels[status]}
    </span>
  );
}

export function ManageFormsClient({ forms }: ManageFormsClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [departmentFilter, setDepartmentFilter] = useState<DepartmentFilter>("ALL");
  const [formToDelete, setFormToDelete] = useState<ManageFormRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredForms = useMemo(() => {
    return forms.filter((form) => {
      const matchesSearch = form.name.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === "ALL" || form.status === statusFilter;
      const matchesDepartment =
        departmentFilter === "ALL" ||
        normalizeFormDepartment(form.department) === departmentFilter;
      return matchesSearch && matchesStatus && matchesDepartment;
    });
  }, [forms, search, statusFilter, departmentFilter]);

  const counts = useMemo(
    () => ({
      all: forms.length,
      published: forms.filter((f) => f.status === FormStatus.PUBLISHED).length,
      draft: forms.filter((f) => f.status === FormStatus.DRAFT).length,
      departments: Object.fromEntries(
        FORM_DEPARTMENTS.map((dept) => [
          dept,
          forms.filter((f) => normalizeFormDepartment(f.department) === dept).length,
        ]),
      ) as Record<FormDepartment, number>,
    }),
    [forms],
  );

  async function handleDelete() {
    if (!formToDelete) return;
    setDeleting(true);
    const result = await deleteFormAction(formToDelete.id);
    setDeleting(false);
    if (result.success) {
      toast.success(`"${formToDelete.name}" deleted`);
      setFormToDelete(null);
      router.refresh();
    } else {
      toast.error(result.error ?? "Failed to delete form");
    }
  }

  if (forms.length === 0) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center",
          surfaces.card,
        )}
      >
        <Settings2 className="mb-4 size-12 text-slate-400" />
        <p className="text-base font-medium text-slate-900 dark:text-slate-100">No forms yet</p>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Create your first form template to get started.
        </p>
        <ButtonLink href="/forms/new" className="mt-6">
          <Plus className="mr-2 size-4" />
          New Form
        </ButtonLink>
      </div>
    );
  }

  return (
    <>
      <DataPanel>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="Search forms by name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {FILTER_OPTIONS.map((opt) => {
              const count =
                opt.value === "ALL"
                  ? counts.all
                  : opt.value === FormStatus.PUBLISHED
                    ? counts.published
                    : counts.draft;
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800",
                  )}
                >
                  {opt.label}
                  <span
                    className={cn(
                      "rounded px-1 text-[10px] font-semibold",
                      active
                        ? "bg-slate-700 text-white dark:bg-slate-300 dark:text-slate-900"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {DEPARTMENT_FILTER_OPTIONS.map((opt) => {
              const count =
                opt.value === "ALL"
                  ? counts.all
                  : counts.departments[opt.value as FormDepartment];
              const active = departmentFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDepartmentFilter(opt.value)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800",
                  )}
                >
                  {opt.label}
                  <span
                    className={cn(
                      "rounded px-1 text-[10px] font-semibold",
                      active
                        ? "bg-slate-700 text-white dark:bg-slate-300 dark:text-slate-900"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <ButtonLink
            href="/forms/new"
            className="h-10 shrink-0 px-4 lg:ml-auto"
          >
            <Plus className="mr-2 size-4" />
            New Form
          </ButtonLink>
        </div>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          {filteredForms.length} of {forms.length} form{forms.length === 1 ? "" : "s"}
          {search ? ` · "${search}"` : ""}
        </p>

        <NestedTable>
          <Table>
          <TableHeader>
            <TableRow className="border-b border-slate-200 bg-white hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-900">
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                Name
              </TableHead>
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                Department
              </TableHead>
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                Status
              </TableHead>
              <TableHead className="h-9 px-3 text-center text-xs font-normal text-slate-500 dark:text-slate-400">
                Ver.
              </TableHead>
              <TableHead className="h-9 px-3 text-center text-xs font-normal text-slate-500 dark:text-slate-400">
                Fields
              </TableHead>
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                Created By
              </TableHead>
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                Created
              </TableHead>
              <TableHead className="h-9 px-3 text-right text-xs font-normal text-slate-500 dark:text-slate-400">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredForms.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="h-24 text-center text-sm text-slate-500 dark:text-slate-400"
                >
                  No forms match your search or filter.
                </TableCell>
              </TableRow>
            ) : (
              filteredForms.map((form) => {
                const fillHref =
                  form.status === FormStatus.PUBLISHED
                    ? getDedicatedFillPath(form.name, form.id) ?? `/forms/${form.id}/fill`
                    : null;

                return (
                  <TableRow
                    key={form.id}
                    className="border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/50"
                  >
                    <TableCell className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {form.name}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {form.department}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <FormStatusBadge status={form.status} />
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-400">
                      {form.versionCount}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-400">
                      {form.fieldCount}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {form.creator.fullName}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {new Date(form.createdAt).toLocaleDateString(undefined, {
                        dateStyle: "medium",
                      })}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <div className="flex justify-end gap-0.5">
                        <ButtonLink
                          variant="ghost"
                          size="sm"
                          href={`/forms/${form.id}`}
                          className="h-8 px-2 text-slate-600 hover:text-slate-900 dark:text-slate-400"
                          title="Edit"
                        >
                          <Pencil className="size-3.5" />
                        </ButtonLink>
                        {form.status === FormStatus.PUBLISHED ? (
                          <>
                            <ButtonLink
                              variant="ghost"
                              size="sm"
                              href={`/forms/${form.id}/records`}
                              className="h-8 px-2 text-slate-600 hover:text-slate-900 dark:text-slate-400"
                              title={`Records (${form.submissionCount})`}
                            >
                              <ClipboardList className="size-3.5" />
                            </ButtonLink>
                            {fillHref ? (
                              <ButtonLink
                                variant="ghost"
                                size="sm"
                                href={fillHref}
                                className="h-8 px-2 text-slate-600 hover:text-slate-900 dark:text-slate-400"
                                title="Fill"
                              >
                                <FileText className="size-3.5" />
                              </ButtonLink>
                            ) : null}
                          </>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          title="Delete"
                          onClick={() => setFormToDelete(form)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        </NestedTable>
      </DataPanel>

      <AlertDialog
        open={formToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setFormToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &quot;{formToDelete?.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this form
              {formToDelete && formToDelete.submissionCount > 0
                ? ` and its ${formToDelete.submissionCount} submission${formToDelete.submissionCount === 1 ? "" : "s"}`
                : ""}
              . This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
