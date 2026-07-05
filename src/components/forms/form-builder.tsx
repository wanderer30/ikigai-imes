"use client";

import { FieldType, FormStatus } from "@prisma/client";
import { ChevronDown, ChevronUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { useFormBuilderStore, type BuilderField } from "@/lib/stores/form-builder.store";
import { fieldTypeLabels } from "@/lib/constants";
import { cn } from "@/lib/utils";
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
import { Separator } from "@/components/ui/separator";

const fieldTypeBadgeClass: Record<FieldType, string> = {
  [FieldType.TEXT]: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400",
  [FieldType.NUMBER]: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-400",
  [FieldType.DATE]: "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-400",
  [FieldType.DROPDOWN]: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400",
  [FieldType.CHECKBOX]: "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-400",
  [FieldType.TEXTAREA]: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
};

function FieldTypeBadge({ type }: { type: FieldType }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        fieldTypeBadgeClass[type],
      )}
    >
      {fieldTypeLabels[type]}
    </span>
  );
}

function FieldOptionsEditor({ field }: { field: BuilderField }) {
  const updateField = useFormBuilderStore((s) => s.updateField);

  if (
    field.fieldType !== FieldType.DROPDOWN &&
    field.fieldType !== FieldType.CHECKBOX
  ) {
    return null;
  }

  const options = field.options.length > 0 ? field.options : [{ value: "", label: "", order: 0 }];

  return (
    <div className="space-y-2">
      <Label>Options</Label>
      {options.map((opt, idx) => (
        <div key={idx} className="flex gap-2">
          <Input
            placeholder="Value"
            value={opt.value}
            onChange={(e) => {
              const next = [...options];
              next[idx] = { ...next[idx], value: e.target.value };
              updateField(field.clientId, { options: next });
            }}
          />
          <Input
            placeholder="Label"
            value={opt.label}
            onChange={(e) => {
              const next = [...options];
              next[idx] = { ...next[idx], label: e.target.value };
              updateField(field.clientId, { options: next });
            }}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          updateField(field.clientId, {
            options: [...options, { value: "", label: "", order: options.length }],
          })
        }
      >
        <Plus className="mr-1 h-3 w-3" />
        Add Option
      </Button>
    </div>
  );
}

function ValidationEditor({ field }: { field: BuilderField }) {
  const updateField = useFormBuilderStore((s) => s.updateField);
  const validation = field.validation ?? {
    minValue: null,
    maxValue: null,
    regexPattern: null,
    errorMessage: null,
  };

  return (
    <div className="space-y-2 rounded-md border border-gray-200 p-3 dark:border-gray-700">
      <Label className="text-xs uppercase text-gray-500 dark:text-gray-400">Validation</Label>
      {field.fieldType === FieldType.NUMBER ? (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs">Min</Label>
            <Input
              type="number"
              value={validation.minValue ?? ""}
              onChange={(e) =>
                updateField(field.clientId, {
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
              value={validation.maxValue ?? ""}
              onChange={(e) =>
                updateField(field.clientId, {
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
            value={validation.regexPattern ?? ""}
            onChange={(e) =>
              updateField(field.clientId, {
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
          value={validation.errorMessage ?? ""}
          onChange={(e) =>
            updateField(field.clientId, {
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

type FormBuilderProps = {
  readOnly?: boolean;
  formStatus?: FormStatus;
};

export function FormBuilder({ readOnly = false, formStatus }: FormBuilderProps) {
  const {
    name,
    description,
    fields,
    setName,
    setDescription,
    addField,
    updateField,
    removeField,
    moveField,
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
            className="transition-colors duration-200"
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
            className="transition-colors duration-200"
          />
        </div>
      </div>

      <Separator />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100">Fields</h3>

          {fields.length === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
              No fields yet. Use the panel on the right to add your first field.
            </div>
          ) : (
            fields.map((field, index) => (
              <div
                key={field.clientId}
                className="group rounded-lg border border-gray-200 bg-white p-4 transition-colors duration-200 dark:border-gray-800 dark:bg-gray-900"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <GripVertical className="size-4 text-gray-300 opacity-0 transition-opacity group-hover:opacity-100 dark:text-gray-600" />
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      Field {index + 1}
                    </span>
                    <FieldTypeBadge type={field.fieldType} />
                  </div>
                  {!disabled ? (
                    <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => moveField(field.clientId, "up")}
                        disabled={index === 0}
                      >
                        <ChevronUp className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => moveField(field.clientId, "down")}
                        disabled={index === fields.length - 1}
                      >
                        <ChevronDown className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeField(field.clientId)}
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label>Label</Label>
                      <Input
                        value={field.label}
                        onChange={(e) =>
                          updateField(field.clientId, { label: e.target.value })
                        }
                        disabled={disabled}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Type</Label>
                      <Select
                        value={field.fieldType}
                        onValueChange={(value) => {
                          if (!value) return;
                          updateField(field.clientId, {
                            fieldType: value as FieldType,
                            options:
                              value === FieldType.DROPDOWN ||
                              value === FieldType.CHECKBOX
                                ? field.options
                                : [],
                          });
                        }}
                        disabled={disabled}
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
                  </div>

                  <div className="flex items-center gap-2">
                    <Switch
                      checked={field.isRequired}
                      onCheckedChange={(checked) =>
                        updateField(field.clientId, { isRequired: checked })
                      }
                      disabled={disabled}
                    />
                    <Label>Required field</Label>
                  </div>

                  <FieldOptionsEditor field={field} />
                  <ValidationEditor field={field} />
                </div>
              </div>
            ))
          )}
        </div>

        <div className="lg:col-span-1">
          <div className="sticky top-4 rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
            <h3 className="mb-1 font-medium text-gray-900 dark:text-gray-100">Add Field</h3>
            <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
              Choose a field type to add to your form.
            </p>
            {!disabled ? (
              <div className="grid gap-2">
                {Object.entries(fieldTypeLabels).map(([value, label]) => (
                  <Button
                    key={value}
                    type="button"
                    variant="outline"
                    className="justify-start transition-colors duration-200"
                    onClick={() => {
                      addField();
                      const latestFields = useFormBuilderStore.getState().fields;
                      const newField = latestFields[latestFields.length - 1];
                      if (newField) {
                        updateField(newField.clientId, {
                          fieldType: value as FieldType,
                          label: label,
                        });
                      }
                    }}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    {label}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                This form version cannot be edited.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
