"use client";

import { FieldType } from "@prisma/client";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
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

const fieldTypeBadgeClass: Record<FieldType, string> = {
  [FieldType.TEXT]: "bg-slate-600 text-white",
  [FieldType.NUMBER]: "bg-slate-500 text-white",
  [FieldType.DATE]: "bg-slate-500 text-white",
  [FieldType.DROPDOWN]: "bg-slate-700 text-white",
  [FieldType.CHECKBOX]: "bg-slate-600 text-white",
  [FieldType.TEXTAREA]: "bg-slate-500 text-white",
};

function FieldTypeBadge({ type }: { type: FieldType }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium",
        fieldTypeBadgeClass[type],
      )}
    >
      {fieldTypeLabels[type]}
    </span>
  );
}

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
    <div className="space-y-2">
      <Label>Options</Label>
      {options.map((opt, idx) => (
        <div key={idx} className="flex gap-2">
          <Input
            placeholder="Value"
            value={opt.value}
            disabled={disabled}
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
          Add Option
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
    <div className="space-y-2 rounded-md border border-slate-200 p-3 dark:border-slate-700">
      <Label className="text-xs text-slate-500">Validation</Label>
      {field.fieldType === FieldType.NUMBER ? (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs">Min</Label>
            <Input
              type="number"
              disabled={disabled}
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
          </div>
          <div>
            <Label className="text-xs">Max</Label>
            <Input
              type="number"
              disabled={disabled}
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
        </div>
      ) : (
        <div>
          <Label className="text-xs">Regex Pattern</Label>
          <Input
            placeholder="e.g. ^[A-Z0-9]+$"
            disabled={disabled}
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
        </div>
      )}
      <div>
        <Label className="text-xs">Error Message</Label>
        <Input
          disabled={disabled}
          value={validation.errorMessage ?? ""}
          onChange={(e) =>
            updateField(sectionId, field.clientId, {
              validation: {
                ...validation,
                errorMessage: e.target.value || null,
              },
            })
          }
        />
      </div>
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
};

export function FieldCard({
  field,
  sectionId,
  sectionColumns,
  index,
  total,
  disabled,
}: FieldCardProps) {
  const updateField = useFormBuilderStore((s) => s.updateField);
  const removeField = useFormBuilderStore((s) => s.removeField);
  const moveFieldUp = useFormBuilderStore((s) => s.moveFieldUp);
  const moveFieldDown = useFormBuilderStore((s) => s.moveFieldDown);
  const sections = useFormBuilderStore((s) => s.sections);
  const moveFieldToSection = useFormBuilderStore((s) => s.moveFieldToSection);

  const otherSections = sections.filter((s) => s.clientId !== sectionId);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
            {field.label || `Field ${index + 1}`}
          </span>
          <FieldTypeBadge type={field.fieldType} />
        </div>
        {!disabled ? (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              disabled={index === 0}
              onClick={() => moveFieldUp(sectionId, field.clientId)}
            >
              <ChevronUp className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              disabled={index === total - 1}
              onClick={() => moveFieldDown(sectionId, field.clientId)}
            >
              <ChevronDown className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              onClick={() => removeField(sectionId, field.clientId)}
            >
              <Trash2 className="size-4 text-slate-400" />
            </Button>
          </div>
        ) : null}
      </div>

      <div className="space-y-3">
        <div className="space-y-2">
          <Label>Label</Label>
          <Input
            value={field.label}
            disabled={disabled}
            onChange={(e) => updateField(sectionId, field.clientId, { label: e.target.value })}
          />
        </div>

        <div className="space-y-2">
          <Label>Type</Label>
          <Select
            value={field.fieldType}
            disabled={disabled}
            onValueChange={(value) => {
              if (!value) return;
              updateField(sectionId, field.clientId, {
                fieldType: value as FieldType,
                options:
                  value === FieldType.DROPDOWN || value === FieldType.CHECKBOX
                    ? field.options
                    : [],
              });
            }}
          >
            <SelectTrigger>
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
        </div>

        {sectionColumns >= 2 ? (
          <div className="space-y-2">
            <Label>Column span</Label>
            <Select
              value={String(field.columnSpan)}
              disabled={disabled}
              onValueChange={(val) => {
                if (!val) return;
                updateField(sectionId, field.clientId, { columnSpan: Number(val) });
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Span 1 col</SelectItem>
                {sectionColumns >= 2 ? <SelectItem value="2">Span 2 cols</SelectItem> : null}
                {sectionColumns >= 3 ? <SelectItem value="3">Span 3 cols</SelectItem> : null}
                <SelectItem value={String(sectionColumns)}>Span full width</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <Switch
            checked={field.isRequired}
            disabled={disabled}
            onCheckedChange={(checked) =>
              updateField(sectionId, field.clientId, { isRequired: checked })
            }
          />
          <Label>Required field</Label>
        </div>

        {otherSections.length > 0 && !disabled ? (
          <div className="space-y-2">
            <Label>Move to section</Label>
            <Select
              value=""
              onValueChange={(val) => {
                if (val) moveFieldToSection(field.clientId, sectionId, val);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select section..." />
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
    </div>
  );
}
