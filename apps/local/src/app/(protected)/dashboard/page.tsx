import { UserRole } from "@prisma/client";
import {
  getAdminDashboardStats,
  getUserDashboardStats,
} from "@/lib/services/dashboard.service";
import { requireAuth } from "@/lib/session";
import { formatSubmissionDate } from "@/lib/utils/dates";
import { PageContent } from "@/components/layout/app-header";
import { AdminDashboard } from "@/components/dashboard/AdminDashboard";
import { DashboardGreeting } from "@/components/dashboard/DashboardGreeting";
import { UserDashboard } from "@/components/dashboard/UserDashboard";

export default async function DashboardPage() {
  const session = await requireAuth();
  const isAdmin = session.user.role === UserRole.ADMIN;
  const userName = session.user.name ?? session.user.username ?? "User";

  const stats = isAdmin
    ? await getAdminDashboardStats()
    : await getUserDashboardStats(session.user.id);

  return (
    <PageContent>
      <div className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <DashboardGreeting userName={userName} />
        {isAdmin ? (
          <p className="text-xs text-muted-foreground">
            Last updated:{" "}
            {formatSubmissionDate(
              (stats as Awaited<ReturnType<typeof getAdminDashboardStats>>).lastUpdated,
            )}
          </p>
        ) : null}
      </div>

      {isAdmin ? (
        <AdminDashboard stats={stats as Awaited<ReturnType<typeof getAdminDashboardStats>>} />
      ) : (
        <UserDashboard stats={stats as Awaited<ReturnType<typeof getUserDashboardStats>>} />
      )}
    </PageContent>
  );
}
