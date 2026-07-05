import { cn } from "@/lib/utils";

/** Shared surface classes — blue/slate palette only */
export const surfaces = {
  shell: "bg-slate-100 dark:bg-slate-950",
  panel: "bg-white dark:bg-slate-900",
  panelBorder: "border-slate-200 dark:border-slate-800",
  card: "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800",
  muted: "bg-slate-50 dark:bg-slate-800/50",
} as const;

export function statusBadge(
  tone: "primary" | "muted" | "soft",
  className?: string,
) {
  return cn(
    "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
    tone === "primary" &&
      "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300",
    tone === "soft" &&
      "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400",
    tone === "muted" &&
      "border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400",
    className,
  );
}
