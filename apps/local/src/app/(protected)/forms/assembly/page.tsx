import { FileText } from "lucide-react";
import { requireAuth } from "@/lib/session";
import { getPublishedFormsByDepartment } from "@/lib/services/form.service";
import { getDefectLossReportPrefillValues } from "@/lib/services/defect-loss-report.service";
import { getPCRAssemblyPrefillFromManagementBoard } from "@/lib/services/pcr-assembly-prefill.service";
import { listActiveWorkerNames } from "@/lib/services/user.service";
import { DEFAULT_NURSE_NAMES } from "@/lib/constants/nurses";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { DepartmentGroupPanel } from "@/components/forms/DepartmentGroupPanel";
import { surfaces } from "@/lib/ui/theme";
import { cn } from "@/lib/utils";

export default async function AssemblyFormsPage() {
  const session = await requireAuth();
  const [forms, defectLossPrefillValues, workerNames, pcrShiftPrefill] = await Promise.all([
    getPublishedFormsByDepartment("Assembly"),
    getDefectLossReportPrefillValues(session.user.id),
    listActiveWorkerNames(),
    getPCRAssemblyPrefillFromManagementBoard(session.user.id),
  ]);
  const nurseNames = [...new Set([...DEFAULT_NURSE_NAMES, ...workerNames])];

  return (
    <PageContent>
      <AppHeader description="Fill out assembly production forms" />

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
            No assembly forms available
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Contact your administrator.
          </p>
        </div>
      ) : (
        <DepartmentGroupPanel
          department="Assembly"
          forms={forms}
          showHeader={false}
          defectLossPrefillValues={defectLossPrefillValues}
          workerNames={workerNames}
          nurseNames={nurseNames}
          pcrShiftPrefill={pcrShiftPrefill}
        />
      )}
    </PageContent>
  );
}
