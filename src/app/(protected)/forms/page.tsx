import { UserRole, FormStatus } from "@prisma/client";
import { FileText } from "lucide-react";
import { requireAuth } from "@/lib/session";
import { listForms } from "@/lib/services/form.service";
import {
  MOLDING_TALLY_SHEET_NAME,
  getMoldingFillPath,
} from "@/lib/constants/molding-tally-sheet";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";

export default async function FormsPage() {
  await requireAuth();
  const allForms = await listForms();
  const publishedForms = allForms.filter((form) => form.status === FormStatus.PUBLISHED);

  return (
    <PageContent>
      <AppHeader
        title="Fill Forms"
        description="Select a published form to fill out and submit"
      />

      {publishedForms.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white py-16 text-center shadow-sm dark:border-gray-700 dark:bg-gray-900">
          <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950">
            <FileText className="h-8 w-8 text-blue-500 dark:text-blue-400" />
          </div>
          <p className="text-lg font-medium text-gray-900 dark:text-gray-100">
            No forms available
          </p>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Contact your administrator.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {publishedForms.map((form) => (
            <div
              key={form.id}
              className="group relative overflow-hidden rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg dark:border-gray-800 dark:bg-gray-900"
            >
              <div className="absolute inset-x-0 top-0 h-1 rounded-t-xl bg-blue-600" />
              <h2 className="mb-2 font-medium text-gray-900 dark:text-gray-100">{form.name}</h2>
              {form.description ? (
                <p className="mb-4 line-clamp-2 text-sm text-gray-500 dark:text-gray-400">
                  {form.description}
                </p>
              ) : (
                <div className="mb-4" />
              )}
              <ButtonLink
                className="w-full bg-blue-600 text-white hover:bg-blue-700"
                href={
                  form.name === MOLDING_TALLY_SHEET_NAME
                    ? getMoldingFillPath(form.id)
                    : `/forms/${form.id}/fill`
                }
              >
                <FileText className="mr-2 h-4 w-4" />
                Fill Form
              </ButtonLink>
            </div>
          ))}
        </div>
      )}
    </PageContent>
  );
}
