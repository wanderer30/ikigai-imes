"use client";

import { FieldType } from "@prisma/client";
import type { SimpleField } from "@/components/forms/simple-builder/useSimpleFormWizard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Eye } from "lucide-react";

type Step4PreviewProps = {
  formName: string;
  description: string;
  fields: SimpleField[];
  signoffs: string[];
  saving: boolean;
  onBack: () => void;
  onSaveDraft: () => void;
  onPublish: () => void;
};

function PreviewField({ field }: { field: SimpleField }) {
  const label = field.label || "Field";

  if (field.fieldType === FieldType.TEXTAREA) {
    return (
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">{label}</Label>
        <Textarea disabled placeholder="" className="min-h-[60px] resize-none bg-muted/30" />
      </div>
    );
  }

  if (field.fieldType === FieldType.DROPDOWN) {
    return (
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">{label}</Label>
        <Select disabled>
          <SelectTrigger className="h-9 bg-muted/30">
            <SelectValue placeholder={field.options[0] ?? "Select..."} />
          </SelectTrigger>
          <SelectContent>
            {field.options.map((opt) => (
              <SelectItem key={opt} value={opt}>
                {opt}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }

  if (field.fieldType === FieldType.CHECKBOX) {
    return (
      <div className="flex items-center gap-2 pt-5">
        <Switch disabled />
        <Label className="text-sm">{label}</Label>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input
        disabled
        type={field.fieldType === FieldType.DATE ? "date" : "text"}
        className="h-9 bg-muted/30"
      />
    </div>
  );
}

export function Step4Preview({
  formName,
  description,
  fields,
  signoffs,
  saving,
  onBack,
  onSaveDraft,
  onPublish,
}: Step4PreviewProps) {
  const activeFields = fields.filter((f) => f.label.trim());

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <Eye className="mt-0.5 size-6 text-primary" />
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Here&apos;s your form preview
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            This is how your team will see the form when filling it out.
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="border-b border-border bg-muted/30 px-6 py-4 text-center">
          <h3 className="font-heading text-base font-bold uppercase tracking-wide text-foreground">
            {formName || "Untitled Form"}
          </h3>
          {description.trim() ? (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2">
          {activeFields.map((field) => (
            <PreviewField key={field.id} field={field} />
          ))}
        </div>

        {signoffs.length > 0 ? (
          <div className="border-t border-border bg-muted/20 px-6 py-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Sign-off
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {signoffs.map((label) => (
                <div key={label} className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{label}</Label>
                  <Input disabled className="h-9 bg-muted/30" />
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <p className="text-center text-xs text-muted-foreground">
        You can always edit this form later from Manage Forms.
      </p>

      <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-between">
        <Button type="button" variant="outline" onClick={onBack} disabled={saving}>
          ← Back
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            onClick={onSaveDraft}
            disabled={saving}
          >
            {saving ? "Saving..." : "Save as Draft"}
          </Button>
          <Button type="button" onClick={onPublish} disabled={saving}>
            {saving ? "Publishing..." : "✓ Publish Now"}
          </Button>
        </div>
      </div>
    </div>
  );
}
