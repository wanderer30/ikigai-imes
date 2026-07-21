import {
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
} from "lucide-react";
import type { getAdminDashboardStats } from "@/lib/services/dashboard.service";
import { ActiveUsersList } from "@/components/dashboard/ActiveUsersList";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { RecentActivityFeed } from "@/components/dashboard/RecentActivityFeed";
import { StatCard } from "@/components/dashboard/StatCard";
import { StatusBreakdownChart } from "@/components/dashboard/StatusBreakdownChart";
import { SubmissionsByFormChart } from "@/components/dashboard/SubmissionsByFormChart";
import { SubmissionsOverTimeChart } from "@/components/dashboard/SubmissionsOverTimeChart";

type AdminDashboardProps = {
  stats: Awaited<ReturnType<typeof getAdminDashboardStats>>;
};

export function AdminDashboard({ stats }: AdminDashboardProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Records"
          value={stats.totalSubmissions}
          subtitle="all time"
          icon={ClipboardList}
          color="blue"
        />
        <StatCard
          title="Done"
          value={stats.doneCount}
          trend={`${stats.donePercent}%`}
          icon={CheckCircle2}
          color="green"
        />
        <StatCard
          title="Pending"
          value={stats.pendingCount}
          trend={`${stats.pendingPercent}%`}
          icon={Clock}
          color="yellow"
        />
        <StatCard
          title="Forms Published"
          value={stats.publishedFormsCount}
          icon={FileText}
          color="blue"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DashboardCard title="Submissions Over Time">
          <SubmissionsOverTimeChart data={stats.submissionsOverTime} />
        </DashboardCard>
        <DashboardCard title="Submissions by Status">
          <StatusBreakdownChart data={stats.submissionsByStatus} />
        </DashboardCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DashboardCard title="Submissions by Form">
          <SubmissionsByFormChart data={stats.submissionsByForm} />
        </DashboardCard>
        <DashboardCard title="Most Active Users">
          <ActiveUsersList users={stats.mostActiveUsers} />
        </DashboardCard>
      </div>

      <DashboardCard title="Recent Activity">
        <RecentActivityFeed items={stats.recentActivity} />
      </DashboardCard>
    </div>
  );
}
