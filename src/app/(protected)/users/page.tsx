import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { listUsers } from "@/lib/services/user.service";
import { AppHeader } from "@/components/layout/app-header";
import { UsersTable } from "@/components/users/users-table";

export default async function UsersPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  const users = await listUsers();

  return (
    <>
      <AppHeader
        title="User Management"
        description="Create and manage system users"
      />
      <div className="flex-1 overflow-auto p-6">
        <UsersTable users={users} />
      </div>
    </>
  );
}
