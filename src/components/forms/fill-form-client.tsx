"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createSubmissionAction } from "@/lib/actions/submission.actions";
import type { FormSectionWithFields } from "@/lib/services/form-sections";
import { DynamicFormRenderer } from "@/components/forms/dynamic-form-renderer";
import { AppHeader, PageCard, PageContent } from "@/components/layout/app-header";

type FillFormClientProps = {
  formId: string;
  formName: string;
  formVersionId: string;
  sections: FormSectionWithFields[];
};

export function FillFormClient({
  formId,
  formVersionId,
  sections,
}: FillFormClientProps) {
  const router = useRouter();

  async function handleSubmit(
    values: { fieldId: string; value: string | number | boolean | null }[],
  ) {
    const result = await createSubmissionAction({
      formVersionId,
      values,
    });

    if (!result.success) {
      toast.error(result.error ?? "Submission failed");
      return;
    }

    toast.success("Form submitted successfully");
    router.push(`/forms/${formId}/records`);
  }

  return (
    <PageContent>
      <AppHeader description="Fill out and submit this form" />
      <PageCard className="mx-auto max-w-5xl">
        <DynamicFormRenderer sections={sections} onSubmit={handleSubmit} submitLabel="Submit" />
      </PageCard>
    </PageContent>
  );
}
