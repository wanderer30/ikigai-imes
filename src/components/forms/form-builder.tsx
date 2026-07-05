"use client";

import { FieldType, FormStatus } from "@prisma/client";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useFormBuilderStore, type BuilderField } from "@/lib/stores/form-builder.store";
import { fieldTypeLabels } from "@/lib/constants";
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
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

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
    <div className="space-y-2 rounded-md border p-3">
      <Label className="text-xs uppercase text-muted-foreground">Validation</Label>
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
          <h3 className="text-lg font-medium">Fields</h3>
          {!disabled ? (
            <Button type="button" variant="outline" size="sm" onClick={addField}>
              <Plus className="mr-1 h-4 w-4" />
              Add Field
            </Button>
          ) : null}
        </div>

        {fields.map((field, index) => (
          <Card key={field.clientId}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-base">Field {index + 1}</CardTitle>
              {!disabled ? (
                <div className="flex items-center gap-1">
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
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-4">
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
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
