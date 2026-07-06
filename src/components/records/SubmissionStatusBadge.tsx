import { SubmissionStatus } from "@prisma/client";
import { submissionStatusLabels } from "@/lib/constants";
import { cn } from "@/lib/utils";

const statusStyles: Record<SubmissionStatus, string> = {
  PENDING:
    "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400",
  DONE: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400",
  NEEDS_REVISION:
    "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-400",
  CANCELLED:
    "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400",
};

export function SubmissionStatusBadge({
  status,
  className,
}: {
  status: SubmissionStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium",
        statusStyles[status],
        className,
      )}
    >
      {submissionStatusLabels[status]}
    </span>
  );
}
