import { cn } from "@/lib/utils";

/** Shared surface classes — Papyrus paper palette */
export const surfaces = {
  shell: "papyrus-canvas",
  panel: "bg-[#fffef9]/80 backdrop-blur-[2px] dark:bg-slate-900/80",
  panelBorder: "border-border",
  card: "papyrus-paper rounded-lg",
  muted: "bg-foreground/5 dark:bg-slate-800/50",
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
