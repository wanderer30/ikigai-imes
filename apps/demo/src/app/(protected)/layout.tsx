import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { AppShell } from "@/components/layout/app-shell";
import { DemoBanner } from "@/components/demo/demo-banner";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAuth().catch(() => null);
  if (!session) redirect("/login");

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <DemoBanner />
      <div className="min-h-0 flex-1">
        <AppShell
          userRole={session.user.role as UserRole}
          userName={session.user.name ?? session.user.username}
        >
          {children}
        </AppShell>
      </div>
    </div>
  );
}
