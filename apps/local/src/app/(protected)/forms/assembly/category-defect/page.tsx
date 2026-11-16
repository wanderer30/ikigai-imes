import { UserRole } from "@prisma/client";
import { CategoryDefectReportForm } from "@/components/forms/category-defect-report/CategoryDefectReportForm";
import { BackLink } from "@/components/layout/app-header";
import { assemblyReturnHref } from "@/lib/assembly/assembly-forms-ui";
import { normalizeLineKey } from "@/lib/assembly/shared-records";
import { CategoryDefectRejectedError, loadCategoryDefectForm } from "@/lib/services/category-defect-report.service";
import { requireAuth } from "@/lib/session";

type PageProps = {
  searchParams: Promise<{
    productionDayKey?: string | string[];
    lineKey?: string | string[];
    slotLabel?: string | string[];
    reportId?: string | string[];
    returnTo?: string | string[];
  }>;
};

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default async function CategoryDefectReportPage({ searchParams }: PageProps) {
  const session = await requireAuth();
  const params = await searchParams;
  const returnTo = assemblyReturnHref(one(params.returnTo)) ?? "/forms/assembly";
  try {
    const model = await loadCategoryDefectForm({
      productionDayKey: one(params.productionDayKey),
      lineKey: normalizeLineKey(one(params.lineKey)),
      slotLabel: one(params.slotLabel),
      reportId: one(params.reportId) || null,
      viewerId: session.user.id,
      viewerIsAdmin: session.user.role === UserRole.ADMIN,
    });
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 px-2 pt-1">
          <BackLink href={returnTo} className="mb-0 py-1">
            Assembly
          </BackLink>
        </div>
        <CategoryDefectReportForm
          productionDayKey={model.productionDayKey}
          lineKey={model.lineKey}
          slotLabel={model.slotLabel}
          process={model.process}
          lineNo={model.lineNo}
          partName={model.partName}
          partNo={model.partNo}
          message={model.message}
          report={model.report}
          hourReports={model.hourReports}
        />
      </div>
    );
  } catch (error) {
    const message =
      error instanceof CategoryDefectRejectedError
        ? error.message
        : "This category defect report could not be opened.";
    return (
      <div className="p-4">
        <BackLink href={returnTo}>Assembly</BackLink>
        <p className="text-sm text-red-700 dark:text-red-300">{message}</p>
      </div>
    );
  }
}
