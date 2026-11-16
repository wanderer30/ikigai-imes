import type { LiveDashboardStats } from "@/lib/services/dashboard.service";
import { AssemblyBoard } from "@/components/dashboard/AssemblyBoard";

type AdminDashboardProps = {
  stats: LiveDashboardStats;
  /** Clock for relative times: null until mount (live), or fixed (sample preview). */
  referenceNow?: Date | null;
  recordLinks?: boolean;
};

export function AdminDashboard({ stats, referenceNow, recordLinks }: AdminDashboardProps) {
  return (
    <AssemblyBoard
      layout={stats.assemblyBoard}
      productionCounters={stats.productionCounters}
      counterActivity={stats.counterActivity}
      formActivity={stats.formActivity}
      referenceNow={referenceNow}
      recordLinks={recordLinks}
    />
  );
}
