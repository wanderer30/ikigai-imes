import { notFound, redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { canEditSubmission } from "@/lib/submission-access";
import { getSubmissionById } from "@/lib/services/submission.service";
import { groupVersionIntoSections } from "@/lib/services/form-sections";
import { requireAuth } from "@/lib/session";
import { EditSubmissionClient } from "@/components/submissions/edit-submission-client";

type PageProps = {
  params: Promise<{ submissionId: string }>;
};

export default async function EditRecordPage({ params }: PageProps) {
  const session = await requireAuth();
  const { submissionId } = await params;

  const submission = await getSubmissionById(submissionId);
  if (!submission) notFound();

  if (
    !canEditSubmission(submission, session.user.id, session.user.role)
  ) {
    redirect(`/records/${submissionId}`);
  }

  const formId = submission.formVersion.formId;
  const sections = groupVersionIntoSections(submission.formVersion);

  return (
    <EditSubmissionClient
      submissionId={submission.id}
      formId={formId}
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
