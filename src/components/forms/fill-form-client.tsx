"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createSubmissionAction } from "@/lib/actions/submission.actions";
import { DynamicFormRenderer } from "@/components/forms/dynamic-form-renderer";
import { AppHeader, PageCard, PageContent } from "@/components/layout/app-header";

type FillFormClientProps = {
  formId: string;
  formName: string;
  formVersionId: string;
  fields: {
    id: string;
    label: string;
    fieldType: import("@prisma/client").FieldType;
    isRequired: boolean;
    options: { value: string; label: string }[];
    validationRules: {
      minValue: number | null;
      maxValue: number | null;
      regexPattern: string | null;
      errorMessage: string | null;
    }[];
  }[];
};

export function FillFormClient({
  formId,
  formVersionId,
  fields,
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
      <PageCard className="max-w-2xl">
        <DynamicFormRenderer
          fields={fields}
          onSubmit={handleSubmit}
          submitLabel="Submit"
        />
      </PageCard>
    </PageContent>
  );
}
