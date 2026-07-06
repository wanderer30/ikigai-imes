"use client";

import { useTransition } from "react";
import { SubmissionStatus } from "@prisma/client";
import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { submissionStatusLabels } from "@/lib/constants";
import { updateSubmissionStatusAction } from "@/lib/actions/submission.actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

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
};

export function SubmissionStatusMenu({
  submissionId,
  currentStatus,
  variant = "icon",
}: SubmissionStatusMenuProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleStatusChange(status: SubmissionStatus) {
    if (status === currentStatus) return;
    startTransition(async () => {
      const result = await updateSubmissionStatusAction(submissionId, status);
      if (!result.success) {
        toast.error(result.error ?? "Failed to update status");
        return;
      }
      toast.success("Status updated");
      router.refresh();
    });
  }

  return (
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
        {variant === "button" ? "Change Status" : null}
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
