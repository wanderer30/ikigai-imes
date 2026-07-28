import { FileText } from "lucide-react";
import { getPublishedFormsByDepartment } from "@/lib/services/form.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { GeneralFormDepartmentGroup } from "@/components/forms/FormDepartmentGroup";
import { surfaces } from "@/lib/ui/theme";
import { cn } from "@/lib/utils";

export default async function GeneralFormsPage() {
  const forms = await getPublishedFormsByDepartment("General");

  return (
    <PageContent>
      <AppHeader description="Fill out general production forms" />

      {forms.length === 0 ? (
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
            No general forms available
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Contact your administrator.
          </p>
        </div>
      ) : (
        <GeneralFormDepartmentGroup forms={forms} showHeader={false} />
      )}
    </PageContent>
  );
}
