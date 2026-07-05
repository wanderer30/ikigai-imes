"use client";

import { ReactNode } from "react";
import { cn } from "@/lib/utils";

type AppHeaderProps = {
  /** @deprecated Title is shown in the top bar only — do not pass */
  title?: string;
  description?: string;
  actions?: ReactNode;
};

/** Page toolbar row — no title (top bar handles that). */
export function AppHeader({ description, actions }: AppHeaderProps) {
  if (!description && !actions) return null;

  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {description ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{description}</p>
      ) : (
        <div />
      )}
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export function PageContent({ children }: { children: ReactNode }) {
  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mx-auto w-full max-w-7xl">{children}</div>
    </div>
  );
}

export function PageCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Outer panel for toolbar + nested data table */
export function DataPanel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Inner bordered table — sits inside DataPanel below controls */
export function NestedTable({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mt-4 overflow-hidden rounded-md border border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-950/30",
        className,
      )}
    >
      {children}
    </div>
  );
}
