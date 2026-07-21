import { cn } from "@/lib/utils";

/** Papyrus / paper-meets-digital design tokens */
export const papyrus = {
  navy: "#1a365d",
  navyLight: "#234876",
  blue: "#3b6ea5",
  blueSoft: "#5a8fc4",
  paper: "#faf8f4",
  paperWarm: "#fffef9",
  ink: "#1a365d",
  muted: "#64748b",
} as const;

export const papyrusSurfaces = {
  shell: "papyrus-canvas",
  sidebar: "papyrus-sidebar text-white",
  panel: "bg-[#fffef9] dark:bg-[#1e293b]",
  panelBorder: "border-[#1a365d]/10 dark:border-slate-700",
  card: "papyrus-paper",
  muted: "bg-[#1a365d]/5 dark:bg-slate-800/50",
} as const;

export function papyrusHeading(className?: string) {
  return cn("font-heading text-[#1a365d] dark:text-slate-100", className);
}
