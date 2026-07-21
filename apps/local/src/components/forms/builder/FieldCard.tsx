"use client";

import { FieldType } from "@prisma/client";
import { ChevronDown, ChevronRight, ChevronUp, Plus, Settings2, Trash2 } from "lucide-react";
import { useState } from "react";
import { fieldTypeLabels } from "@/lib/constants";
import { cn } from "@/lib/utils";
import {
  useFormBuilderStore,
  type BuilderField,
} from "@/lib/stores/form-builder.store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function FieldOptionsEditor({
  field,
  sectionId,
  disabled,
}: {
  field: BuilderField;
  sectionId: string;
  disabled: boolean;
}) {
  const updateField = useFormBuilderStore((s) => s.updateField);

  if (field.fieldType !== FieldType.DROPDOWN && field.fieldType !== FieldType.CHECKBOX) {
    return null;
  }

  const options =
    field.options.length > 0 ? field.options : [{ value: "", label: "", order: 0 }];

  return (
    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
      <Label className="text-xs text-slate-500">Dropdown options</Label>
      {options.map((opt, idx) => (
        <div key={idx} className="flex gap-2">
          <Input
            placeholder="Value"
            value={opt.value}
            disabled={disabled}
            className="h-9"
            onChange={(e) => {
              const next = [...options];
              next[idx] = { ...next[idx], value: e.target.value };
              updateField(sectionId, field.clientId, { options: next });
            }}
          />
          <Input
            placeholder="Label"
            value={opt.label}
            disabled={disabled}
            className="h-9"
            onChange={(e) => {
              const next = [...options];
              next[idx] = { ...next[idx], label: e.target.value };
              updateField(sectionId, field.clientId, { options: next });
            }}
          />
        </div>
      ))}
      {!disabled ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            updateField(sectionId, field.clientId, {
              options: [...options, { value: "", label: "", order: options.length }],
            })
          }
        >
          <Plus className="mr-1 size-3" />
          Add option
        </Button>
      ) : null}
    </div>
  );
}

function ValidationEditor({
  field,
  sectionId,
  disabled,
}: {
  field: BuilderField;
  sectionId: string;
  disabled: boolean;
}) {
  const updateField = useFormBuilderStore((s) => s.updateField);
  const validation = field.validation ?? {
    minValue: null,
    maxValue: null,
    regexPattern: null,
    errorMessage: null,
  };

  return (
    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
      <Label className="text-xs text-slate-500">Validation (optional)</Label>
      {field.fieldType === FieldType.NUMBER ? (
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="number"
            placeholder="Min"
            disabled={disabled}
            className="h-9"
            value={validation.minValue ?? ""}
            onChange={(e) =>
              updateField(sectionId, field.clientId, {
                validation: {
                  ...validation,
                  minValue: e.target.value ? Number(e.target.value) : null,
                },
              })
            }
          />
          <Input
            type="number"
            placeholder="Max"
            disabled={disabled}
            className="h-9"
            value={validation.maxValue ?? ""}
            onChange={(e) =>
              updateField(sectionId, field.clientId, {
                validation: {
                  ...validation,
                  maxValue: e.target.value ? Number(e.target.value) : null,
                },
              })
            }
          />
        </div>
      ) : (
        <Input
          placeholder="Regex pattern (optional)"
          disabled={disabled}
          className="h-9"
          value={validation.regexPattern ?? ""}
          onChange={(e) =>
            updateField(sectionId, field.clientId, {
              validation: {
                ...validation,
                regexPattern: e.target.value || null,
              },
            })
          }
        />
      )}
    </div>
  );
}

type FieldCardProps = {
  field: BuilderField;
  sectionId: string;
  sectionColumns: 1 | 2 | 3 | 4;
  index: number;
  total: number;
  disabled: boolean;
  compact?: boolean;
};

export function FieldCard({
  field,
  sectionId,
  sectionColumns,
  index,
  total,
  disabled,
  compact = false,
}: FieldCardProps) {
  const updateField = useFormBuilderStore((s) => s.updateField);
  const removeField = useFormBuilderStore((s) => s.removeField);
  const moveFieldUp = useFormBuilderStore((s) => s.moveFieldUp);
  const moveFieldDown = useFormBuilderStore((s) => s.moveFieldDown);
  const sections = useFormBuilderStore((s) => s.sections);
  const moveFieldToSection = useFormBuilderStore((s) => s.moveFieldToSection);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const otherSections = sections.filter((s) => s.clientId !== sectionId);
  const needsAdvanced =
    field.fieldType === FieldType.DROPDOWN ||
    field.fieldType === FieldType.CHECKBOX ||
    field.validation?.minValue != null ||
    field.validation?.maxValue != null ||
    field.validation?.regexPattern ||
    (sectionColumns >= 2 && field.columnSpan > 1);

  return (
    <div
      className={cn(
        "rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900",
        compact ? "p-3" : "p-4",
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1 space-y-3">
          <Input
            value={field.label}
            disabled={disabled}
            placeholder={`Field ${index + 1} label`}
            className="h-10 font-medium"
            onChange={(e) => updateField(sectionId, field.clientId, { label: e.target.value })}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={field.fieldType}
              disabled={disabled}
              onValueChange={(value) => {
                if (!value) return;
                updateField(sectionId, field.clientId, {
                  fieldType: value as FieldType,
                  options:
                    value === FieldType.DROPDOWN || value === FieldType.CHECKBOX
                      ? field.options.length
                        ? field.options
                        : [{ value: "yes", label: "Yes", order: 0 }]
                      : [],
                });
              }}
            >
              <SelectTrigger className="h-9 w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(fieldTypeLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <Switch
                checked={field.isRequired}
                disabled={disabled}
                onCheckedChange={(checked) =>
                  updateField(sectionId, field.clientId, { isRequired: checked })
                }
              />
              Required
            </label>
          </div>
        </div>

        {!disabled ? (
          <div className="flex shrink-0 items-center gap-0.5 self-start">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              disabled={index === 0}
              onClick={() => moveFieldUp(sectionId, field.clientId)}
            >
              <ChevronUp className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              disabled={index === total - 1}
              onClick={() => moveFieldDown(sectionId, field.clientId)}
            >
              <ChevronDown className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={() => removeField(sectionId, field.clientId)}
            >
              <Trash2 className="size-4 text-slate-400" />
            </Button>
          </div>
        ) : null}
      </div>

      {!disabled && (needsAdvanced || showAdvanced) ? (
        <button
          type="button"
          className="mt-3 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
          onClick={() => setShowAdvanced((v) => !v)}
        >
          {showAdvanced ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
          {showAdvanced ? "Hide options" : "More options"}
        </button>
      ) : null}

      {showAdvanced ? (
        <div className="mt-3 space-y-3">
          {sectionColumns >= 2 ? (
            <div className="space-y-1">
              <Label className="text-xs text-slate-500">Width in row</Label>
              <Select
                value={String(field.columnSpan)}
                disabled={disabled}
                onValueChange={(val) => {
                  if (!val) return;
                  updateField(sectionId, field.clientId, { columnSpan: Number(val) });
                }}
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 column</SelectItem>
                  {sectionColumns >= 2 ? <SelectItem value="2">2 columns</SelectItem> : null}
                  {sectionColumns >= 3 ? <SelectItem value="3">3 columns</SelectItem> : null}
                  <SelectItem value={String(sectionColumns)}>Full width</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {otherSections.length > 0 ? (
            <div className="space-y-1">
              <Label className="text-xs text-slate-500">Move to section</Label>
              <Select
                value=""
                onValueChange={(val) => {
                  if (val) moveFieldToSection(field.clientId, sectionId, val);
                }}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Choose section..." />
                </SelectTrigger>
                <SelectContent>
                  {otherSections.map((s) => (
                    <SelectItem key={s.clientId} value={s.clientId}>
                      {s.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <FieldOptionsEditor field={field} sectionId={sectionId} disabled={disabled} />
          <ValidationEditor field={field} sectionId={sectionId} disabled={disabled} />
        </div>
      ) : null}
    </div>
  );
}
