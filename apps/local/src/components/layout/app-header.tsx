"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Consistent upper-left back navigation link. */
export function BackLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "-ml-3 mb-2 inline-flex w-fit items-center rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        className,
      )}
    >
      ← {children}
    </Link>
  );
}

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

export function PageContent({
  children,
  fill = false,
}: {
  children: ReactNode;
  /** Fill the main pane without scrolling (single-screen boards). Default: padded scroller. */
  fill?: boolean;
}) {
  if (fill) {
    return <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-2">{children}</div>;
  }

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
    <div className={cn("papyrus-paper rounded-lg p-6", className)}>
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
    <div className={cn("papyrus-paper rounded-lg p-4", className)}>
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
