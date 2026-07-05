import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { listUsers } from "@/lib/services/user.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { UsersTable } from "@/components/users/users-table";

export default async function UsersPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  const users = await listUsers();

  return (
    <PageContent>
      <AppHeader
        title="User Management"
        description="Create and manage system users"
      />
      <UsersTable users={users} />
    </PageContent>
  );
}
