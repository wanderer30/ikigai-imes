"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FormStatus } from "@prisma/client";
import { toast } from "sonner";
import {
  publishFormAction,
  saveFormDraftAction,
} from "@/lib/actions/form.actions";
import { useFormBuilderStore } from "@/lib/stores/form-builder.store";
import { FormBuilder } from "@/components/forms/form-builder";
import { PageContent } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Input } from "@/components/ui/input";
import {
  getMoldingFillPath,
  MOLDING_TALLY_SHEET_NAME,
} from "@/lib/constants/molding-tally-sheet";
import { cn } from "@/lib/utils";
import { FileText } from "lucide-react";

type FormBuilderPageClientProps = {
  formId: string;
  formStatus: FormStatus;
  initialData: {
    name: string;
    description: string | null;
    fields: {
      id: string;
      label: string;
      fieldType: import("@prisma/client").FieldType;
      order: number;
      isRequired: boolean;
      options: { id: string; value: string; label: string; order: number }[];
      validationRules: {
        id: string;
        minValue: number | null;
        maxValue: number | null;
        regexPattern: string | null;
        errorMessage: string | null;
      }[];
    }[];
  };
  hasPublishedVersion: boolean;
  draftHasSubmissions: boolean;
};

function FormStatusBadge({ status }: { status: FormStatus }) {
  const isPublished = status === FormStatus.PUBLISHED;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        isPublished
          ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400"
          : "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400",
      )}
    >
      {status}
    </span>
  );
}

export function FormBuilderPageClient({
  formId,
  formStatus,
  initialData,
  hasPublishedVersion,
  draftHasSubmissions,
}: FormBuilderPageClientProps) {
  const router = useRouter();
  const loadFromForm = useFormBuilderStore((s) => s.loadFromForm);
  const toPayload = useFormBuilderStore((s) => s.toPayload);
  const name = useFormBuilderStore((s) => s.name);
  const setName = useFormBuilderStore((s) => s.setName);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    loadFromForm({
      name: initialData.name,
      description: initialData.description,
      fields: initialData.fields.map((f) => ({
        id: f.id,
        label: f.label,
        fieldType: f.fieldType,
        order: f.order,
        isRequired: f.isRequired,
        options: f.options.map((o) => ({
          id: o.id,
          value: o.value,
          label: o.label,
          order: o.order,
        })),
        validation: f.validationRules[0]
          ? {
              id: f.validationRules[0].id,
              minValue: f.validationRules[0].minValue,
              maxValue: f.validationRules[0].maxValue,
              regexPattern: f.validationRules[0].regexPattern,
              errorMessage: f.validationRules[0].errorMessage,
            }
          : null,
      })),
    });
  }, [initialData, loadFromForm]);

  async function handleSave() {
    setSaving(true);
    const payload = toPayload();
    const result = await saveFormDraftAction(formId, payload);
    setSaving(false);

    if (!result.success) {
      toast.error(result.error ?? "Failed to save");
      return;
    }

    toast.success("Draft saved");
    router.refresh();
  }

  async function handlePublish() {
    setPublishing(true);
    const payload = toPayload();
    const saveResult = await saveFormDraftAction(formId, payload);
    if (!saveResult.success) {
      setPublishing(false);
      toast.error(saveResult.error ?? "Failed to save before publish");
      return;
    }

    const result = await publishFormAction(formId);
    setPublishing(false);

    if (!result.success) {
      toast.error(result.error ?? "Failed to publish");
      return;
    }

    toast.success("Form published");
    router.refresh();
  }

  const canEditDraft = !draftHasSubmissions;

  return (
    <>
      <div className="no-print sticky top-0 z-10 border-b border-gray-200 bg-white px-6 py-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canEditDraft || formStatus === FormStatus.PUBLISHED}
              className="max-w-md border-none bg-transparent text-xl font-semibold shadow-none focus-visible:ring-0 dark:bg-transparent"
              placeholder="Form name"
            />
            <FormStatusBadge status={formStatus} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {formStatus === FormStatus.PUBLISHED &&
            initialData.name === MOLDING_TALLY_SHEET_NAME ? (
              <ButtonLink
                variant="outline"
                href={getMoldingFillPath(formId)}
                className="border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
              >
                <FileText className="mr-2 h-4 w-4" />
                Fill Out
              </ButtonLink>
            ) : null}
            {canEditDraft ? (
              <>
                <Button variant="outline" onClick={handleSave} disabled={saving}>
                  {saving ? "Saving..." : "Save Draft"}
                </Button>
                <Button
                  onClick={handlePublish}
                  disabled={publishing}
                  className="bg-blue-600 text-white hover:bg-blue-700"
                >
                  {publishing
                    ? "Publishing..."
                    : hasPublishedVersion
                      ? "Publish New Version"
                      : "Publish"}
                </Button>
              </>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Current draft has submissions and cannot be edited
              </p>
            )}
          </div>
        </div>
      </div>
      <PageContent>
        <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">
          Design fields and validation rules, then publish.
        </p>
        <FormBuilder
          readOnly={!canEditDraft}
          formStatus={canEditDraft ? formStatus : FormStatus.PUBLISHED}
        />
      </PageContent>
    </>
  );
}
