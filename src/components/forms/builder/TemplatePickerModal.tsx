"use client";

import { useState } from "react";
import {
  ClipboardCheck,
  ClipboardList,
  Clock,
  Factory,
  FilePlus,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { createFormFromTemplateAction } from "@/lib/actions/form.actions";
import type { PublishedFormTemplate } from "@/lib/services/form.service";
import {
  countTemplateFields,
  countTemplateSections,
  FORM_TEMPLATES,
  type FormTemplate,
} from "@/lib/templates/form-templates";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";

const TEMPLATE_ICONS: Record<FormTemplate["icon"], LucideIcon> = {
  FilePlus,
  ClipboardList,
  ClipboardCheck,
  Factory,
  Clock,
};

type TemplatePickerModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publishedForms: PublishedFormTemplate[];
};

type TemplateCardProps = {
  icon: LucideIcon;
  name: string;
  description: string;
  sectionCount: number;
  fieldCount: number;
  loading: boolean;
  onUse: () => void;
};

function TemplateCard({
  icon: Icon,
  name,
  description,
  sectionCount,
  fieldCount,
  loading,
  onUse,
}: TemplateCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-lg border border-border bg-card p-4 transition-all",
        "hover:border-primary/50 hover:shadow-md",
      )}
    >
      <Icon className="mb-3 size-8 text-primary" aria-hidden />
      <h3 className="font-heading text-sm font-semibold text-foreground">{name}</h3>
      <p className="mt-1 flex-1 text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
      <p className="mt-3 text-xs text-muted-foreground">
        {sectionCount} section{sectionCount === 1 ? "" : "s"} · {fieldCount} field
        {fieldCount === 1 ? "" : "s"}
      </p>
      <Button
        type="button"
        className="mt-4 w-full"
        size="sm"
        disabled={loading}
        onClick={onUse}
      >
        {loading ? "Creating..." : "Use Template"}
      </Button>
    </div>
  );
}

export function TemplatePickerModal({
  open,
  onOpenChange,
  publishedForms,
}: TemplatePickerModalProps) {
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  async function handleGenericTemplate(templateId: string) {
    setLoadingKey(`generic:${templateId}`);
    const result = await createFormFromTemplateAction(templateId);
    setLoadingKey(null);

    if (result && !result.success) {
      toast.error(result.error ?? "Failed to create form");
    }
  }

  async function handleExistingForm(sourceFormId: string) {
    setLoadingKey(`existing:${sourceFormId}`);
    const result = await createFormFromTemplateAction(undefined, sourceFormId);
    setLoadingKey(null);

    if (result && !result.success) {
      toast.error(result.error ?? "Failed to copy form");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[min(90vh,800px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
        showCloseButton
      >
        <DialogHeader className="border-b px-6 py-5">
          <DialogTitle className="font-heading text-lg">Choose a starting point</DialogTitle>
          <DialogDescription>
            Select a template to pre-fill the builder, or start from scratch
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[calc(min(90vh,800px)-5.5rem)]">
          <div className="space-y-8 px-6 py-5">
            <section>
              <h2 className="text-sm font-semibold text-foreground">Generic Templates</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Common form structures for manufacturing
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {FORM_TEMPLATES.map((template) => {
                  const Icon = TEMPLATE_ICONS[template.icon];
                  const key = `generic:${template.id}`;
                  return (
                    <TemplateCard
                      key={template.id}
                      icon={Icon}
                      name={template.name}
                      description={template.description}
                      sectionCount={countTemplateSections(template)}
                      fieldCount={countTemplateFields(template)}
                      loading={loadingKey === key}
                      onUse={() => handleGenericTemplate(template.id)}
                    />
                  );
                })}
              </div>
            </section>

            <section>
              <h2 className="text-sm font-semibold text-foreground">Based on Existing Forms</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Copy the structure of an already-built form
              </p>
              {publishedForms.length === 0 ? (
                <p className="mt-4 rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                  No published forms available yet
                </p>
              ) : (
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {publishedForms.map((form) => {
                    const key = `existing:${form.id}`;
                    return (
                      <TemplateCard
                        key={form.id}
                        icon={FilePlus}
                        name={form.name}
                        description="Copy sections and fields into a new draft form"
                        sectionCount={form.sectionCount}
                        fieldCount={form.fieldCount}
                        loading={loadingKey === key}
                        onUse={() => handleExistingForm(form.id)}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
