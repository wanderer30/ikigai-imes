"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { submitWorkflowProcessAction } from "@/lib/actions/case.actions";
import { submissionValuesToFormValues } from "@/lib/services/dynamic-form.schema";
import type { FormSectionWithFields } from "@/lib/services/form-sections";
import { DynamicFormRenderer } from "@/components/forms/dynamic-form-renderer";
import { BackLink, AppHeader, PageCard, PageContent } from "@/components/layout/app-header";
import { cn } from "@/lib/utils";

type PreviousSummary = {
  processName: string;
  values: { label: string; value: string }[];
};

type ProcessFillClientProps = {
  workflowId: string;
  caseId: string;
  processId: string;
  processName: string;
  workflowName: string;
  formVersionId: string;
  sections: FormSectionWithFields[];
  prefillValues: Record<string, string>;
  previousSummaries: PreviousSummary[];
};

export function ProcessFillClient({
  workflowId,
  caseId,
  processId,
  processName,
  workflowName,
  formVersionId,
  sections,
  prefillValues,
  previousSummaries,
}: ProcessFillClientProps) {
  const router = useRouter();
  const [panelOpen, setPanelOpen] = useState(previousSummaries.length > 0);
  const [submitting, setSubmitting] = useState(false);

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

  const defaultValues = submissionValuesToFormValues(
    flatFields,
    Object.entries(prefillValues).map(([fieldId, value]) => ({ fieldId, value })),
  );

  async function handleSubmit(
    values: { fieldId: string; value: string | number | boolean | null }[],
  ) {
    setSubmitting(true);
    const result = await submitWorkflowProcessAction(caseId, processId, {
      formVersionId,
      values,
    });
    setSubmitting(false);

    if (!result.success) {
      toast.error(result.error ?? "Submission failed");
      return;
    }

    toast.success("Step completed");
    router.push(`/run/${workflowId}/cases/${caseId}`);
  }

  return (
    <PageContent>
      <BackLink href={`/run/${workflowId}/cases/${caseId}`}>
        Back to case
      </BackLink>
      <AppHeader
        description={`${workflowName} · ${processName}`}
      />

      <div className="flex flex-col gap-4 lg:flex-row">
        {previousSummaries.length > 0 ? (
          <div className="lg:w-72 lg:shrink-0">
            <button
              type="button"
              onClick={() => setPanelOpen((v) => !v)}
              className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium dark:border-gray-800 dark:bg-gray-900"
            >
              {panelOpen ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronRight className="size-4" />
              )}
              Previous Submissions
            </button>
            {panelOpen ? (
              <div className="mt-2 max-h-96 space-y-3 overflow-y-auto rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
                {previousSummaries.map((summary) => (
                  <div key={summary.processName}>
                    <p className="mb-1 text-xs font-semibold text-foreground">
                      {summary.processName}
                    </p>
                    <dl className="space-y-0.5 text-xs">
                      {summary.values.slice(0, 8).map((v) => (
                        <div key={v.label} className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">{v.label}</dt>
                          <dd className="truncate font-medium">{v.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <PageCard className={cn("flex-1", "mx-auto max-w-5xl")}>
          <DynamicFormRenderer
            sections={sections}
            defaultValues={defaultValues}
            onSubmit={handleSubmit}
            submitLabel={submitting ? "Submitting..." : "Complete Step"}
            onCancel={() => router.push(`/run/${workflowId}/cases/${caseId}`)}
          />
        </PageCard>
      </div>
    </PageContent>
  );
}
