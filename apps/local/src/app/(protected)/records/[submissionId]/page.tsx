import { notFound } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  getSubmissionById,
  getSubmissionDetail,
} from "@/lib/services/submission.service";
import { canViewSubmission } from "@/lib/submission-access";
import type { MetadataResolution } from "@/lib/assembly/pmb-metadata";
import { formatLineLabel } from "@/lib/assembly/shared-records";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { decorateAssemblyMetadata } from "@/lib/services/defect-loss-report.service";
import { isAssemblyDedicatedForm, type PcrSourceInfo } from "@/lib/types/dedicated-form-edit";
import { getPcrRecordSource } from "@/lib/services/assembly-shared-records.service";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { createLogger } from "@/lib/logger";
import { requireAuth } from "@/lib/session";
import { SubmissionDetailPageClient } from "@/components/records/submission-detail-page-client";

type PageProps = {
  params: Promise<{ submissionId: string }>;
};

const log = createLogger("records.detail");

export default async function SubmissionDetailPage({ params }: PageProps) {
  const session = await requireAuth();
  const { submissionId } = await params;

  try {
    const detail = await getSubmissionDetail(
      submissionId,
      session.user.id,
      session.user.role,
    );

    let paperView: {
      formId: string;
      formVersionId: string;
      formName: string;
      fields: { id: string; label: string }[];
      initialValuesByLabel: Record<string, string>;
      pcrSource: PcrSourceInfo | null;
      pmbMetadata: MetadataResolution | null;
    } | null = null;

    if (isAssemblyDedicatedForm(detail.formName)) {
      const submission = await getSubmissionById(submissionId);
      if (
        submission &&
        canViewSubmission(submission, session.user.id, session.user.role)
      ) {
        const fields = submission.formVersion.fields.map((f) => ({
          id: f.id,
          label: f.label,
        }));
        const labelByFieldId = new Map(fields.map((f) => [f.id, f.label]));
        const storedByLabel: Record<string, string> = {};
        for (const row of submission.values) {
          const label = labelByFieldId.get(row.fieldId);
          if (label) storedByLabel[label] = row.value;
        }
        const formName = submission.formVersion.form.name;
        const metadataForm =
          formName === PCR_ASSEMBLY_FORM_NAME
            ? "pcr"
            : formName === DEFECT_LOSS_REPORT_FORM_NAME
              ? "dlr"
              : null;
        const decorated = metadataForm
          ? await decorateAssemblyMetadata({
              productionDayKey: submission.productionDayKey,
              lineKey: submission.productionLineKey,
              valuesByLabel: storedByLabel,
              form: metadataForm,
              lineFallback: formatLineLabel(submission.productionLineKey),
            })
          : null;
        paperView = {
          formId: submission.formVersion.formId,
          formVersionId: submission.formVersionId,
          formName,
          fields,
          initialValuesByLabel: decorated?.valuesByLabel ?? storedByLabel,
          pmbMetadata: decorated?.metadata ?? null,
          pcrSource:
            submission.formVersion.form.name === PCR_ASSEMBLY_FORM_NAME
              ? await getPcrRecordSource(submission, { includeLines: false })
              : null,
        };
      }
    }

    return (
      <SubmissionDetailPageClient
        detail={detail}
        isAdmin={session.user.role === UserRole.ADMIN}
        currentUserId={session.user.id}
        paperView={paperView}
      />
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (
      message === "Submission not found" ||
      message === "You do not have permission to view this submission"
    ) {
      notFound();
    }
    log.error("Failed to load submission detail", {
      submissionId,
      errorMessage: message,
      err: error instanceof Error ? error : { message },
    });
    throw error;
  }
}
