"use client";

import { cn } from "@/lib/utils";
import type { SimpleWizardStep } from "@/components/forms/simple-builder/useSimpleFormWizard";

const STEPS: { step: SimpleWizardStep; label: string }[] = [
  { step: 1, label: "Basics" },
  { step: 2, label: "Fields" },
  { step: 3, label: "Sign-off" },
  { step: 4, label: "Preview" },
];

type WizardProgressProps = {
  currentStep: SimpleWizardStep;
  onStepClick?: (step: SimpleWizardStep) => void;
};

export function WizardProgress({ currentStep, onStepClick }: WizardProgressProps) {
  return (
    <div className="mb-8">
      <div className="flex items-center justify-center">
        {STEPS.map(({ step, label }, index) => {
          const isComplete = step < currentStep;
          const isCurrent = step === currentStep;
          const isClickable = Boolean(onStepClick) && step <= currentStep;

          return (
            <div key={step} className="flex items-center">
              <button
                type="button"
                disabled={!isClickable}
                onClick={() => onStepClick?.(step)}
                className={cn(
                  "flex flex-col items-center gap-1.5",
                  isClickable ? "cursor-pointer" : "cursor-default",
                )}
              >
                <span
                  className={cn(
                    "size-3 rounded-full border-2 transition-colors",
                    isComplete || isCurrent
                      ? "border-primary bg-primary"
                      : "border-slate-300 bg-transparent dark:border-slate-600",
                  )}
                />
                <span
                  className={cn(
                    "text-xs font-medium",
                    isCurrent
                      ? "text-primary"
                      : isComplete
                        ? "text-foreground"
                        : "text-muted-foreground",
                  )}
                >
                  {label}
                </span>
              </button>
              {index < STEPS.length - 1 ? (
                <div
                  className={cn(
                    "mx-3 mb-5 h-0.5 w-12 sm:w-20",
                    step < currentStep ? "bg-primary" : "bg-slate-200 dark:bg-slate-700",
                  )}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
