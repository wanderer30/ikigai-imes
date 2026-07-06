import Link from "next/link";
import { UserRole } from "@prisma/client";
import { ArrowRight } from "lucide-react";
import { submissionStatusLabels } from "@/lib/constants";
import type { ActivityItem } from "@/lib/services/dashboard.service";
import { formatRelativeTime } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";

type RecentActivityFeedProps = {
  items: ActivityItem[];
};

function getInitials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function activityMessage(item: ActivityItem): string {
  switch (item.type) {
    case "submission":
      return `${item.userName} submitted ${item.formName ?? "a form"}`;
    case "status_change":
      return `${item.userName} changed #${item.submissionShortId} to ${item.status ? submissionStatusLabels[item.status] : "updated"}`;
    case "form_published":
      return `${item.userName} published "${item.formName ?? "a form"}"`;
    default:
      return item.userName;
  }
}

export function RecentActivityFeed({ items }: RecentActivityFeedProps) {
  if (items.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No recent activity
      </p>
    );
  }

  return (
    <ul className="max-h-80 space-y-3 overflow-y-auto pr-1">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex items-center gap-3 rounded-lg px-1 py-1.5 transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/50"
        >
          <span className="size-1.5 shrink-0 rounded-full bg-blue-500" />
          <div
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
              item.userRole === UserRole.ADMIN
                ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
            )}
          >
            {getInitials(item.userName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-foreground">{activityMessage(item)}</p>
            <p className="text-xs text-muted-foreground">
              {formatRelativeTime(item.timestamp)}
            </p>
          </div>
          {item.submissionId ? (
            <Link
              href={`/records/${item.submissionId}`}
              className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
              aria-label="View submission"
            >
              <ArrowRight className="size-4" />
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function RecentActivityFeedSkeleton() {
  return (
    <ul className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i} className="flex animate-pulse items-center gap-3">
          <div className="size-8 rounded-full bg-gray-200 dark:bg-gray-700" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-full max-w-sm rounded bg-gray-200 dark:bg-gray-700" />
            <div className="h-3 w-16 rounded bg-gray-200 dark:bg-gray-700" />
          </div>
        </li>
      ))}
    </ul>
  );
}
