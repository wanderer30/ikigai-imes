"use client";

import { useState, useTransition } from "react";
import { SubmissionStatus } from "@prisma/client";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { submissionStatusLabels } from "@/lib/constants";
import {
  deleteSubmissionAction,
  updateSubmissionStatusAction,
} from "@/lib/actions/submission.actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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

const adminStatusOptions: SubmissionStatus[] = [
  SubmissionStatus.DONE,
  SubmissionStatus.NEEDS_REVISION,
  SubmissionStatus.CANCELLED,
  SubmissionStatus.PENDING,
];

type SubmissionStatusMenuProps = {
  submissionId: string;
  currentStatus: SubmissionStatus;
  variant?: "icon" | "button";
  /** False for records that can't be hard-deleted (v2 Defect Loss Reports). */
  canDelete?: boolean;
};

export function SubmissionStatusMenu({
  submissionId,
  currentStatus,
  variant = "icon",
  canDelete = true,
}: SubmissionStatusMenuProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  function handleStatusChange(status: SubmissionStatus) {
    if (status === currentStatus) return;
    startTransition(async () => {
      const result = await updateSubmissionStatusAction(submissionId, status);
      if (!result.success) {
        toast.error(result.error ?? "Failed to update status");
        return;
      }
      toast.success(
        `Status changed from ${submissionStatusLabels[currentStatus]} to ${submissionStatusLabels[status]}`,
      );
      router.refresh();
    });
  }

  async function handleDelete() {
    setDeleting(true);
    const result = await deleteSubmissionAction(submissionId);
    setDeleting(false);
    if (!result.success) {
      toast.error(result.error ?? "Failed to delete record");
      return;
    }
    toast.success("Record deleted");
    setConfirmOpen(false);
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            variant === "button" ? (
              <Button variant="outline" size="sm" disabled={pending} className="no-print" />
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0"
                disabled={pending}
                title="Change status"
              />
            )
          }
        >
          {variant === "icon" ? <MoreHorizontal className="size-3.5" /> : null}
          {variant === "button" ? (pending ? "Updating status..." : "Change Status") : null}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {adminStatusOptions.map((status) => (
            <DropdownMenuItem
              key={status}
              disabled={status === currentStatus || pending}
              onClick={() => handleStatusChange(status)}
            >
              {submissionStatusLabels[status]}
            </DropdownMenuItem>
          ))}
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={pending}
                onClick={() => setConfirmOpen(true)}
              >
                <Trash2 className="size-3.5" />
                Delete record
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this record?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this submission and its data. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
