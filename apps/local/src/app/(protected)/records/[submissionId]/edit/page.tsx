import { notFound, redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { canEditSubmission } from "@/lib/submission-access";
import { getSubmissionById } from "@/lib/services/submission.service";
import { groupVersionIntoSections } from "@/lib/services/form-sections";
import { createLogger } from "@/lib/logger";
import { requireAuth } from "@/lib/session";
import { getPcrRecordSource } from "@/lib/services/assembly-shared-records.service";
import { getDlrV2Context, isReportOwnedBoard } from "@/lib/services/pmb-defect-projection.service";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { EditSubmissionClient } from "@/components/submissions/edit-submission-client";
import { assemblyReturnHref } from "@/lib/assembly/assembly-forms-ui";
import { formatLineLabel } from "@/lib/assembly/shared-records";
import type { MetadataResolution } from "@/lib/assembly/pmb-metadata";
import { decorateAssemblyMetadata } from "@/lib/services/defect-loss-report.service";

type PageProps = {
  params: Promise<{ submissionId: string }>;
  searchParams: Promise<{ returnTo?: string | string[] }>;
};

const log = createLogger("records.edit");

export default async function EditRecordPage({ params, searchParams }: PageProps) {
  const session = await requireAuth();
  const { submissionId } = await params;
  const { returnTo } = await searchParams;
  const requestedReturn = Array.isArray(returnTo) ? returnTo[0] : returnTo;

  let submission;
  try {
    submission = await getSubmissionById(submissionId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error("Failed to load submission edit page", {
      submissionId,
      errorMessage: message,
      err: error instanceof Error ? error : { message },
    });
    throw error;
  }

  if (!submission) notFound();

  if (!canEditSubmission(submission, session.user.id, session.user.role)) {
    redirect(`/records/${submissionId}`);
  }

  const formId = submission.formVersion.formId;
  const formVersionId = submission.formVersionId;
  const formName = submission.formVersion.form.name;
  const sections = groupVersionIntoSections(submission.formVersion);

  const defectsDerived =
    formName === MANAGEMENT_BOARD_FORM_NAME
      ? isReportOwnedBoard(
          { storedProductionDayKey: submission.productionDayKey },
          await getDlrV2Context(),
        )
      : false;
  const isSharedRecord =
    formName === PCR_ASSEMBLY_FORM_NAME || formName === DEFECT_LOSS_REPORT_FORM_NAME;
  const pcrSource =
    formName === PCR_ASSEMBLY_FORM_NAME
      ? await getPcrRecordSource(submission, { includeLines: true })
      : null;
  const metadataForm =
    formName === PCR_ASSEMBLY_FORM_NAME ? "pcr" : formName === DEFECT_LOSS_REPORT_FORM_NAME ? "dlr" : null;
  let pmbMetadata: MetadataResolution | null = null;
  let values = submission.values.map((v) => ({ fieldId: v.fieldId, value: v.value }));
  if (metadataForm) {
    const labelById = new Map(submission.formVersion.fields.map((field) => [field.id, field.label]));
    const valuesByLabel: Record<string, string> = {};
    for (const row of values) {
      const label = labelById.get(row.fieldId);
      if (label) valuesByLabel[label] = row.value ?? "";
    }
    const decorated = await decorateAssemblyMetadata({
      productionDayKey: submission.productionDayKey,
      lineKey: submission.productionLineKey,
      valuesByLabel,
      form: metadataForm,
      lineFallback: formatLineLabel(submission.productionLineKey),
    });
    pmbMetadata = decorated.metadata;
    values = values.map((row) => {
      const label = labelById.get(row.fieldId);
      if (!label || decorated.valuesByLabel[label] === undefined) return row;
      return { ...row, value: decorated.valuesByLabel[label] };
    });
  }

  return (
    <EditSubmissionClient
      submissionId={submission.id}
      formId={formId}
      formVersionId={formVersionId}
      formName={formName}
      initialStatus={submission.status}
      sections={sections}
      values={values}
      isAdmin={session.user.role === UserRole.ADMIN}
      backHref={assemblyReturnHref(requestedReturn) ?? `/records/${submissionId}`}
      expectedUpdatedAt={isSharedRecord ? submission.updatedAt.toISOString() : undefined}
      defectsDerived={defectsDerived}
      pcrSource={pcrSource}
      pmbMetadata={pmbMetadata}
    />
  );
}
