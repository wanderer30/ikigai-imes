import { UserRole } from "@prisma/client";
import {
  getAdminDashboardStats,
  getUserDashboardStats,
} from "@/lib/services/dashboard.service";
import { requireAuth } from "@/lib/session";
import { PageContent } from "@/components/layout/app-header";
import { DashboardLiveRefresh } from "@/components/dashboard/DashboardLiveRefresh";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requireAuth();
  const isAdmin = session.user.role === UserRole.ADMIN;
  const userName = session.user.name ?? session.user.username ?? "User";

  const stats = isAdmin
    ? await getAdminDashboardStats()
    : await getUserDashboardStats(session.user.id);

  return (
    <PageContent>
      <DashboardLiveRefresh
        initialStats={stats}
        isAdmin={isAdmin}
        userName={userName}
      />
    </PageContent>
  );
}
