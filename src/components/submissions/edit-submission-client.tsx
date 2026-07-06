"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SubmissionStatus } from "@prisma/client";
import { toast } from "sonner";
import { updateSubmissionAction } from "@/lib/actions/submission.actions";
import { submissionStatusLabels } from "@/lib/constants";
import { submissionValuesToFormValues } from "@/lib/services/dynamic-form.schema";
import type { FormSectionWithFields } from "@/lib/services/form-sections";
import { DynamicFormRenderer } from "@/components/forms/dynamic-form-renderer";
import { AppHeader, PageCard, PageContent } from "@/components/layout/app-header";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type EditSubmissionClientProps = {
  submissionId: string;
  formId: string;
  formName: string;
  initialStatus: SubmissionStatus;
  sections: FormSectionWithFields[];
  values: { fieldId: string; value: string }[];
};

export function EditSubmissionClient({
  submissionId,
  formId,
  initialStatus,
  sections,
  values,
}: EditSubmissionClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);

  const flatFields = sections.flatMap((s) =>
    s.fields.map((f) => ({
      id: f.id!,
      label: f.label,
      fieldType: f.fieldType,
      isRequired: f.isRequired,
      options: (f.options ?? []).map((o) => ({ value: o.value, label: o.label })),
      validationRules: f.validation
        ? [
            {
              minValue: f.validation.minValue ?? null,
              maxValue: f.validation.maxValue ?? null,
              regexPattern: f.validation.regexPattern ?? null,
              errorMessage: f.validation.errorMessage ?? null,
            },
          ]
        : [],
    })),
  );

  async function handleSubmit(
    formValues: { fieldId: string; value: string | number | boolean | null }[],
  ) {
    const result = await updateSubmissionAction(submissionId, formId, {
      status,
      values: formValues,
    });

    if (!result.success) {
      toast.error(result.error ?? "Update failed");
      return;
    }

    toast.success("Record updated");
    router.push(`/forms/${formId}/records`);
  }

  return (
    <PageContent>
      <AppHeader description="Update submission values and status" />
      <PageCard className="mx-auto max-w-5xl">
        <div className="space-y-6">
          <div className="space-y-2">
            <Label>Status</Label>
            <Select
              value={status}
              onValueChange={(val) => setStatus(val as SubmissionStatus)}
            >
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(submissionStatusLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DynamicFormRenderer
            sections={sections}
            defaultValues={submissionValuesToFormValues(flatFields, values)}
            onSubmit={handleSubmit}
            submitLabel="Save Changes"
          />
        </div>
      </PageCard>
    </PageContent>
  );
}
