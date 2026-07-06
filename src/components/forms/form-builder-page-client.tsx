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
import type { FormSectionWithFields } from "@/lib/services/form-sections";
import { FormBuilderClient } from "@/components/forms/builder/FormBuilderClient";
import { PageContent } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Input } from "@/components/ui/input";
import { getDedicatedFillPath, getPublishedFormPath } from "@/lib/constants/form-routing";
import { cn } from "@/lib/utils";
import { statusBadge, surfaces } from "@/lib/ui/theme";
import { FileText } from "lucide-react";

type FormBuilderPageClientProps = {
  formId: string;
  formStatus: FormStatus;
  hasUnpublishedDraft: boolean;
  initialData: {
    name: string;
    description: string | null;
    sections: FormSectionWithFields[];
  };
  hasPublishedVersion: boolean;
  draftHasSubmissions: boolean;
};

function FormStatusBadge({ status }: { status: FormStatus }) {
  const isPublished = status === FormStatus.PUBLISHED;
  return (
    <span className={statusBadge(isPublished ? "primary" : "muted")}>{status}</span>
  );
}

export function FormBuilderPageClient({
  formId,
  formStatus,
  hasUnpublishedDraft,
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
      sections: initialData.sections,
    });
  }, [formId, initialData, loadFromForm]);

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
    router.push(getPublishedFormPath(name, formId));
  }

  const canEditDraft = !draftHasSubmissions;
  const canEditBuilder =
    canEditDraft && (formStatus === FormStatus.DRAFT || hasUnpublishedDraft);
  const builderFormStatus =
    hasUnpublishedDraft || formStatus === FormStatus.DRAFT
      ? FormStatus.DRAFT
      : formStatus;

  return (
    <>
      <div className={cn("no-print sticky top-0 z-10 border-b px-6 py-4", surfaces.panel, surfaces.panelBorder)}>
        <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canEditBuilder}
              className="max-w-md border-none bg-transparent text-xl font-semibold shadow-none focus-visible:ring-0 dark:bg-transparent"
              placeholder="Form name"
            />
            <FormStatusBadge
              status={
                hasUnpublishedDraft && formStatus === FormStatus.PUBLISHED
                  ? FormStatus.DRAFT
                  : formStatus
              }
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {formStatus === FormStatus.PUBLISHED && getDedicatedFillPath(initialData.name, formId) ? (
              <ButtonLink
                variant="outline"
                href={getDedicatedFillPath(initialData.name, formId)!}
                className="border-primary text-primary"
              >
                <FileText className="mr-2 h-4 w-4" />
                Fill Out
              </ButtonLink>
            ) : null}
            {canEditBuilder ? (
              <>
                <Button variant="outline" onClick={handleSave} disabled={saving}>
                  {saving ? "Saving..." : "Save Draft"}
                </Button>
                <Button
                  onClick={handlePublish}
                  disabled={publishing}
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
        <p className="mb-6 text-sm text-slate-500 dark:text-slate-400">
          Add fields below. Use quick-add buttons or &quot;Add field&quot; at the bottom of the list.
        </p>
        <FormBuilderClient
          readOnly={!canEditBuilder}
          formStatus={builderFormStatus}
        />
      </PageContent>
    </>
  );
}
