"use client";

import { FormStatus } from "@prisma/client";
import { Plus } from "lucide-react";
import { useFormBuilderStore } from "@/lib/stores/form-builder.store";
import { SectionCard } from "@/components/forms/builder/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

type FormBuilderClientProps = {
  readOnly?: boolean;
  formStatus?: FormStatus;
};

export function FormBuilderClient({ readOnly = false, formStatus }: FormBuilderClientProps) {
  const {
    name,
    description,
    sections,
    setName,
    setDescription,
    addSection,
  } = useFormBuilderStore();

  const disabled = readOnly || formStatus === FormStatus.PUBLISHED;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="form-name">Form Name</Label>
          <Input
            id="form-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={disabled}
            placeholder="e.g. Molding Tally Sheet"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="form-description">Description</Label>
          <Input
            id="form-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={disabled}
            placeholder="Optional description"
          />
        </div>
      </div>

      <Separator />

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-medium text-slate-900 dark:text-slate-100">Sections</h3>
          {!disabled ? (
            <Button type="button" variant="outline" size="sm" onClick={addSection}>
              <Plus className="mr-2 size-4" />
              Add Section
            </Button>
          ) : null}
        </div>

        {sections.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
            No sections yet.
            {!disabled ? (
              <Button type="button" variant="link" className="mt-2" onClick={addSection}>
                Add your first section
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            {sections.map((section, index) => (
              <SectionCard
                key={section.clientId}
                section={section}
                index={index}
                total={sections.length}
                disabled={disabled}
              />
            ))}
            {!disabled ? (
              <Button type="button" variant="outline" className="w-full" onClick={addSection}>
                <Plus className="mr-2 size-4" />
                Add Section
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
