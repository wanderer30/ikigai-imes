import { AlertTriangle, ClipboardCheck, Target } from "lucide-react";
import type { getUserDashboardStats } from "@/lib/services/dashboard.service";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { RecentActivityFeed } from "@/components/dashboard/RecentActivityFeed";
import { StatCard } from "@/components/dashboard/StatCard";

type UserDashboardProps = {
  stats: Awaited<ReturnType<typeof getUserDashboardStats>>;
};

function formatQty(value: number) {
  return value.toLocaleString();
}

export function UserDashboard({ stats }: UserDashboardProps) {
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Planned Quantity"
          value={formatQty(stats.plannedQty)}
          subtitle={`My entries today · ${todayLabel}`}
          icon={Target}
          color="blue"
        />
        <StatCard
          title="Actual Quantity"
          value={formatQty(stats.actualQty)}
          subtitle={`My entries today · ${todayLabel}`}
          icon={ClipboardCheck}
          color="green"
        />
        <StatCard
          title="Defective Quantity"
          value={formatQty(stats.defectiveQty)}
          subtitle={`My entries today · ${todayLabel}`}
          icon={AlertTriangle}
          color="red"
        />
      </div>

      <DashboardCard title="Recent Activity">
        <RecentActivityFeed items={stats.recentActivity} />
      </DashboardCard>
    </div>
  );
}
