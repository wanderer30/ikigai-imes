import { AlertTriangle, ClipboardCheck, Target } from "lucide-react";
import type { getAdminDashboardStats } from "@/lib/services/dashboard.service";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { RecentActivityFeed } from "@/components/dashboard/RecentActivityFeed";
import { StatCard } from "@/components/dashboard/StatCard";

type AdminDashboardProps = {
  stats: Awaited<ReturnType<typeof getAdminDashboardStats>>;
};

function formatQty(value: number) {
  return value.toLocaleString();
}

export function AdminDashboard({ stats }: AdminDashboardProps) {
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
          subtitle={`Today · ${todayLabel}`}
          icon={Target}
          color="blue"
        />
        <StatCard
          title="Actual Quantity"
          value={formatQty(stats.actualQty)}
          subtitle={`Today · ${todayLabel}`}
          icon={ClipboardCheck}
          color="green"
        />
        <StatCard
          title="Defective Quantity"
          value={formatQty(stats.defectiveQty)}
          subtitle={`Today · ${todayLabel}`}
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
