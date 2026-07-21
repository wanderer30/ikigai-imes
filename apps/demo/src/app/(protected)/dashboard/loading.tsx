import { PageContent } from "@/components/layout/app-header";
import { DashboardCardSkeleton } from "@/components/dashboard/DashboardCard";
import {
  ActiveUsersListSkeleton,
} from "@/components/dashboard/ActiveUsersList";
import { RecentActivityFeedSkeleton } from "@/components/dashboard/RecentActivityFeed";
import { MyRecentSubmissionsSkeleton } from "@/components/dashboard/MyRecentSubmissions";
import { StatCardSkeleton } from "@/components/dashboard/StatCard";

export default function DashboardLoading() {
  return (
    <PageContent>
      <div className="mb-6">
        <div className="h-7 w-64 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
      </div>

      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <StatCardSkeleton key={i} />
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <DashboardCardSkeleton title="Chart" />
          <DashboardCardSkeleton title="Chart" />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <DashboardCardSkeleton title="Chart" />
          <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
            <div className="mb-4 h-4 w-36 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
            <ActiveUsersListSkeleton />
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
          <div className="mb-4 h-4 w-32 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
          <RecentActivityFeedSkeleton />
        </div>

        <MyRecentSubmissionsSkeleton />
      </div>
    </PageContent>
  );
}
