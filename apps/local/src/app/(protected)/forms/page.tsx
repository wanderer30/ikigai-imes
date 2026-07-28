import { FileText } from "lucide-react";
import { requireAuth } from "@/lib/session";
import { listPublishedFormsForFill } from "@/lib/services/form.service";
import { getDefectLossReportPrefillValues } from "@/lib/services/defect-loss-report.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { surfaces } from "@/lib/ui/theme";
import { cn } from "@/lib/utils";
import { FillFormsClient } from "@/components/forms/fill-forms-client";

export default async function FormsPage() {
  const session = await requireAuth();
  const [publishedForms, defectLossPrefillValues] = await Promise.all([
    listPublishedFormsForFill(),
    getDefectLossReportPrefillValues(session.user.id),
  ]);

  return (
    <PageContent>
      <AppHeader description="Build, fill, and manage digital forms" />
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
        <FillFormsClient
          forms={publishedForms}
          defectLossPrefillValues={defectLossPrefillValues}
        />
      )}
    </PageContent>
  );
}
