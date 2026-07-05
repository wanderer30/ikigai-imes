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
import { AppHeader } from "@/components/layout/app-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import {
  getMoldingFillPath,
  MOLDING_TALLY_SHEET_NAME,
} from "@/lib/constants/molding-tally-sheet";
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
      <AppHeader
        title={initialData.name || "Form Builder"}
        description="Design fields and validation rules, then publish"
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={formStatus === FormStatus.PUBLISHED ? "default" : "secondary"}>
              {formStatus}
            </Badge>
            {formStatus === FormStatus.PUBLISHED &&
            initialData.name === MOLDING_TALLY_SHEET_NAME ? (
              <ButtonLink variant="secondary" href={getMoldingFillPath(formId)}>
                <FileText className="mr-2 h-4 w-4" />
                Fill Out
              </ButtonLink>
            ) : null}
            {canEditDraft ? (
              <>
                <Button variant="outline" onClick={handleSave} disabled={saving}>
                  {saving ? "Saving..." : "Save Draft"}
                </Button>
                <Button onClick={handlePublish} disabled={publishing}>
                  {publishing ? "Publishing..." : hasPublishedVersion ? "Publish New Version" : "Publish"}
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Current draft has submissions and cannot be edited
              </p>
            )}
          </div>
        }
      />
      <div className="flex-1 overflow-auto p-6">
        <FormBuilder
          readOnly={!canEditDraft}
          formStatus={canEditDraft ? formStatus : FormStatus.PUBLISHED}
        />
      </div>
    </>
  );
}
