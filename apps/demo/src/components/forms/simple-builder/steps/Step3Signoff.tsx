"use client";

import { useState } from "react";
import { DEFAULT_SIGNOFFS } from "@/lib/constants/simple-builder";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PenLine } from "lucide-react";

type Step3SignoffProps = {
  signoffs: string[];
  onToggleSignoff: (label: string) => void;
  onAddCustomSignoff: (label: string) => void;
  onBack: () => void;
  onNext: () => void;
};

export function Step3Signoff({
  signoffs,
  onToggleSignoff,
  onAddCustomSignoff,
  onBack,
  onNext,
}: Step3SignoffProps) {
  const [customLabel, setCustomLabel] = useState("");

  function handleAddCustom() {
    onAddCustomSignoff(customLabel);
    setCustomLabel("");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <PenLine className="mt-0.5 size-6 text-primary" />
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Who needs to sign off on this form?
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            These will appear at the bottom of the form. You can skip this step if not needed.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {DEFAULT_SIGNOFFS.map((label) => (
          <label
            key={label}
            className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-4 py-3 hover:bg-muted/30"
          >
            <Checkbox
              checked={signoffs.includes(label)}
              onCheckedChange={() => onToggleSignoff(label)}
            />
            <span className="text-sm">{label}</span>
          </label>
        ))}

        {signoffs
          .filter((s) => !DEFAULT_SIGNOFFS.includes(s as (typeof DEFAULT_SIGNOFFS)[number]))
          .map((label) => (
            <label
              key={label}
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3"
            >
              <Checkbox checked onCheckedChange={() => onToggleSignoff(label)} />
              <span className="text-sm">{label}</span>
            </label>
          ))}
      </div>

      <div className="space-y-2">
        <Label htmlFor="custom-signoff">Add custom sign-off field</Label>
        <div className="flex gap-2">
          <Input
            id="custom-signoff"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder="e.g. Quality Inspector"
            className="h-10"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddCustom();
              }
            }}
          />
          <Button type="button" variant="outline" onClick={handleAddCustom}>
            Add
          </Button>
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
