"use client";

import { useState } from "react";
import { FieldType } from "@prisma/client";
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import type { SimpleField } from "@/components/forms/simple-builder/useSimpleFormWizard";
import {
  QUICK_ADD_SUGGESTIONS,
  SIMPLE_FIELD_TYPES,
} from "@/lib/constants/simple-builder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { FileText } from "lucide-react";

type Step2FieldsProps = {
  fields: SimpleField[];
  onAddField: () => void;
  onRemoveField: (id: string) => void;
  onUpdateField: (id: string, updates: Partial<SimpleField>) => void;
  onMoveUp: (id: string) => void;
  onMoveDown: (id: string) => void;
  onAddQuickField: (suggestion: (typeof QUICK_ADD_SUGGESTIONS)[number]) => void;
  onAddOption: (fieldId: string, option: string) => void;
  onRemoveOption: (fieldId: string, option: string) => void;
  onBack: () => void;
  onNext: () => void;
};

function getTypeSelectValue(field: SimpleField): string {
  if (field.isTime) return "TIME";
  return field.fieldType;
}

export function Step2Fields({
  fields,
  onAddField,
  onRemoveField,
  onUpdateField,
  onMoveUp,
  onMoveDown,
  onAddQuickField,
  onAddOption,
  onRemoveOption,
  onBack,
  onNext,
}: Step2FieldsProps) {
  const [optionDrafts, setOptionDrafts] = useState<Record<string, string>>({});

  function handleTypeChange(field: SimpleField, value: string) {
    if (value === "TIME") {
      onUpdateField(field.id, { fieldType: FieldType.TEXT, isTime: true, options: [] });
      return;
    }
    const type = value as FieldType;
    onUpdateField(field.id, {
      fieldType: type,
      isTime: false,
      options: type === FieldType.DROPDOWN ? field.options : [],
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <FileText className="mt-0.5 size-6 text-primary" />
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            What information do you need to collect?
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Add each piece of information below.
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border">
        <div className="hidden grid-cols-[auto_1fr_180px_auto_auto] gap-2 border-b border-border bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid">
          <span />
          <span>Field Name</span>
          <span>Type</span>
          <span className="text-center">Req.</span>
          <span />
        </div>

        <div className="divide-y divide-border">
          {fields.map((field, index) => (
            <div key={field.id} className="space-y-3 px-3 py-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_1fr_180px_auto_auto] sm:items-center">
                <div className="flex items-center gap-1">
                  <GripVertical className="hidden size-4 text-muted-foreground sm:block" />
                  <div className="flex sm:flex-col">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={index === 0}
                      onClick={() => onMoveUp(field.id)}
                      aria-label="Move up"
                    >
                      <ChevronUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={index === fields.length - 1}
                      onClick={() => onMoveDown(field.id)}
                      aria-label="Move down"
                    >
                      <ChevronDown className="size-4" />
                    </Button>
                  </div>
                </div>

                <Input
                  value={field.label}
                  onChange={(e) => onUpdateField(field.id, { label: e.target.value })}
                  placeholder="Field name"
                  className="h-9"
                />

                <Select
                  value={getTypeSelectValue(field)}
                  onValueChange={(v) => v && handleTypeChange(field, v)}
                >
                  <SelectTrigger className="h-9 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SIMPLE_FIELD_TYPES.map((opt) => (
                      <SelectItem
                        key={`${opt.type}-${opt.label}`}
                        value={opt.label === "Time" ? "TIME" : opt.type}
                      >
                        <span className="flex items-center gap-2">
                          <opt.icon className="size-3.5 text-muted-foreground" />
                          {opt.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateField(field.id, { isRequired: !field.isRequired })
                  }
                  className="flex justify-center"
                  title={field.isRequired ? "Required" : "Optional"}
                >
                  <Star
                    className={cn(
                      "size-5",
                      field.isRequired
                        ? "fill-primary text-primary"
                        : "text-muted-foreground",
                    )}
                  />
                </button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => onRemoveField(field.id)}
                  aria-label="Remove field"
                >
                  <Trash2 className="size-4 text-muted-foreground" />
                </Button>
              </div>

              {field.fieldType === FieldType.DROPDOWN ? (
                <div className="ml-0 space-y-2 rounded-md bg-muted/30 p-3 sm:ml-10">
                  <p className="text-xs font-medium text-muted-foreground">Dropdown options</p>
                  <div className="flex flex-wrap gap-2">
                    {field.options.map((opt) => (
                      <span
                        key={opt}
                        className="inline-flex items-center gap-1 rounded-full bg-background px-2.5 py-1 text-xs border border-border"
                      >
                        {opt}
                        <button
                          type="button"
                          onClick={() => onRemoveOption(field.id, opt)}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={optionDrafts[field.id] ?? ""}
                      onChange={(e) =>
                        setOptionDrafts((d) => ({ ...d, [field.id]: e.target.value }))
                      }
                      placeholder="Add option (e.g. Pass)"
                      className="h-8 text-sm"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          onAddOption(field.id, optionDrafts[field.id] ?? "");
                          setOptionDrafts((d) => ({ ...d, [field.id]: "" }));
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        onAddOption(field.id, optionDrafts[field.id] ?? "");
                        setOptionDrafts((d) => ({ ...d, [field.id]: "" }));
                      }}
                    >
                      Add
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <Button type="button" variant="outline" onClick={onAddField}>
        <Plus className="mr-2 size-4" />
        Add Field
      </Button>

      <div>
        <p className="mb-2 text-xs text-muted-foreground">Quick add:</p>
        <div className="flex flex-wrap gap-2">
          {QUICK_ADD_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion.label}
              type="button"
              onClick={() => onAddQuickField(suggestion)}
              className="cursor-pointer rounded-full bg-muted px-3 py-1 text-sm text-foreground transition-colors hover:bg-primary/10"
            >
              {suggestion.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          ← Back
        </Button>
        <Button type="button" onClick={onNext}>
          Next →
        </Button>
      </div>
    </div>
  );
}
