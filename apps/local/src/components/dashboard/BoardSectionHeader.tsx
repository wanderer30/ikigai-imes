import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Charcoal section bar with centered bold white caption (reference "SUMMARY (DAILY)" / "PRODUCTION TREND"). */
export function BoardSectionHeader({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <h2
      className={cn(
        "flex h-7 shrink-0 items-center justify-center truncate border-b border-[#00B0F0] bg-[#3F3F3F] px-2 text-center text-sm font-bold tracking-wide text-white uppercase",
        "2xl:h-9 2xl:border-b-2 2xl:text-xl",
        className,
      )}
    >
      {children}
    </h2>
  );
}
