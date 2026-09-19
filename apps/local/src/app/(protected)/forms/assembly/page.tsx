import { FileText, Info } from "lucide-react";
import { getProductionDayKey, manilaWallTimeToUtcDate, PRODUCTION_DAY_START_HOUR } from "@mes/shared";
import { requireAuth } from "@/lib/session";
import { getPublishedFormsByDepartment } from "@/lib/services/form.service";
import { getDefectLossReportPrefillValues } from "@/lib/services/defect-loss-report.service";
import { getPCRAssemblyPrefillFromManagementBoard } from "@/lib/services/pcr-assembly-prefill.service";
import { getFormPersonnelNames } from "@/lib/services/form-personnel.service";
import { ensureActiveManagementBoard } from "@/lib/services/active-management-board.service";
import { createLogger } from "@/lib/logger";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { DepartmentGroupPanel } from "@/components/forms/DepartmentGroupPanel";
import { surfaces } from "@/lib/ui/theme";
import { cn } from "@/lib/utils";

const log = createLogger("forms.assembly");

function formatDayBanner(dayKey: string) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const start = manilaWallTimeToUtcDate(
    y!,
    m!,
    d!,
    PRODUCTION_DAY_START_HOUR,
    0,
    0,
    0,
  );
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
  const dateLabel = start.toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const rangeLabel = `${start.toLocaleTimeString("en-PH", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
  })} – ${end.toLocaleTimeString("en-PH", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
  })}`;
  return { dateLabel, rangeLabel, dayKey };
}

export default async function AssemblyFormsPage() {
  const session = await requireAuth();
  const productionDayKey = getProductionDayKey();

  try {
    const activeBoard = await ensureActiveManagementBoard(session.user.id);

    const [forms, defectLossPrefillValues, personnel, pcrShiftPrefill] =
      await Promise.all([
        getPublishedFormsByDepartment("Assembly"),
        getDefectLossReportPrefillValues(session.user.id),
        getFormPersonnelNames(),
        getPCRAssemblyPrefillFromManagementBoard(session.user.id),
      ]);

    const banner = formatDayBanner(activeBoard.productionDayKey);
    const initialValuesByLabel: Record<string, string> = {};
    for (const row of activeBoard.values) {
      initialValuesByLabel[row.field.label] = row.value ?? "";
    }

    return (
      <PageContent>
        <AppHeader description="Current production-day Assembly forms" />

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
            <div className="no-print rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-900 dark:bg-emerald-950">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-200">
                Current production day
              </p>
              <p className="mt-1 text-lg font-semibold text-emerald-950 dark:text-emerald-50">
                {banner.dateLabel}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 text-sm text-emerald-800 dark:text-emerald-200">
                <span>{banner.rangeLabel}</span>
                <span className="inline-flex items-center gap-1.5" aria-label="Active board">
                  <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
                  Active
                </span>
              </p>
            </div>

            <div className="no-print flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                This is today&apos;s active Production Management Board. Save your changes
                anytime. Production counts from the line are updated automatically.
              </p>
            </div>

            <DepartmentGroupPanel
              department="Assembly"
              forms={forms}
              showHeader={false}
              defectLossPrefillValues={defectLossPrefillValues}
              workerNames={personnel.workerNames}
              nurseNames={personnel.nurseNames}
              pcrShiftPrefill={pcrShiftPrefill}
              managementBoardEdit={{
                mode: "edit",
                submissionId: activeBoard.id,
                initialStatus: activeBoard.status,
                initialValuesByLabel,
                expectedUpdatedAt: activeBoard.updatedAt.toISOString(),
                stayOnPageAfterSave: true,
                lockProductionDate: true,
              }}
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
