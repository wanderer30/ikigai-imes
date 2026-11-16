"use client";

import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { MOLDING_TALLY_SHEET_NAME } from "@/lib/constants/molding-tally-sheet";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { PMCR_FORM_NAME } from "@/lib/constants/parts-manufacturing-control-record";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { MoldingTallySheetForm } from "@/components/forms/molding-tally-sheet/MoldingTallySheetForm";
import { PMCRForm } from "@/components/forms/parts-manufacturing-control-record/PMCRForm";
import { ManagementBoardForm } from "@/components/forms/management-board/ManagementBoardForm";
import { DefectLossReportForm } from "@/components/forms/defect-loss-report/DefectLossReportForm";
import { PCRAssemblyForm } from "@/components/forms/production-control-record-assembly/PCRAssemblyForm";
import { PcrAssemblyWorkflow } from "@/components/forms/production-control-record-assembly/PcrAssemblyWorkflow";
import { PcrSourcePanel } from "@/components/forms/production-control-record-assembly/PcrSourcePanel";
import { ButtonLink } from "@/components/ui/button-link";
import type {
  AssemblyWorkflowContext,
  DedicatedFormEditProps,
  PcrSourceInfo,
} from "@/lib/types/dedicated-form-edit";
import type { FormFieldRef } from "@/lib/utils/dedicated-form-helpers";

import type { PCRAssemblyShiftPrefill } from "@/lib/services/pcr-assembly-prefill.service";

export type { FormFieldRef };

interface DedicatedFormRendererProps extends DedicatedFormEditProps {
  formId: string;
  formName: string;
  formVersionId: string;
  fields: FormFieldRef[];
  prefillValues?: Record<string, string>;
  workerNames?: string[];
  nurseNames?: string[];
  pcrShiftPrefill?: PCRAssemblyShiftPrefill | null;
  /** Assembly page: shared records for the production day. */
  assemblyContext?: AssemblyWorkflowContext | null;
  /** Records view/edit of a PCR: stored source line (and reference lines in Edit). */
  pcrSource?: PcrSourceInfo | null;
  /** False while this form's department tab is hidden. */
  panelActive?: boolean;
  /** Assembly tabs reload PCR shift defect inputs when that tab is shown. */
  syncShiftDefectsOnActivate?: boolean;
}

export function DedicatedFormRenderer({
  formId,
  formName,
  formVersionId,
  fields,
  prefillValues,
  workerNames = [],
  nurseNames = [],
  pcrShiftPrefill = null,
  assemblyContext = null,
  pcrSource = null,
  panelActive = true,
  syncShiftDefectsOnActivate = false,
  mode,
  submissionId,
  initialStatus,
  initialValuesByLabel,
  backHref,
  statusOverride,
  expectedUpdatedAt,
  stayOnPageAfterSave,
  lockProductionDate,
  lockProductionLine,
  defectsDerived,
  lineKey,
  pmbMetadata,
}: DedicatedFormRendererProps) {
  const editProps: DedicatedFormEditProps = {
    mode,
    submissionId,
    initialStatus,
    initialValuesByLabel,
    backHref,
    statusOverride,
    expectedUpdatedAt,
    stayOnPageAfterSave,
    lockProductionDate,
    lockProductionLine,
    defectsDerived,
    lineKey,
    pmbMetadata,
  };
  const isCreate = mode === undefined || mode === "create";

  switch (formName) {
    case MOLDING_TALLY_SHEET_NAME:
      return (
        <MoldingTallySheetForm
          formId={formId}
          formVersionId={formVersionId}
          fields={fields}
        />
      );
    case PMCR_FORM_NAME:
      return <PMCRForm formId={formId} formVersionId={formVersionId} fields={fields} />;
    case MANAGEMENT_BOARD_FORM_NAME:
      return (
        <ManagementBoardForm
          formId={formId}
          formVersionId={formVersionId}
          fields={fields}
          workerNames={workerNames}
          {...editProps}
        />
      );
    case DEFECT_LOSS_REPORT_FORM_NAME:
      return (
        <DefectLossReportForm
          formId={formId}
          formVersionId={formVersionId}
          fields={fields}
          prefillValues={prefillValues}
          nurseNames={nurseNames}
          {...editProps}
        />
      );
    case PCR_ASSEMBLY_FORM_NAME:
      if (assemblyContext && isCreate) {
        return (
          <PcrAssemblyWorkflow
            formId={formId}
            formVersionId={formVersionId}
            fields={fields}
            workerNames={workerNames}
            nurseNames={nurseNames}
            context={assemblyContext}
            active={panelActive}
            syncShiftDefectsOnActivate={syncShiftDefectsOnActivate}
          />
        );
      }
      return (
        <PCRAssemblyForm
          formId={formId}
          formVersionId={formVersionId}
          fields={fields}
          shiftPrefill={pcrShiftPrefill}
          workerNames={workerNames}
          nurseNames={nurseNames}
          sourcePanel={
            pcrSource && !isCreate ? (
              <PcrSourcePanel source={pcrSource} mode={mode === "edit" ? "edit" : "view"} />
            ) : undefined
          }
          active={panelActive}
          syncShiftDefectsOnActivate={syncShiftDefectsOnActivate}
          defectRefreshSource={
            pcrSource
              ? {
                  productionDayKey: pcrSource.productionDayKey,
                  sourceLineKey: pcrSource.sourceLineKey,
                }
              : null
          }
          {...editProps}
        />
      );
    default:
      return (
        <div className="flex flex-col items-center justify-center gap-4 p-12 text-center">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            No embedded renderer for &quot;{formName}&quot;.
          </p>
          <ButtonLink href={`/forms/${formId}/fill`}>Open Fill Page</ButtonLink>
        </div>
      );
  }
}
