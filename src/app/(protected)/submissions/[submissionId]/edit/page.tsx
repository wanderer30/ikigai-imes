import { notFound, redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { getSubmissionById } from "@/lib/services/submission.service";
import { groupVersionIntoSections } from "@/lib/services/form-sections";
import { EditSubmissionClient } from "@/components/submissions/edit-submission-client";

type PageProps = {
  params: Promise<{ submissionId: string }>;
  searchParams: Promise<{ formId?: string }>;
};

export default async function EditSubmissionPage({ params, searchParams }: PageProps) {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  const { submissionId } = await params;
  const { formId: queryFormId } = await searchParams;

  const submission = await getSubmissionById(submissionId);
  if (!submission) notFound();

  const formId = queryFormId ?? submission.formVersion.formId;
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
    />
  );
}
