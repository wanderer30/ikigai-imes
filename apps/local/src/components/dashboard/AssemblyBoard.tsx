"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  lineKeyFromTileKey,
  type AssemblyBoardLayout,
} from "@/lib/dashboard/assembly-board-layout";
import { dashboardLineLabel } from "@/lib/dashboard/assembly-line-label";
import type {
  ActivityItem,
  CounterActivityItem,
  ProductionCounterItem,
} from "@/lib/services/dashboard.service";
import { BoardSectionHeader } from "@/components/dashboard/BoardSectionHeader";
import { CounterActivityFeed } from "@/components/dashboard/CounterActivityFeed";
import { DailySummaryPanel } from "@/components/dashboard/DailySummaryPanel";
import { ProductionCountersPanel } from "@/components/dashboard/ProductionCountersPanel";
import { RecentActivityFeed } from "@/components/dashboard/RecentActivityFeed";
import { ShiftLineGrid } from "@/components/dashboard/ShiftLineGrid";
import { ShiftTrendChart } from "@/components/dashboard/ShiftTrendChart";
import { WeeklyOutputChart } from "@/components/dashboard/WeeklyOutputChart";
import {
  COUNTER_ACTUAL_LABEL,
  formatCount,
  formatManilaClock,
  relativeTimeText,
} from "@/components/dashboard/board-format";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatSubmissionDate } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";

type AssemblyBoardProps = {
  layout: AssemblyBoardLayout | null;
  productionCounters: ProductionCounterItem[];
  counterActivity: CounterActivityItem[];
  formActivity: ActivityItem[];
  /**
   * Reference time for relative timestamps. Null until the client mounts, so the server and
   * the first client render match; relative times appear after mount.
   */
  referenceNow?: Date | null;
  /** Link overlay entries to live records; off for sample data. */
  recordLinks?: boolean;
};

/** Rows shown in each footer panel; the rest open in the overlay. */
const FOOTER_ROWS = 3;
const TV_QUERY = "(min-width: 1536px)";
/**
 * Temporary: hide Production Counters, Recent Counter Activity, and Recent Form Updates
 * so Production Trend can use the extra vertical space. Flip to true to restore.
 */
const SHOW_DASHBOARD_FOOTER = false;

const EMPTY_LAYOUT: AssemblyBoardLayout = {
  productionDayKey: "",
  summary: { planQty: 0, actualQty: 0, scrapQty: 0, percent: 0 },
  lines: [],
  week: [],
  trends: {
    shift1: { title: "1st Shift", slotLabels: [], series: [] },
    shift2: { title: "2nd Shift", slotLabels: [], series: [] },
  },
};

function useIsTvWidth(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(TV_QUERY);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

function counterStatus(counter: ProductionCounterItem): { text: string; active: boolean } {
  if (counter.statusKind === "none" || !counter.lastSeenAt) {
    return { text: "No recent counts", active: false };
  }
  if (counter.statusKind === "receiving") return { text: "Receiving Data", active: true };
  return { text: `Last data received: ${formatManilaClock(counter.lastSeenAt)}`, active: false };
}

function FooterPanel({
  title,
  total,
  overlay,
  children,
}: {
  title: string;
  total: number;
  overlay: ReactNode;
  /** Rows; the function form lets a row open the full list (touch has no hover tooltips). */
  children: ReactNode | ((openOverlay: () => void) => ReactNode);
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="flex min-h-0 min-w-0 flex-col overflow-hidden border border-[#00B0F0] bg-black">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#00B0F0] bg-[#3F3F3F] px-2">
        <h2 className="truncate text-xs leading-4 font-bold tracking-wide text-white uppercase portrait:tracking-normal 2xl:text-sm 2xl:leading-5">
          {title}
        </h2>
        {total > 0 ? (
          <Dialog open={open} onOpenChange={(next) => setOpen(next)}>
            <DialogTrigger className="shrink-0 px-1 text-xs leading-4 font-semibold text-[#FFC000] underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-[#00B0F0] focus-visible:outline-none 2xl:text-sm 2xl:leading-5">
              View all ({total})
            </DialogTrigger>
            <DialogContent className="dark assembly-board rounded-none bg-black text-white ring-2 ring-[#00B0F0] sm:max-w-xl">
              <DialogHeader>
                <DialogTitle className="text-white uppercase">{title}</DialogTitle>
              </DialogHeader>
              <div className="max-h-[70vh] overflow-y-auto">{overlay}</div>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>
      <ul className="min-h-0 flex-1 overflow-hidden px-2 py-0.5 text-xs leading-4 text-white 2xl:text-sm 2xl:leading-5">
        {typeof children === "function" ? children(() => setOpen(true)) : children}
      </ul>
    </section>
  );
}

function EmptyRow({ children }: { children: ReactNode }) {
  return <li className="text-[#D9D9D9]">{children}</li>;
}

export function AssemblyBoard({
  layout,
  productionCounters,
  counterActivity,
  formActivity,
  referenceNow,
  recordLinks = true,
}: AssemblyBoardProps) {
  const wide = useIsTvWidth();
  const board = layout ?? EMPTY_LAYOUT;
  const overlayNow = referenceNow ?? undefined;

  return (
    <div className="flex flex-1 flex-col gap-1.5">
      {/*
        Middle: summary + weekly on the left, shift rows × line columns on the right; portrait stacks them.
        It grows past its basis when more line rows are needed; the trend section then shrinks to its minimum.
      */}
      <div
        className={cn(
          "grid basis-[300px] gap-1.5 2xl:basis-[400px]",
          "grid-cols-[272px_minmax(0,1fr)] 2xl:grid-cols-[480px_minmax(0,1fr)]",
          "portrait:basis-[406px] portrait:grid-cols-1 portrait:grid-rows-[150px_minmax(min-content,1fr)]",
        )}
      >
        <div className="flex min-h-0 min-w-0 flex-col overflow-hidden border border-[#00B0F0] 2xl:border-2 portrait:grid portrait:grid-cols-2">
          <DailySummaryPanel summary={board.summary} />
          <WeeklyOutputChart week={board.week} sunday={board.sunday} wide={wide} />
        </div>
        <ShiftLineGrid lines={board.lines} />
      </div>

      {/* Trends: side by side in landscape, stacked in portrait; below the minimum height the dashboard scrolls. */}
      <section className="flex min-h-[160px] flex-1 flex-col overflow-hidden border border-[#00B0F0] 2xl:min-h-[220px] 2xl:border-2 portrait:min-h-[240px]">
        <BoardSectionHeader>Production Trend</BoardSectionHeader>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5 p-1.5 portrait:grid-cols-1 portrait:grid-rows-2 portrait:gap-1 portrait:p-1">
          <ShiftTrendChart trend={board.trends.shift1} wide={wide} />
          <ShiftTrendChart trend={board.trends.shift2} wide={wide} />
        </div>
      </section>

      {/* Footer: fixed height; full lists open in an overlay, never by page scroll. */}
      {SHOW_DASHBOARD_FOOTER ? (
        <div className="grid h-[72px] shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1.35fr)] gap-1.5 2xl:h-[88px] portrait:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)_minmax(0,0.98fr)]">
          <FooterPanel
            title="Production Counters"
            total={productionCounters.length}
            overlay={
              <ProductionCountersPanel
                counters={productionCounters}
                lineKeys={board.lines.map((line) => lineKeyFromTileKey(line.key))}
              />
            }
          >
            {productionCounters.length === 0 ? (
              <EmptyRow>No production counters configured</EmptyRow>
            ) : (
              productionCounters.slice(0, FOOTER_ROWS).map((counter) => {
                const status = counterStatus(counter);
                const presentKeys = [
                  ...board.lines.map((line) => lineKeyFromTileKey(line.key)),
                  ...productionCounters.map((item) => item.lineCode),
                ];
                const lineLabel = dashboardLineLabel(counter.lineCode, presentKeys);
                const title = `${counter.deviceCode} · ${lineLabel}`;
                return (
                  <li
                    key={counter.id}
                    className="flex items-center gap-1.5"
                    title={`${title} — ${status.text}`}
                  >
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        status.active ? "bg-[#3DD13D]" : "bg-[#A6A6A6]",
                      )}
                      aria-hidden
                    />
                    <span className="min-w-0 truncate">
                      <span className="font-bold">{counter.deviceCode}</span>
                      <span className="font-bold portrait:hidden"> · {lineLabel}</span>
                    </span>
                    {/* Status stays in the tooltip (and for screen readers) below TV width. */}
                    <span className="sr-only 2xl:not-sr-only 2xl:min-w-0 2xl:truncate 2xl:text-[#D9D9D9]">
                      {status.text}
                    </span>
                    <span className="ml-auto shrink-0 text-[#D9D9D9]">
                      {COUNTER_ACTUAL_LABEL}{" "}
                      <span className="font-bold tabular-nums text-white">
                        {formatCount(counter.actualQty)}
                      </span>
                    </span>
                  </li>
                );
              })
            )}
          </FooterPanel>

          <FooterPanel
            title="Recent Counter Activity"
            total={counterActivity.length}
            overlay={
              <CounterActivityFeed
                items={counterActivity}
                now={overlayNow}
                recordLinks={recordLinks}
              />
            }
          >
            {counterActivity.length === 0 ? (
              <EmptyRow>No recent counter activity</EmptyRow>
            ) : (
              counterActivity.slice(0, FOOTER_ROWS).map((item) => (
                <li
                  key={item.id}
                  className="truncate"
                  title={`${formatManilaClock(item.timestamp)} · ${item.deviceCode} · +${item.acceptedQuantity} Production Count · ${item.slotLabel}`}
                >
                  <span className="tabular-nums">{formatManilaClock(item.timestamp)}</span>
                  {" · "}
                  <span className="font-bold">{item.deviceCode}</span>
                  {" · "}+{item.acceptedQuantity}
                  <span className="hidden 2xl:inline"> Production Count</span>
                  <span className="text-[#D9D9D9]"> · {item.slotLabel}</span>
                </li>
              ))
            )}
          </FooterPanel>

          <FooterPanel
            title="Recent Form Updates"
            total={formActivity.length}
            overlay={
              <RecentActivityFeed items={formActivity} now={overlayNow} recordLinks={recordLinks} />
            }
          >
            {(openOverlay) =>
              formActivity.length === 0 ? (
                <EmptyRow>No recent form updates</EmptyRow>
              ) : (
                formActivity.slice(0, FOOTER_ROWS).map((item) => {
                  const relative = relativeTimeText(item.timestamp, referenceNow ?? null);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={openOverlay}
                        title={
                          relative
                            ? `${relative} (${formatSubmissionDate(item.timestamp)}) · ${item.userName} · ${item.message}`
                            : undefined
                        }
                        className="block w-full truncate text-left focus-visible:ring-1 focus-visible:ring-[#00B0F0] focus-visible:outline-none"
                      >
                        <span className="text-[#D9D9D9]">
                          {relative ? `${relative} · ` : "\u00a0"}
                        </span>
                        <span className="font-bold">{item.userName}</span>
                        {" · "}
                        {item.message}
                      </button>
                    </li>
                  );
                })
              )
            }
          </FooterPanel>
        </div>
      ) : null}
    </div>
  );
}
