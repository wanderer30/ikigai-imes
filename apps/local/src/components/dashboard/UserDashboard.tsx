import type { LiveDashboardStats } from "@/lib/services/dashboard.service";
import { AssemblyBoard } from "@/components/dashboard/AssemblyBoard";

type UserDashboardProps = {
  /**
   * From getUserDashboardStats(userId): the shared Assembly board for every line,
   * with counters, counter activity and form activity scoped to this user.
   */
  stats: LiveDashboardStats;
  /** Clock for relative times: null until mount (live), or fixed (sample preview). */
  referenceNow?: Date | null;
  recordLinks?: boolean;
};

export function UserDashboard({ stats, referenceNow, recordLinks }: UserDashboardProps) {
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
