import { PageContent } from "@/components/layout/app-header";

export function ContentLoadingSkeleton({
  rows = 6,
  label = "Loading…",
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label={label}>
      <div className="space-y-2">
        <div className="h-4 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-3 w-72 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
      </div>
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-10 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800"
            style={{ width: `${88 - (i % 3) * 8}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export function PageLoadingSkeleton(props: {
  rows?: number;
  label?: string;
}) {
  return (
    <PageContent>
      <ContentLoadingSkeleton {...props} />
    </PageContent>
  );
}
