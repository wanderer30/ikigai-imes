import { FileText, Info } from "lucide-react";
import { getProductionDayKey, manilaWallTimeToUtcDate, PRODUCTION_DAY_START_HOUR } from "@mes/shared";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { getActorFromSession } from "@/lib/audit-helpers";
import { getPublishedFormsByDepartment } from "@/lib/services/form.service";
import { getDefectLossReportPrefillValues } from "@/lib/services/defect-loss-report.service";
import { getFormPersonnelNames } from "@/lib/services/form-personnel.service";
import {
  getStandardAvailableLines,
  listDefectEventsForDay,
} from "@/lib/services/assembly-shared-records.service";
import {
  getDlrV2Context,
  selfHealDerivedBoards,
} from "@/lib/services/pmb-defect-projection.service";
import type { AssemblyWorkflowContext } from "@/lib/types/dedicated-form-edit";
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

type PageProps = {
  searchParams: Promise<{ form?: string | string[] }>;
};

export default async function AssemblyFormsPage({ searchParams }: PageProps) {
  const session = await requireAuth();
  const { form: requestedForm } = await searchParams;
  const initialFormId = typeof requestedForm === "string" ? requestedForm : null;
  const productionDayKey = getProductionDayKey();

  try {
    const actor = getActorFromSession(session);
    try {
      await selfHealDerivedBoards(productionDayKey, {
        id: actor.actorId,
        name: actor.actorName,
        role: actor.actorRole,
      });
    } catch (error) {
      log.warn("PMB defect self-heal failed; showing stored values", {
        productionDayKey,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }

    const availableLines = await getStandardAvailableLines(productionDayKey);

    const [forms, defectLossPrefillValues, personnel, dlrContext, defectEvents] = await Promise.all([
      getPublishedFormsByDepartment("Assembly"),
      getDefectLossReportPrefillValues(session.user.id, null),
      getFormPersonnelNames(),
      getDlrV2Context(),
      listDefectEventsForDay(productionDayKey),
    ]);

    const assemblyContext: AssemblyWorkflowContext = {
      productionDayKey,
      availableLines,
      dlrV2Installed: dlrContext !== null,
      dlrV2Error: dlrContext?.configurationError ?? null,
      dlrCutoverDayKey: dlrContext?.cutoverDayKey ?? null,
      currentUserId: session.user.id,
      isAdmin: session.user.role === UserRole.ADMIN,
      defectEvents,
      sharedPcr: null,
      pcrInitialPrefill: null,
    };

    const banner = formatDayBanner(productionDayKey);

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
              pcrShiftPrefill={null}
              assemblyContext={assemblyContext}
              initialFormId={initialFormId}
              managementBoardEdit={null}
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
