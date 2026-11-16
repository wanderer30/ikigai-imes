import { formatRelativeTime } from "@/lib/utils/dates";

/** Counter value: Actual Qty on today's shared board for the device's line. */
export const COUNTER_ACTUAL_LABEL = "Line actual";

/** Fixed locale so server and browser render the same digits. */
export function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

/** GOOD = OUTPUT − SCRAP from the same aggregation scope. Not stored in the database. */
export function goodQuantity(outputQty: number, scrapQty: number): number {
  return outputQty - scrapQty;
}

/** "7 seconds ago" against the client clock; null before mount (`now` is null during SSR). */
export function relativeTimeText(timestamp: Date, now: Date | null): string | null {
  return now ? formatRelativeTime(timestamp, now) : null;
}

const MONTHS = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
];

/** `2026-09-24` → `24 SEPTEMBER 2026` (or `24 SEPTEMBER` without the year). */
export function formatProductionDay(dayKey: string, withYear = true): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  if (!y || !m || !d) return "";
  return withYear ? `${d} ${MONTHS[m - 1]} ${y}` : `${d} ${MONTHS[m - 1]}`;
}

/** 12-hour Asia/Manila clock with seconds, e.g. `7:20:26 PM`. */
export function formatManilaClock(date: Date): string {
  return date.toLocaleTimeString("en-US", {
    timeZone: "Asia/Manila",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}
