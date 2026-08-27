import { notFound, redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { canEditSubmission } from "@/lib/submission-access";
import { getSubmissionById } from "@/lib/services/submission.service";
import { groupVersionIntoSections } from "@/lib/services/form-sections";
import { createLogger } from "@/lib/logger";
import { requireAuth } from "@/lib/session";
import { EditSubmissionClient } from "@/components/submissions/edit-submission-client";

type PageProps = {
  params: Promise<{ submissionId: string }>;
};

const log = createLogger("records.edit");

export default async function EditRecordPage({ params }: PageProps) {
  const session = await requireAuth();
  const { submissionId } = await params;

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
  const sections = groupVersionIntoSections(submission.formVersion);

  return (
    <EditSubmissionClient
      submissionId={submission.id}
      formId={formId}
      formVersionId={formVersionId}
      formName={submission.formVersion.form.name}
      initialStatus={submission.status}
      sections={sections}
      values={submission.values.map((v) => ({
        fieldId: v.fieldId,
        value: v.value,
      }))}
      isAdmin={session.user.role === UserRole.ADMIN}
      backHref={`/records/${submissionId}`}
    />
  );
}
