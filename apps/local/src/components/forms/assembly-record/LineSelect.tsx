"use client";

import type { AvailableLine } from "@/lib/assembly/shared-records";
import {
  STANDARD_ASSEMBLY_LINES,
  standardAssemblyLineLabel,
  standardAvailableLines,
  toStandardAssemblyLineKey,
  type StandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";
import { cn } from "@/lib/utils";

/** `undefined` = not chosen yet. Standard lines use short keys "1"|"2"|"3". */
export type LineSelection = string | undefined;

function toOptionValue(lineKey: string): string {
  return lineKey;
}

function fromOptionValue(value: string): LineSelection {
  if (value === "") return undefined;
  return toStandardAssemblyLineKey(value) ?? undefined;
}

/** Full assembly-line label for standard keys; otherwise the stored key. */
export function describeLine(lineKey: string | null | undefined): string {
  return standardAssemblyLineLabel(lineKey);
}

export function lineOptionLabel(line: AvailableLine): string {
  const label = describeLine(line.lineKey);
  return line.hasBoard ? label : `${label} (no board yet)`;
}

/** Fixed three-line options for Assembly Form selectors. */
export function assemblyFormLineOptions(
  boardKeys: Iterable<string | null | undefined> = [],
): AvailableLine[] {
  return standardAvailableLines(boardKeys);
}

function lineMemoryKey(prefix: string, dayKey: string): string {
  return `${prefix}:${dayKey}`;
}

/** Remembers a line choice for one production day (tab session only). */
export function rememberLine(prefix: string, dayKey: string, lineKey: string): void {
  const standard = toStandardAssemblyLineKey(lineKey);
  if (!standard) return;
  try {
    sessionStorage.setItem(lineMemoryKey(prefix, dayKey), standard);
  } catch {
    // storage unavailable
  }
}

/** The remembered standard line for this production day, if still valid. */
export function rememberedLine(
  prefix: string,
  dayKey: string,
  lines: AvailableLine[] = assemblyFormLineOptions(),
): LineSelection {
  let stored: string | null = null;
  try {
    stored = sessionStorage.getItem(lineMemoryKey(prefix, dayKey));
  } catch {
    return undefined;
  }
  if (!stored) return undefined;
  const lineKey = fromOptionValue(stored);
  return lineKey && lines.some((line) => line.lineKey === lineKey) ? lineKey : undefined;
}

/** Always true for the three standard lines — selector stays visible. */
export function needsLineSelection(_lines?: AvailableLine[]): boolean {
  void _lines;
  return true;
}

export function automaticLine(_lines?: AvailableLine[]): string | null {
  void _lines;
  return STANDARD_ASSEMBLY_LINES[0]!.lineKey;
}

export function isStandardLineSelection(value: LineSelection): value is StandardAssemblyLineKey {
  return toStandardAssemblyLineKey(value) !== null;
}

type LineSelectProps = {
  lines?: AvailableLine[];
  value: LineSelection;
  onChange: (lineKey: string) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  optionLabel?: (line: AvailableLine) => string;
};

export function LineSelect({
  lines = assemblyFormLineOptions(),
  value,
  onChange,
  label = "Production line",
  placeholder = "Select a line…",
  disabled = false,
  className,
  optionLabel = lineOptionLabel,
}: LineSelectProps) {
  const options = lines.length > 0 ? lines : assemblyFormLineOptions();
  return (
    <label className={cn("no-print inline-flex items-center gap-2 text-sm", className)}>
      <span className="font-medium text-gray-700 dark:text-gray-300">{label}</span>
      <select
        value={value === undefined ? "" : toOptionValue(value)}
        disabled={disabled}
        onChange={(event) => {
          const next = fromOptionValue(event.target.value);
          if (next !== undefined) onChange(next);
        }}
        className={cn(
          "h-8 rounded-md border border-gray-300 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100",
          value === undefined && "text-gray-500 dark:text-gray-400",
        )}
      >
        <option value="" disabled>
          {placeholder}
        </option>
        {options.map((line) => (
          <option key={toOptionValue(line.lineKey!)} value={toOptionValue(line.lineKey!)}>
            {optionLabel(line)}
          </option>
        ))}
      </select>
    </label>
  );
}
