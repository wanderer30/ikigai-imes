import { notFound } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  getSubmissionById,
  getSubmissionDetail,
} from "@/lib/services/submission.service";
import { canViewSubmission } from "@/lib/submission-access";
import { isAssemblyDedicatedForm } from "@/lib/types/dedicated-form-edit";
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
        const initialValuesByLabel: Record<string, string> = {};
        for (const row of submission.values) {
          const label = labelByFieldId.get(row.fieldId);
          if (label) initialValuesByLabel[label] = row.value;
        }
        paperView = {
          formId: submission.formVersion.formId,
          formVersionId: submission.formVersionId,
          formName: submission.formVersion.form.name,
          fields,
          initialValuesByLabel,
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
