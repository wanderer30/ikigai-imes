"use client";

import { cn } from "@/lib/utils";

type DateTimeSplitFieldProps = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

function splitDatetimeLocal(value: string): { date: string; time: string } {
  if (!value?.includes("T")) {
    return { date: "", time: "" };
  }
  const [date, timePart] = value.split("T");
  return { date: date ?? "", time: (timePart ?? "").slice(0, 5) };
}

function combineDatetimeLocal(date: string, time: string): string {
  if (!date || !time) return "";
  return `${date}T${time}`;
}

const datetimeInputClass = cn(
  "box-border min-w-0 w-full max-w-full border-none bg-transparent p-0 text-[12px] leading-tight outline-none",
  "focus:ring-0 dark:bg-transparent dark:text-gray-100",
  "[&::-webkit-calendar-picker-indicator]:ml-0.5 [&::-webkit-calendar-picker-indicator]:h-3.5 [&::-webkit-calendar-picker-indicator]:w-3.5",
  "[&::-webkit-datetime-edit]:min-w-0 [&::-webkit-datetime-edit]:p-0",
  "[&::-webkit-datetime-edit-fields-wrapper]:p-0",
);

export function DateTimeSplitField({ value, onChange, className }: DateTimeSplitFieldProps) {
  const { date, time } = splitDatetimeLocal(value);

  return (
    <div className={cn("flex min-w-0 w-full max-w-full flex-col gap-0.5", className)}>
      <input
        type="date"
        value={date}
        onChange={(e) => onChange(combineDatetimeLocal(e.target.value, time || "00:00"))}
        className={datetimeInputClass}
      />
      <input
        type="time"
        value={time}
        onChange={(e) => {
          const datePart = date || new Date().toISOString().slice(0, 10);
          onChange(combineDatetimeLocal(datePart, e.target.value));
        }}
        className={datetimeInputClass}
      />
    </div>
  );
}
