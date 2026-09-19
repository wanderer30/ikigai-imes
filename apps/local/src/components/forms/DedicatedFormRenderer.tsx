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
import { ButtonLink } from "@/components/ui/button-link";
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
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
  mode,
  submissionId,
  initialStatus,
  initialValuesByLabel,
  backHref,
  statusOverride,
  expectedUpdatedAt,
  stayOnPageAfterSave,
  lockProductionDate,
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
  };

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
      return (
        <PCRAssemblyForm
          formId={formId}
          formVersionId={formVersionId}
          fields={fields}
          shiftPrefill={pcrShiftPrefill}
          workerNames={workerNames}
          nurseNames={nurseNames}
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
