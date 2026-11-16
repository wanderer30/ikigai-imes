import type { ShiftFigures } from "@/lib/dashboard/assembly-board-layout";
import { BoardSectionHeader } from "@/components/dashboard/BoardSectionHeader";
import { PercentRing } from "@/components/dashboard/PercentRing";
import { formatCount, goodQuantity } from "@/components/dashboard/board-format";

type DailySummaryPanelProps = {
  summary: ShiftFigures;
};

/** Reference colors: plan green, output red, good blue, scrap white. */
const ROWS = [
  { key: "planQty", label: "Total Plan", tone: "text-[#3DD13D]" },
  { key: "actualQty", label: "Total Output", tone: "text-[#FF3B30]" },
  { key: "goodQty", label: "Total Good", tone: "text-[#5B9BD5]" },
  { key: "scrapQty", label: "Total Scrap", tone: "text-white" },
] as const;

export function DailySummaryPanel({ summary }: DailySummaryPanelProps) {
  const values = {
    planQty: summary.planQty,
    actualQty: summary.actualQty,
    goodQty: goodQuantity(summary.actualQty, summary.scrapQty),
    scrapQty: summary.scrapQty,
  };
  return (
    <section className="flex min-h-0 shrink-0 flex-col overflow-hidden portrait:border-r portrait:border-[#00B0F0]">
      <BoardSectionHeader>Summary (Daily)</BoardSectionHeader>
      <div className="flex min-h-0 flex-1 items-center gap-3 px-2 py-1 2xl:flex-col 2xl:items-stretch 2xl:gap-1 2xl:px-3 2xl:py-1.5">
        <dl className="min-w-0 flex-1 2xl:flex-none">
          {ROWS.map((row) => (
            <div key={row.key} className="flex items-baseline justify-between gap-2">
              <dt className="truncate text-xs leading-[18px] text-white uppercase 2xl:text-sm 2xl:leading-[22px]">
                {row.label}
              </dt>
              <dd
                className={`text-base leading-[18px] font-semibold tabular-nums 2xl:text-lg 2xl:leading-[22px] ${row.tone}`}
              >
                {formatCount(values[row.key])}
              </dd>
            </div>
          ))}
        </dl>
        <PercentRing
          percent={summary.percent}
          color="#FFC000"
          className="size-16 2xl:size-20 2xl:self-center"
        />
      </div>
    </section>
  );
}
