import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { CounterActivityItem } from "@/lib/services/dashboard.service";
import { formatRelativeTime } from "@/lib/utils/dates";

type CounterActivityFeedProps = {
  items: CounterActivityItem[];
  /** Reference time for "x minutes ago"; defaults to the current time. */
  now?: Date;
  /** Link each event to its Management Board record; off for sample data. */
  recordLinks?: boolean;
};

function formatClock(date: Date) {
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function CounterActivityFeed({ items, now, recordLinks = true }: CounterActivityFeedProps) {
  if (items.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No recent counter activity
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
          <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-foreground">
              <span className="font-medium tabular-nums">{formatClock(item.timestamp)}</span>
              {" · "}
              <span className="font-medium">{item.deviceCode}</span>
              {" · "}
              +{item.acceptedQuantity} Production Count
            </p>
            <p className="text-xs text-muted-foreground">
              {item.slotLabel} · {formatRelativeTime(item.timestamp, now)}
            </p>
          </div>
          {recordLinks ? (
            <Link
              href={`/records/${item.submissionId}`}
              className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
              aria-label="View management board"
            >
              <ArrowRight className="size-4" />
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
