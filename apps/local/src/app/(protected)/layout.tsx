import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { getPublishedFormDepartments } from "@/lib/services/form.service";
import { AppShell } from "@/components/layout/app-shell";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAuth().catch(() => null);
  if (!session) redirect("/login");

  const availableDepartments = await getPublishedFormDepartments();

  return (
    <AppShell
      userRole={session.user.role as UserRole}
      userName={session.user.name ?? session.user.username}
      availableDepartments={availableDepartments}
    >
      {children}
    </AppShell>
  );
}
