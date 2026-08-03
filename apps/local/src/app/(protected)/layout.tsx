import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth, isDeveloper } from "@/lib/session";
import { getPublishedFormDepartments } from "@/lib/services/form.service";
import { filterVisibleDepartments } from "@/lib/constants/feature-flags";
import { AppShell } from "@/components/layout/app-shell";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAuth().catch(() => null);
  if (!session) redirect("/login");

  const availableDepartments = filterVisibleDepartments(await getPublishedFormDepartments());

  return (
    <AppShell
      userRole={session.user.role as UserRole}
      userName={session.user.name ?? session.user.username}
      isDeveloper={isDeveloper(session.user.role as UserRole, session.user.username)}
      availableDepartments={availableDepartments}
    >
      {children}
    </AppShell>
  );
}
