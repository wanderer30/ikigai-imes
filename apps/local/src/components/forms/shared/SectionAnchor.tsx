import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionAnchorProps {
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
}

export function SectionAnchor({ id, title, children, className }: SectionAnchorProps) {
  return (
    <div id={id} className={cn("scroll-mt-8 first:mt-0", className)}>
      <div className="no-print mb-4 mt-8 flex items-center gap-3 first:mt-0">
        <span className="whitespace-nowrap text-xs font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500">
          {title}
        </span>
        <div className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />
      </div>
      {children}
    </div>
  );
}
