import Link from "next/link";
import { UserRole } from "@prisma/client";
import { ArrowRight } from "lucide-react";
import type { ActivityItem } from "@/lib/services/dashboard.service";
import { formatRelativeTime } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";

type RecentActivityFeedProps = {
  items: ActivityItem[];
  /** Reference time for "x minutes ago"; defaults to the current time. */
  now?: Date;
  /** Link entries to their records; off for sample data. */
  recordLinks?: boolean;
};

function getInitials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function RecentActivityFeed({ items, now, recordLinks = true }: RecentActivityFeedProps) {
  if (items.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No recent form updates
      </p>
    );
  }

  return (
    <ul className="max-h-80 space-y-3 overflow-y-auto pr-1">
      {items.map((item) => {
        const href = recordLinks
          ? (item.entityHref ?? (item.submissionId ? `/records/${item.submissionId}` : undefined))
          : undefined;

        return (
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
              <p className="text-sm break-words text-foreground">
                <span className="font-medium">{item.userName}</span>
                {" · "}
                {item.message}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatRelativeTime(item.timestamp, now)}
              </p>
            </div>
            {href ? (
              <Link
                href={href}
                className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
                aria-label="View details"
              >
                <ArrowRight className="size-4" />
              </Link>
            ) : null}
          </li>
        );
      })}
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
