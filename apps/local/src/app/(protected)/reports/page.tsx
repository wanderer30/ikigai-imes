import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { listPublishedFormOptions } from "@/lib/services/submission.service";
import { requireAuth } from "@/lib/session";
import { REPORTS_ENABLED } from "@/lib/constants/feature-flags";
import { PageContent } from "@/components/layout/app-header";
import { ReportsPageClient } from "@/components/reports/ReportsPageClient";

export default async function ReportsPage() {
  if (!REPORTS_ENABLED) {
    redirect("/dashboard");
  }

  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/dashboard");
  }

  const [forms, users] = await Promise.all([
    listPublishedFormOptions(),
    db.user.findMany({
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
  ]);

  return (
    <PageContent>
      <ReportsPageClient forms={forms} users={users} />
    </PageContent>
  );
}
