import { ReactNode } from "react";
import { cn } from "@/lib/utils";

type DashboardCardProps = {
  title: string;
  children: ReactNode;
  className?: string;
};

export function DashboardCard({ title, children, className }: DashboardCardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900",
        className,
      )}
    >
      <h3 className="mb-4 text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </div>
  );
}

export function DashboardCardSkeleton({ title }: { title?: string }) {
  return (
    <div className="animate-pulse rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
      <div className="mb-4 h-4 w-40 rounded bg-gray-200 dark:bg-gray-700">
        {title ? <span className="sr-only">{title}</span> : null}
      </div>
      <div className="h-[220px] rounded-lg bg-gray-200 dark:bg-gray-700" />
    </div>
  );
}
