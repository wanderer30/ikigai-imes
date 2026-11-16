"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SubmissionStatus } from "@prisma/client";
import { toast } from "sonner";
import { updateSubmissionAction } from "@/lib/actions/submission.actions";
import { submissionValuesToFormValues } from "@/lib/services/dynamic-form.schema";
import type { FormSectionWithFields } from "@/lib/services/form-sections";
import { DynamicFormRenderer } from "@/components/forms/dynamic-form-renderer";
import { DedicatedFormRenderer } from "@/components/forms/DedicatedFormRenderer";
import {
  BackLink,
  AppHeader,
  PageCard,
  PageContent,
} from "@/components/layout/app-header";
import { SubmissionStatusBadge } from "@/components/records/SubmissionStatusBadge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { submissionStatusLabels } from "@/lib/constants";
import type { MetadataResolution } from "@/lib/assembly/pmb-metadata";
import { isAssemblyDedicatedForm, type PcrSourceInfo } from "@/lib/types/dedicated-form-edit";

type EditSubmissionClientProps = {
  submissionId: string;
  formId: string;
  formVersionId: string;
  formName: string;
  initialStatus: SubmissionStatus;
  sections: FormSectionWithFields[];
  values: { fieldId: string; value: string }[];
  isAdmin: boolean;
  backHref: string;
  expectedUpdatedAt?: string;
  defectsDerived?: boolean;
  pcrSource?: PcrSourceInfo | null;
  pmbMetadata?: MetadataResolution | null;
};

export function EditSubmissionClient({
  submissionId,
  formId,
  formVersionId,
  formName,
  initialStatus,
  sections,
  values,
  isAdmin,
  backHref,
  expectedUpdatedAt,
  defectsDerived,
  pcrSource = null,
  pmbMetadata = null,
}: EditSubmissionClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);

  const useDedicatedForm = isAssemblyDedicatedForm(formName);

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

  const dedicatedFields = useMemo(
    () =>
      sections.flatMap((s) =>
        s.fields.map((f) => ({
          id: f.id!,
          label: f.label,
        })),
      ),
    [sections],
  );

  const initialValuesByLabel = useMemo(() => {
    const labelByFieldId = new Map(
      sections.flatMap((s) => s.fields.map((f) => [f.id!, f.label] as const)),
    );
    const byLabel: Record<string, string> = {};
    for (const { fieldId, value } of values) {
      const label = labelByFieldId.get(fieldId);
      if (label) byLabel[label] = value;
    }
    return byLabel;
  }, [sections, values]);

  async function handleSubmit(
    formValues: { fieldId: string; value: string | number | boolean | null }[],
  ) {
    const result = await updateSubmissionAction(submissionId, formId, {
      status: isAdmin ? status : initialStatus,
      baseStatus: initialStatus,
      values: formValues,
    });

    if (!result.success) {
      toast.error(result.error ?? "Update failed");
      return;
    }

    toast.success("Record updated");
    router.push(backHref);
  }

  return (
    <PageContent>
      <BackLink href={backHref}>Back</BackLink>
      <AppHeader description="Update submission values" />
      <PageCard className={useDedicatedForm ? "mx-auto max-w-[1400px]" : "mx-auto max-w-5xl"}>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <SubmissionStatusBadge status={initialStatus} />
            {initialStatus === SubmissionStatus.NEEDS_REVISION ? (
              <p className="text-sm text-orange-700 dark:text-orange-400">
                This form was returned for revision. Please update and resubmit.
              </p>
            ) : null}
          </div>

          {isAdmin ? (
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
          ) : null}

          {useDedicatedForm ? (
            <DedicatedFormRenderer
              formId={formId}
              formName={formName}
              formVersionId={formVersionId}
              fields={dedicatedFields}
              mode="edit"
              submissionId={submissionId}
              initialStatus={initialStatus}
              initialValuesByLabel={initialValuesByLabel}
              backHref={backHref}
              statusOverride={status}
              expectedUpdatedAt={expectedUpdatedAt}
              defectsDerived={defectsDerived}
              pcrSource={pcrSource}
              pmbMetadata={pmbMetadata}
            />
          ) : (
            <DynamicFormRenderer
              sections={sections}
              defaultValues={submissionValuesToFormValues(flatFields, values)}
              onSubmit={handleSubmit}
              submitLabel="Save Changes"
              onCancel={() => router.push(backHref)}
            />
          )}
        </div>
      </PageCard>
    </PageContent>
  );
}
