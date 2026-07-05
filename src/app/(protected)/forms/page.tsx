import { FormStatus } from "@prisma/client";
import { FileText } from "lucide-react";
import { requireAuth } from "@/lib/session";
import { listForms } from "@/lib/services/form.service";
import {
  MOLDING_TALLY_SHEET_NAME,
  getMoldingFillPath,
} from "@/lib/constants/molding-tally-sheet";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { surfaces } from "@/lib/ui/theme";
import { cn } from "@/lib/utils";
import { ButtonLink } from "@/components/ui/button-link";

export default async function FormsPage() {
  await requireAuth();
  const allForms = await listForms();
  const publishedForms = allForms.filter((form) => form.status === FormStatus.PUBLISHED);

  return (
    <PageContent>
      <AppHeader description="Select a published form to fill out and submit" />
      {publishedForms.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center",
            surfaces.card,
          )}
        >
          <div className="mb-4 flex size-14 items-center justify-center rounded-lg bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
            <FileText className="size-7" />
          </div>
          <p className="text-lg font-medium text-slate-900 dark:text-slate-100">
            No forms available
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Contact your administrator.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {publishedForms.map((form) => (
            <div key={form.id} className={cn("rounded-lg p-5", surfaces.card)}>
              <h2 className="mb-2 font-medium text-slate-900 dark:text-slate-100">{form.name}</h2>
              {form.description ? (
                <p className="mb-4 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">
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
