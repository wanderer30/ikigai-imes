import type { ProductionCounterItem } from "@/lib/services/dashboard.service";
import { cn } from "@/lib/utils";

type ProductionCountersPanelProps = {
  counters: ProductionCounterItem[];
};

function formatClock(date: Date) {
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

function statusCopy(counter: ProductionCounterItem) {
  if (counter.statusKind === "none" || !counter.lastSeenAt) {
    return {
      primary: "No recent counts",
      secondary: null as string | null,
      active: false,
    };
  }
  const last = `Last data received: ${formatClock(counter.lastSeenAt)}`;
  if (counter.statusKind === "receiving") {
    return { primary: "Receiving Data", secondary: last, active: true };
  }
  return { primary: last, secondary: null, active: false };
}

export function ProductionCountersPanel({ counters }: ProductionCountersPanelProps) {
  if (counters.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No production counters configured
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {counters.map((counter) => {
        const status = statusCopy(counter);
        const title = counter.lineCode
          ? `${counter.deviceCode} · ${counter.lineCode}`
          : counter.deviceCode;

        return (
          <li
            key={counter.id}
            className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-gray-100 px-3 py-3 dark:border-gray-800"
          >
            <div className="min-w-0 space-y-1">
              <p className="truncate text-sm font-medium text-foreground">{title}</p>
              {counter.name && counter.name !== counter.deviceCode ? (
                <p className="truncate text-xs text-muted-foreground">{counter.name}</p>
              ) : null}
              <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    status.active ? "bg-emerald-500" : "bg-gray-400",
                  )}
                  aria-hidden
                />
                <span className="text-foreground">{status.primary}</span>
              </p>
              {status.secondary ? (
                <p className="pl-3.5 text-xs text-muted-foreground">{status.secondary}</p>
              ) : null}
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Actual</p>
              <p className="text-lg font-semibold tabular-nums text-foreground">
                {counter.actualQty.toLocaleString()}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
