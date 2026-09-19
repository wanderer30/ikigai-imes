import {
  PRODUCTION_DAY_START_HOUR,
  getProductionWallClock,
} from "@mes/shared";
import { SHIFT_1_SLOTS, SHIFT_2_SLOTS } from "@/lib/constants/management-board";

export type SlotInterval = {
  label: string;
  /** Minutes from production-day start (06:00). */
  startMin: number;
  /** Minutes from production-day start (exclusive end). */
  endMin: number;
};

const ALL_SLOTS = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS] as readonly string[];

/** Parse "6:15" / "00:00" / "1:00" → { hours, minutes }. */
export function parseSlotClock(clock: string): { hours: number; minutes: number } {
  const trimmed = clock.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid slot clock: ${clock}`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    throw new Error(`Invalid slot clock: ${clock}`);
  }
  return { hours, minutes };
}

/**
 * Convert a wall-clock time to minutes since production-day start (06:00).
 * Times before 06:00 belong to the overnight portion of the same production day.
 */
export function clockToProductionDayMinutes(
  hours: number,
  minutes: number,
  dayStartHour = PRODUCTION_DAY_START_HOUR,
): number {
  const absolute = hours * 60 + minutes;
  const dayStart = dayStartHour * 60;
  if (absolute >= dayStart) return absolute - dayStart;
  return 24 * 60 - dayStart + absolute;
}

export function buildSlotIntervals(
  slots: readonly string[] = ALL_SLOTS,
): SlotInterval[] {
  return slots.map((label) => {
    const [startRaw, endRaw] = label.split("-");
    if (!startRaw || !endRaw) {
      throw new Error(`Invalid slot label: ${label}`);
    }
    const start = parseSlotClock(startRaw);
    const end = parseSlotClock(endRaw);
    const startMin = clockToProductionDayMinutes(start.hours, start.minutes);
    let endMin = clockToProductionDayMinutes(end.hours, end.minutes);
    // Zero-length wrap (e.g. end exactly at day boundary after start): treat end as +1440.
    if (endMin <= startMin) {
      endMin += 24 * 60;
    }
    return { label, startMin, endMin };
  });
}

const CACHED_INTERVALS = buildSlotIntervals();

/**
 * Map an event Date to a Management Board slot label.
 *
 * - Inside a slot interval → that slot
 * - In a break gap → previous slot (last slot with startMin <= event)
 * - Before the first slot start → first slot
 */
export function mapTimestampToSlotLabel(
  occurredAt: Date,
  intervals: SlotInterval[] = CACHED_INTERVALS,
): string {
  if (intervals.length === 0) {
    throw new Error("No production slots configured");
  }

  // Slot wall-clock is always Asia/Manila, independent of host OS timezone.
  const wall = getProductionWallClock(occurredAt);
  const eventMin = clockToProductionDayMinutes(wall.hour, wall.minute);

  for (const slot of intervals) {
    if (eventMin >= slot.startMin && eventMin < slot.endMin) {
      return slot.label;
    }
  }

  // Break gap or before first slot: previous slot whose start <= event.
  let previous: SlotInterval | null = null;
  for (const slot of intervals) {
    if (slot.startMin <= eventMin) {
      previous = slot;
    }
  }

  if (previous) return previous.label;
  return intervals[0]!.label;
}

export function getAllSlotLabels(): readonly string[] {
  return ALL_SLOTS;
}
