"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSimpleFormWizard } from "@/components/forms/simple-builder/useSimpleFormWizard";
import { WizardProgress } from "@/components/forms/simple-builder/WizardProgress";
import { Step1BasicInfo } from "@/components/forms/simple-builder/steps/Step1BasicInfo";
import { Step2Fields } from "@/components/forms/simple-builder/steps/Step2Fields";
import { Step3Signoff } from "@/components/forms/simple-builder/steps/Step3Signoff";
import { Step4Preview } from "@/components/forms/simple-builder/steps/Step4Preview";
import { PageContent } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export function SimpleFormWizard() {
  const router = useRouter();
  const wizard = useSimpleFormWizard();
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [advancedDialogOpen, setAdvancedDialogOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  function requestLeave(href: string) {
    if (!wizard.isDirty) {
      router.push(href);
      return;
    }
    setPendingHref(href);
    setLeaveDialogOpen(true);
  }

  function confirmLeave() {
    if (pendingHref) router.push(pendingHref);
    setLeaveDialogOpen(false);
    setPendingHref(null);
  }

  return (
    <PageContent>
      <div className="mx-auto max-w-2xl py-4">
        <div className="mb-6 flex items-center justify-between gap-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => requestLeave("/forms/manage")}
          >
            ← Back to Manage Forms
          </Button>
          <button
            type="button"
            onClick={() => setAdvancedDialogOpen(true)}
            className="text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
          >
            Switch to Advanced Mode
          </button>
        </div>

        <WizardProgress
          currentStep={wizard.currentStep}
          onStepClick={wizard.goToStep}
        />

        <div
          className={cn(
            "rounded-xl border border-border bg-card p-6 shadow-sm sm:p-8",
          )}
        >
          {wizard.currentStep === 1 ? (
            <Step1BasicInfo
              formName={wizard.formName}
              description={wizard.description}
              department={wizard.department}
              filledBy={wizard.filledBy}
              onFormNameChange={wizard.setFormName}
              onDescriptionChange={wizard.setDescription}
              onDepartmentChange={wizard.setDepartment}
              onFilledByChange={wizard.setFilledBy}
              onNext={wizard.nextStep}
            />
          ) : null}

          {wizard.currentStep === 2 ? (
            <Step2Fields
              fields={wizard.fields}
              onAddField={wizard.addField}
              onRemoveField={wizard.removeField}
              onUpdateField={wizard.updateField}
              onMoveUp={wizard.moveFieldUp}
              onMoveDown={wizard.moveFieldDown}
              onAddQuickField={wizard.addQuickField}
              onAddOption={wizard.addOption}
              onRemoveOption={wizard.removeOption}
              onBack={wizard.prevStep}
              onNext={wizard.nextStep}
            />
          ) : null}

          {wizard.currentStep === 3 ? (
            <Step3Signoff
              signoffs={wizard.signoffs}
              onToggleSignoff={wizard.toggleSignoff}
              onAddCustomSignoff={wizard.addCustomSignoff}
              onBack={wizard.prevStep}
              onNext={wizard.nextStep}
            />
          ) : null}

          {wizard.currentStep === 4 ? (
            <Step4Preview
              formName={wizard.formName}
              description={wizard.description}
              fields={wizard.fields}
              signoffs={wizard.signoffs}
              saving={wizard.saving}
              onBack={wizard.prevStep}
              onSaveDraft={wizard.saveAsDraft}
              onPublish={wizard.publishNow}
            />
          ) : null}
        </div>
      </div>

      <AlertDialog open={leaveDialogOpen} onOpenChange={setLeaveDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave the wizard?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure? Your progress will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay</AlertDialogCancel>
            <AlertDialogAction onClick={confirmLeave}>Leave</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={advancedDialogOpen} onOpenChange={setAdvancedDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Switch to Advanced Mode?</AlertDialogTitle>
            <AlertDialogDescription>
              Your wizard progress will be lost. Advanced Mode gives you full control
              over sections, columns, and validation — but requires more technical
              knowledge.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay in Simple Mode</AlertDialogCancel>
            <AlertDialogAction onClick={() => router.push("/forms/new/advanced")}>
              Open Advanced Mode
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContent>
  );
}
