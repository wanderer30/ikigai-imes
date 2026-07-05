import { UserRole } from "@prisma/client";
import { FileText, ClipboardList, Settings, Plus } from "lucide-react";
import { requireAuth } from "@/lib/session";
import { listForms } from "@/lib/services/form.service";
import { formStatusLabels } from "@/lib/constants";
import {
  MOLDING_TALLY_SHEET_NAME,
  getMoldingFillPath,
} from "@/lib/constants/molding-tally-sheet";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";
import { cn } from "@/lib/utils";

function FormStatusBadge({ status }: { status: "DRAFT" | "PUBLISHED" }) {
  const isPublished = status === "PUBLISHED";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        isPublished
          ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
      )}
    >
      {formStatusLabels[status]}
    </span>
  );
}

export default async function FormsPage() {
  const session = await requireAuth();
  const forms = await listForms();
  const isAdmin = session.user.role === UserRole.ADMIN;

  return (
    <PageContent>
      <AppHeader
        title="Forms"
        description="Build, fill, and manage digital forms"
        actions={
          isAdmin ? (
            <ButtonLink
              href="/forms/new"
              className="bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus className="mr-2 h-4 w-4" />
              New Form
            </ButtonLink>
          ) : undefined
        }
      />

      {forms.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white py-16 text-center shadow-sm dark:border-gray-700 dark:bg-gray-900">
          <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950">
            <FileText className="h-8 w-8 text-blue-500 dark:text-blue-400" />
          </div>
          <p className="text-lg font-medium text-gray-900 dark:text-gray-100">No forms yet</p>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {isAdmin
              ? "Create your first form to get started."
              : "An administrator needs to create and publish forms."}
          </p>
          {isAdmin ? (
            <ButtonLink
              href="/forms/new"
              className="mt-6 bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus className="mr-2 h-4 w-4" />
              Create your first form
            </ButtonLink>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {forms.map((form) => {
            const latestVersion = form.versions[0];
            const isPublished = form.status === "PUBLISHED";
            return (
              <div
                key={form.id}
                className="group relative overflow-hidden rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg dark:border-gray-800 dark:bg-gray-900"
              >
                <div
                  className={cn(
                    "absolute inset-x-0 top-0 h-1 rounded-t-xl transition-opacity duration-200",
                    isPublished ? "bg-blue-600" : "bg-blue-200 dark:bg-blue-900",
                  )}
                />
                <div className="mb-3 flex items-start justify-between gap-2">
                  <h2 className="font-medium text-gray-900 dark:text-gray-100">{form.name}</h2>
                  <FormStatusBadge status={form.status} />
                </div>
                {form.description ? (
                  <p className="mb-4 line-clamp-2 text-sm text-gray-500 dark:text-gray-400">
                    {form.description}
                  </p>
                ) : (
                  <div className="mb-4" />
                )}
                <p className="mb-4 text-xs text-gray-400 dark:text-gray-500">
                  {form._count.versions} version(s) · Created by {form.creator.fullName}
                </p>
                <div className="flex flex-wrap gap-2">
                  {isAdmin ? (
                    <ButtonLink variant="ghost" size="sm" href={`/forms/${form.id}`}>
                      <Settings className="mr-1 h-3 w-3" />
                      Edit
                    </ButtonLink>
                  ) : null}
                  {isPublished ? (
                    <>
                      <ButtonLink
                        variant="outline"
                        size="sm"
                        className="border-blue-600 text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950"
                        href={
                          form.name === MOLDING_TALLY_SHEET_NAME
                            ? getMoldingFillPath(form.id)
                            : `/forms/${form.id}/fill`
                        }
                      >
                        <FileText className="mr-1 h-3 w-3" />
                        Fill Form
                      </ButtonLink>
                      <ButtonLink variant="ghost" size="sm" href={`/forms/${form.id}/records`}>
                        <ClipboardList className="mr-1 h-3 w-3" />
                        Records
                        {latestVersion ? ` (${latestVersion._count.submissions})` : ""}
                      </ButtonLink>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageContent>
  );
}
