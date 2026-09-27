import { PageContent } from "@/components/layout/app-header";
import { RecentActivityFeedSkeleton } from "@/components/dashboard/RecentActivityFeed";
import { StatCardSkeleton } from "@/components/dashboard/StatCard";

export default function DashboardLoading() {
  return (
    <PageContent>
      <div className="mb-6">
        <div className="h-7 w-64 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
      </div>

      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <StatCardSkeleton key={i} />
          ))}
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
          <div className="mb-4 h-4 w-40 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
          <div className="space-y-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div
                key={i}
                className="h-16 animate-pulse rounded-lg bg-gray-200 dark:bg-gray-700"
              />
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
          <div className="mb-4 h-4 w-48 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
          <div className="h-[280px] rounded-lg bg-gray-200 dark:bg-gray-700" />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
            <div className="mb-4 h-4 w-44 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
            <RecentActivityFeedSkeleton />
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
            <div className="mb-4 h-4 w-40 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
            <RecentActivityFeedSkeleton />
          </div>
        </div>
      </div>
    </PageContent>
  );
}
