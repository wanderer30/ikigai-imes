import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { AppShell } from "@/components/layout/app-shell";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAuth().catch(() => null);
  if (!session) redirect("/login");

  return (
    <AppShell
      userRole={session.user.role as UserRole}
      userName={session.user.name ?? session.user.username}
    >
      {children}
    </AppShell>
  );
}
