"use client";

import { useRouter } from "next/navigation";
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

type DuplicateSubmissionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingSubmissionId: string | null;
  formLabel: string;
  onSubmitAnother: () => void;
};

export function DuplicateSubmissionDialog({
  open,
  onOpenChange,
  existingSubmissionId,
  formLabel,
  onSubmitAnother,
}: DuplicateSubmissionDialogProps) {
  const router = useRouter();

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Already submitted for this day</AlertDialogTitle>
          <AlertDialogDescription>
            You already submitted a {formLabel} for this production day. Open the existing
            record to edit it, or submit another if you need a second sheet (same as stacking
            another paper).
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {existingSubmissionId ? (
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                onOpenChange(false);
                router.push(`/records/${existingSubmissionId}/edit`);
              }}
            >
              Open existing
            </AlertDialogAction>
          ) : null}
          <AlertDialogAction
            onClick={() => {
              onOpenChange(false);
              onSubmitAnother();
            }}
          >
            Submit another
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
