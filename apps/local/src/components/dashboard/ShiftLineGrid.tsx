"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  buildLineSlots,
  lineGridExtraRowsPx,
  lineGridRows,
  shouldWarnLineCapacity,
  type AssemblyLineTile,
  type ShiftFigures,
} from "@/lib/dashboard/assembly-board-layout";
import { PercentRing } from "@/components/dashboard/PercentRing";
import { formatCount, goodQuantity } from "@/components/dashboard/board-format";
import { cn } from "@/lib/utils";

type ShiftLineGridProps = {
  lines: AssemblyLineTile[];
};

const FIGURE_LABELS = ["Plan", "Output", "Good", "Scrap"] as const;

/** Placeholder cards use the same ASSEMBLY LINE 1–3 names as numbered production lines. */
function unassignedLineLabel(slotIndex: number): string {
  return `ASSEMBLY LINE ${slotIndex + 1}`;
}

const GAP_PX = 6;
/** Below 200px of tile width the ring moves under the figures; every value stays visible. */
const RING_SIZE_CLASS = "size-14 @max-[200px]:size-10 2xl:size-[72px]";
/** Rows never shrink below their full-size tiles; the section grows instead. */
const ROW_TRACK = "minmax(min-content, 1fr)";

const SHIFTS = [
  { key: "shift1", number: 1, tone: "text-[#FFFF00]" },
  { key: "shift2", number: 2, tone: "text-[#FF0000]" },
] as const;

function ShiftLabel({
  number,
  tone,
  warning,
}: {
  number: number;
  tone: string;
  warning: string | null;
}) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-col items-center justify-evenly overflow-hidden border border-[#00B0F0] py-1 text-sm leading-4 font-bold 2xl:border-2 2xl:text-xl 2xl:leading-6",
        tone,
      )}
    >
      {warning ? (
        <span
          aria-hidden
          title={warning}
          className="flex size-4 shrink-0 items-center justify-center rounded-full bg-[#FFC000] text-[10px] leading-none font-bold text-black 2xl:size-6 2xl:text-sm"
        >
          !
        </span>
      ) : null}
      <span className="sr-only">Shift {number}</span>
      {["S", "H", "I", "F", "T", String(number)].map((letter, index) => (
        <span key={index} aria-hidden className={index === 5 ? "mt-1 2xl:mt-2" : undefined}>
          {letter}
        </span>
      ))}
    </div>
  );
}

function LineShiftTile({
  line,
  shiftNumber,
  figures,
}: {
  line: AssemblyLineTile;
  shiftNumber: number;
  figures: ShiftFigures;
}) {
  const values = [
    figures.planQty,
    figures.actualQty,
    goodQuantity(figures.actualQty, figures.scrapQty),
    figures.scrapQty,
  ].map(formatCount);
  return (
    <TileFrame
      ariaLabel={`${line.lineLabel}, Shift ${shiftNumber}`}
      title={line.partNo ? `Part No. ${line.partNo}` : undefined}
      heading={line.lineLabel}
      values={values}
      ring={
        <PercentRing
          percent={figures.percent}
          color="#3DD13D"
          className={cn(RING_SIZE_CLASS, "@max-[200px]:self-center")}
        />
      }
    />
  );
}

/** Empty slot: no line is assigned, so no figures and no ring are shown. */
function UnassignedTile({
  shiftNumber,
  slotIndex,
}: {
  shiftNumber: number;
  slotIndex: number;
}) {
  const heading = unassignedLineLabel(slotIndex);
  return (
    <TileFrame
      ariaLabel={`${heading} slot, Shift ${shiftNumber}`}
      heading={heading}
      muted
      values={FIGURE_LABELS.map(() => "—")}
      ring={<div aria-hidden className={cn(RING_SIZE_CLASS, "shrink-0 @max-[200px]:self-center")} />}
    />
  );
}

function TileFrame({
  ariaLabel,
  title,
  heading,
  muted = false,
  values,
  ring,
}: {
  ariaLabel: string;
  title?: string;
  heading: string;
  muted?: boolean;
  values: string[];
  ring: ReactNode;
}) {
  return (
    <article
      aria-label={ariaLabel}
      className="@container flex min-w-0 flex-col overflow-hidden border border-[#00B0F0] 2xl:border-2"
    >
      <h3
        title={title}
        className={cn(
          "flex h-7 shrink-0 items-center justify-center truncate border-b border-[#00B0F0] bg-[#3F3F3F] px-1 text-lg leading-7 uppercase 2xl:h-10 2xl:border-b-2 2xl:text-[28px] 2xl:leading-10",
          muted ? "text-[#A6A6A6]" : "text-white",
        )}
      >
        {heading}
      </h3>
      <div className="flex flex-1 items-center gap-2 px-2 py-1 @max-[200px]:flex-col @max-[200px]:items-stretch @max-[200px]:gap-1">
        <dl className="min-w-0 flex-1 @max-[200px]:flex-none">
          {FIGURE_LABELS.map((label, index) => (
            <div key={label} className="flex items-baseline justify-between gap-2">
              <dt className="text-xs leading-[16px] font-bold text-white uppercase 2xl:text-sm 2xl:leading-[20px]">
                {label}
              </dt>
              <dd
                className={cn(
                  "text-sm leading-[16px] font-bold tabular-nums 2xl:text-base 2xl:leading-[20px]",
                  muted ? "text-[#A6A6A6]" : "text-white",
                )}
              >
                {values[index]}
              </dd>
            </div>
          ))}
        </dl>
        {ring}
      </div>
    </article>
  );
}

/**
 * Shift rows × 3 line columns. More than three lines add rows of full-size tiles;
 * the section grows and the dashboard scrolls instead of shrinking or hiding lines.
 */
export function ShiftLineGrid({ lines }: ShiftLineGridProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const shift1Ref = useRef<HTMLDivElement>(null);
  const shift2Ref = useRef<HTMLDivElement>(null);
  const [overCapacity, setOverCapacity] = useState(false);

  const slots = buildLineSlots(lines);
  const rows = lineGridRows(lines.length);

  useEffect(() => {
    const section = sectionRef.current;
    const scroller = section?.closest<HTMLElement>("[data-dashboard-scroll]");
    if (!section || !scroller) return;
    const measure = () => {
      const overflowPx = scroller.scrollHeight - scroller.clientHeight;
      const extraRowsPx = [shift1Ref.current, shift2Ref.current].reduce(
        (sum, block) => sum + lineGridExtraRowsPx(block?.clientHeight ?? 0, rows, GAP_PX),
        0,
      );
      setOverCapacity(shouldWarnLineCapacity({ rows, overflowPx, extraRowsPx }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(section);
    for (const child of Array.from(scroller.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [rows]);

  const warning = overCapacity
    ? `${lines.length} production lines need more height than this screen. Scroll down to see every line and the trend charts.`
    : null;
  const blockStyle = {
    gridTemplateRows: `repeat(${rows}, ${ROW_TRACK})`,
  };
  const renderSlots = (shiftNumber: 1 | 2) =>
    slots.map((slot, slotIndex) =>
      slot.kind === "line" ? (
        <LineShiftTile
          key={slot.line.key}
          line={slot.line}
          shiftNumber={shiftNumber}
          figures={shiftNumber === 1 ? slot.line.shift1 : slot.line.shift2}
        />
      ) : (
        <UnassignedTile key={slot.key} shiftNumber={shiftNumber} slotIndex={slotIndex} />
      ),
    );

  return (
    <section
      ref={sectionRef}
      aria-label="Production lines by shift"
      className="grid min-w-0 grid-cols-[36px_minmax(0,1fr)] grid-rows-[repeat(2,minmax(min-content,1fr))] gap-1.5 2xl:grid-cols-[48px_minmax(0,1fr)]"
    >
      <p role="status" className="sr-only">
        {warning ?? ""}
      </p>

      <ShiftLabel number={SHIFTS[0].number} tone={SHIFTS[0].tone} warning={warning} />
      <div ref={shift1Ref} className="grid min-w-0 grid-cols-3 gap-1.5" style={blockStyle}>
        {renderSlots(1)}
      </div>

      <ShiftLabel number={SHIFTS[1].number} tone={SHIFTS[1].tone} warning={warning} />
      <div ref={shift2Ref} className="grid min-w-0 grid-cols-3 gap-1.5" style={blockStyle}>
        {renderSlots(2)}
      </div>
    </section>
  );
}
