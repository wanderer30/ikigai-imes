import { AlertTriangle, ClipboardCheck, Target } from "lucide-react";
import type { getAdminDashboardStats } from "@/lib/services/dashboard.service";
import { CounterActivityFeed } from "@/components/dashboard/CounterActivityFeed";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { ProductionCountersPanel } from "@/components/dashboard/ProductionCountersPanel";
import { ProductionOutputChart } from "@/components/dashboard/ProductionOutputChart";
import { RecentActivityFeed } from "@/components/dashboard/RecentActivityFeed";
import { StatCard } from "@/components/dashboard/StatCard";

type AdminDashboardProps = {
  stats: Awaited<ReturnType<typeof getAdminDashboardStats>>;
};

function formatQty(value: number) {
  return value.toLocaleString();
}

function formatProductionDaySubtitle(prefix: string) {
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `${prefix} since 6:00 AM · ${todayLabel}`;
}

export function AdminDashboard({ stats }: AdminDashboardProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Planned Quantity"
          value={formatQty(stats.plannedQty)}
          subtitle={formatProductionDaySubtitle("Today")}
          icon={Target}
          color="blue"
        />
        <StatCard
          title="Actual Quantity"
          value={formatQty(stats.actualQty)}
          subtitle={formatProductionDaySubtitle("Today")}
          icon={ClipboardCheck}
          color="green"
        />
        <StatCard
          title="Defective Quantity"
          value={formatQty(stats.defectiveQty)}
          subtitle={formatProductionDaySubtitle("Today")}
          icon={AlertTriangle}
          color="red"
        />
      </div>

      <DashboardCard title="Production Counters">
        <ProductionCountersPanel counters={stats.productionCounters} />
      </DashboardCard>

      <DashboardCard title="Today's Plan vs Actual">
        <ProductionOutputChart data={stats.productionOutputSeries} />
      </DashboardCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DashboardCard title="Recent Counter Activity">
          <CounterActivityFeed items={stats.counterActivity} />
        </DashboardCard>
        <DashboardCard title="Recent Form Updates">
          <RecentActivityFeed items={stats.formActivity} />
        </DashboardCard>
      </div>
    </div>
  );
}
