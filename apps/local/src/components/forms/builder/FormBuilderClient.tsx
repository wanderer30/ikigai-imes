"use client";

import type { ComponentType } from "react";
import { FieldType, FormStatus } from "@prisma/client";
import {
  Calendar,
  CheckSquare,
  Hash,
  List,
  Plus,
  Text,
  AlignLeft,
} from "lucide-react";
import { fieldTypeLabels } from "@/lib/constants";
import { useFormBuilderStore } from "@/lib/stores/form-builder.store";
import { SectionCard } from "@/components/forms/builder/SectionCard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FormBuilderClientProps = {
  readOnly?: boolean;
  formStatus?: FormStatus;
};

const QUICK_FIELD_TYPES: {
  type: FieldType;
  icon: ComponentType<{ className?: string }>;
}[] = [
  { type: FieldType.TEXT, icon: Text },
  { type: FieldType.NUMBER, icon: Hash },
  { type: FieldType.DATE, icon: Calendar },
  { type: FieldType.TEXTAREA, icon: AlignLeft },
  { type: FieldType.DROPDOWN, icon: List },
  { type: FieldType.CHECKBOX, icon: CheckSquare },
];

export function FormBuilderClient({ readOnly = false, formStatus }: FormBuilderClientProps) {
  const sections = useFormBuilderStore((s) => s.sections);
  const addField = useFormBuilderStore((s) => s.addField);
  const addSection = useFormBuilderStore((s) => s.addSection);

  const disabled = readOnly || formStatus === FormStatus.PUBLISHED;
  const primarySection = sections[0];
  const isSimple = sections.length === 1 && primarySection?.columns === 1;

  function quickAdd(type: FieldType) {
    if (!primarySection) return;
    addField(primarySection.clientId, type, fieldTypeLabels[type]);
  }

  return (
    <div className="space-y-6">
      {!disabled && primarySection ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
            Add a field — pick a type:
          </p>
          <div className="flex flex-wrap gap-2">
            {QUICK_FIELD_TYPES.map(({ type, icon: Icon }) => (
              <Button
                key={type}
                type="button"
                variant="outline"
                size="sm"
                className="h-9 bg-white dark:bg-slate-900"
                onClick={() => quickAdd(type)}
              >
                <Icon className="mr-2 size-4 text-slate-500" />
                {fieldTypeLabels[type]}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-4">
        {sections.map((section, index) => (
          <SectionCard
            key={section.clientId}
            section={section}
            index={index}
            total={sections.length}
            disabled={disabled}
            simple={isSimple && index === 0}
          />
        ))}
      </div>

      {!disabled ? (
        <div className={cn("flex flex-col items-start gap-2 border-t border-slate-200 pt-4 dark:border-slate-700")}>
          <p className="text-xs text-slate-500">
            Need multiple groups or side-by-side columns? Add another section.
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={addSection}>
            <Plus className="mr-2 size-4" />
            Add section
          </Button>
        </div>
      ) : null}
    </div>
  );
}
