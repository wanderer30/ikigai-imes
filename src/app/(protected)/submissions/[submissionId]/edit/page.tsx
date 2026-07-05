import { notFound } from "next/navigation";
import { getSubmissionById } from "@/lib/services/submission.service";
import { EditSubmissionClient } from "@/components/submissions/edit-submission-client";

type PageProps = {
  params: Promise<{ submissionId: string }>;
  searchParams: Promise<{ formId?: string }>;
};

export default async function EditSubmissionPage({ params, searchParams }: PageProps) {
  const { submissionId } = await params;
  const { formId: queryFormId } = await searchParams;

  const submission = await getSubmissionById(submissionId);
  if (!submission) notFound();

  const formId = queryFormId ?? submission.formVersion.formId;

  return (
    <EditSubmissionClient
      submissionId={submission.id}
      formId={formId}
      formName={submission.formVersion.form.name}
      initialStatus={submission.status}
      fields={submission.formVersion.fields.map((f) => ({
        id: f.id,
        label: f.label,
        fieldType: f.fieldType,
        isRequired: f.isRequired,
        options: f.options.map((o) => ({ value: o.value, label: o.label })),
        validationRules: f.validationRules,
      }))}
      values={submission.values.map((v) => ({
        fieldId: v.fieldId,
        value: v.value,
      }))}
    />
  );
}
