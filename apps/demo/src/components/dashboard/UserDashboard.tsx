import { AlertCircle, CheckCircle2, ClipboardList, Clock } from "lucide-react";
import type { getUserDashboardStats } from "@/lib/services/dashboard.service";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { MyRecentSubmissions } from "@/components/dashboard/MyRecentSubmissions";
import { StatCard } from "@/components/dashboard/StatCard";
import { StatusBreakdownChart } from "@/components/dashboard/StatusBreakdownChart";
import { SubmissionsOverTimeChart } from "@/components/dashboard/SubmissionsOverTimeChart";

type UserDashboardProps = {
  stats: Awaited<ReturnType<typeof getUserDashboardStats>>;
};

export function UserDashboard({ stats }: UserDashboardProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="My Records"
          value={stats.totalMySubmissions}
          icon={ClipboardList}
          color="blue"
        />
        <StatCard
          title="Done"
          value={stats.myDoneCount}
          icon={CheckCircle2}
          color="green"
        />
        <StatCard
          title="Pending"
          value={stats.myPendingCount}
          icon={Clock}
          color="yellow"
        />
        <StatCard
          title="Needs Revision"
          value={stats.myNeedsRevisionCount}
          icon={AlertCircle}
          color="orange"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DashboardCard title="My Submissions This Week">
          <SubmissionsOverTimeChart data={stats.mySubmissionsOverTime} />
        </DashboardCard>
        <DashboardCard title="My Status Breakdown">
          <StatusBreakdownChart data={stats.myStatusBreakdown} />
        </DashboardCard>
      </div>

      <DashboardCard title="My Recent Submissions">
        <MyRecentSubmissions submissions={stats.myRecentSubmissions} />
      </DashboardCard>
    </div>
  );
}
