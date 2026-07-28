"use client";

import type { FilledBy } from "@/components/forms/simple-builder/useSimpleFormWizard";
import type { FormDepartment } from "@/lib/constants/form-departments";
import { FORM_DEPARTMENTS } from "@/lib/constants/form-departments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ClipboardList } from "lucide-react";

type Step1BasicInfoProps = {
  formName: string;
  description: string;
  department: FormDepartment;
  filledBy: FilledBy;
  onFormNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onDepartmentChange: (value: FormDepartment) => void;
  onFilledByChange: (value: FilledBy) => void;
  onNext: () => void;
};

const FILLED_BY_OPTIONS: { value: FilledBy; label: string }[] = [
  { value: "operators", label: "Operators (floor workers)" },
  { value: "supervisors", label: "Supervisors / Technicians" },
  { value: "both", label: "Both" },
];

export function Step1BasicInfo({
  formName,
  description,
  department,
  filledBy,
  onFormNameChange,
  onDescriptionChange,
  onDepartmentChange,
  onFilledByChange,
  onNext,
}: Step1BasicInfoProps) {
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <ClipboardList className="mt-0.5 size-6 text-primary" />
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Let&apos;s start with the basics
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Give your form a clear name so your team knows what it&apos;s for.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="form-name">What is this form called?</Label>
        <Input
          id="form-name"
          value={formName}
          onChange={(e) => onFormNameChange(e.target.value)}
          placeholder="e.g. Inspection Sheet"
          maxLength={100}
          className="h-11"
          autoFocus
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="form-description">What is it for? (optional)</Label>
        <Textarea
          id="form-description"
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          placeholder="e.g. Daily inspection of molding machines"
          rows={3}
        />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">
          What department is this form for?
        </legend>
        {FORM_DEPARTMENTS.map((opt) => (
          <label
            key={opt}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 transition-colors",
              department === opt
                ? "border-primary bg-primary/5"
                : "border-border hover:bg-muted/50",
            )}
          >
            <input
              type="radio"
              name="form-department"
              value={opt}
              checked={department === opt}
              onChange={() => onDepartmentChange(opt)}
              className="size-4 accent-primary"
            />
            <span className="text-sm">{opt}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">Who fills this out?</legend>
        {FILLED_BY_OPTIONS.map((opt) => (
          <label
            key={opt.value}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 transition-colors",
              filledBy === opt.value
                ? "border-primary bg-primary/5"
                : "border-border hover:bg-muted/50",
            )}
          >
            <input
              type="radio"
              name="filled-by"
              value={opt.value}
              checked={filledBy === opt.value}
              onChange={() => onFilledByChange(opt.value)}
              className="size-4 accent-primary"
            />
            <span className="text-sm">{opt.label}</span>
          </label>
        ))}
      </fieldset>

      <div className="flex justify-end pt-2">
        <Button type="button" onClick={onNext}>
          Next →
        </Button>
      </div>
    </div>
  );
}
