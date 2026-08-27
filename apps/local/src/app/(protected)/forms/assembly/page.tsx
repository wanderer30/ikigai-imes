import { FileText, Info } from "lucide-react";
import { getProductionDayKey } from "@mes/shared";
import { requireAuth } from "@/lib/session";
import { getPublishedFormsByDepartment } from "@/lib/services/form.service";
import { getDefectLossReportPrefillValues } from "@/lib/services/defect-loss-report.service";
import { getPCRAssemblyPrefillFromManagementBoard } from "@/lib/services/pcr-assembly-prefill.service";
import { getFormPersonnelNames } from "@/lib/services/form-personnel.service";
import { getAssemblyDayPacket } from "@/lib/services/assembly-day-packet.service";
import { createLogger } from "@/lib/logger";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { DepartmentGroupPanel } from "@/components/forms/DepartmentGroupPanel";
import { AssemblyDayPacketPanel } from "@/components/forms/AssemblyDayPacketPanel";
import { surfaces } from "@/lib/ui/theme";
import { cn } from "@/lib/utils";

const log = createLogger("forms.assembly");

export default async function AssemblyFormsPage() {
  const session = await requireAuth();
  const productionDayKey = getProductionDayKey();

  try {
    const [forms, defectLossPrefillValues, personnel, pcrShiftPrefill, dayPacket] =
      await Promise.all([
        getPublishedFormsByDepartment("Assembly"),
        getDefectLossReportPrefillValues(session.user.id),
        getFormPersonnelNames(),
        getPCRAssemblyPrefillFromManagementBoard(session.user.id),
        getAssemblyDayPacket(session.user.id, productionDayKey),
      ]);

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
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                Update the Management Board through the shift. Use Defect Loss and PCR when
                reporting — some fields copy from today&apos;s board.
              </p>
            </div>

            <AssemblyDayPacketPanel initialPacket={dayPacket} />

            <DepartmentGroupPanel
              department="Assembly"
              forms={forms}
              showHeader={false}
              defectLossPrefillValues={defectLossPrefillValues}
              workerNames={personnel.workerNames}
              nurseNames={personnel.nurseNames}
              pcrShiftPrefill={pcrShiftPrefill}
            />
          </div>
        )}
      </PageContent>
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error("Failed to load assembly forms page", {
      userId: session.user.id,
      productionDayKey,
      errorMessage: message,
      err: error instanceof Error ? error : { message },
    });
    throw error;
  }
}
