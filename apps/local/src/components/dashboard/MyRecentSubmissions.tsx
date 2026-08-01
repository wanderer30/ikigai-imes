import Link from "next/link";
import { SubmissionStatus } from "@prisma/client";
import { formatSubmissionDate } from "@/lib/utils/dates";
import { SubmissionStatusBadge } from "@/components/records/SubmissionStatusBadge";
import { ButtonLink } from "@/components/ui/button-link";

type RecentSubmission = {
  id: string;
  formName: string;
  status: SubmissionStatus;
  createdAt: Date;
};

type MyRecentSubmissionsProps = {
  submissions: RecentSubmission[];
};

export function MyRecentSubmissions({ submissions }: MyRecentSubmissionsProps) {
  if (submissions.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No submissions yet.{" "}
        <Link href="/forms" className="text-primary hover:underline">
          Fill a form
        </Link>{" "}
        to get started.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-gray-200 dark:divide-gray-800">
      {submissions.map((sub) => (
        <li
          key={sub.id}
          className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-foreground">{sub.formName}</p>
            <p className="text-xs text-muted-foreground">
              {formatSubmissionDate(sub.createdAt)}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <SubmissionStatusBadge status={sub.status} />
            <ButtonLink href={`/records/${sub.id}`} variant="outline" size="sm">
              View
            </ButtonLink>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function MyRecentSubmissionsSkeleton() {
  return (
    <ul className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i} className="flex animate-pulse items-center justify-between py-3">
          <div className="space-y-2">
            <div className="h-4 w-40 rounded bg-gray-200 dark:bg-gray-700" />
            <div className="h-3 w-28 rounded bg-gray-200 dark:bg-gray-700" />
          </div>
          <div className="h-8 w-16 rounded bg-gray-200 dark:bg-gray-700" />
        </li>
      ))}
    </ul>
  );
}
