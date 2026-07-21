import { Suspense } from "react";
import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getAuditLogs, listAuditActorOptions } from "@/lib/services/audit.service";
import { requireAuth } from "@/lib/session";
import { PageContent } from "@/components/layout/app-header";
import { ContentLoadingSkeleton } from "@/components/layout/page-loading";
import { AuditLogPageClient } from "@/components/audit/audit-log-page-client";

type PageProps = {
  searchParams: Promise<{
    page?: string;
    search?: string;
    category?: string;
    action?: string;
    actorId?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
};

async function AuditLogContent({
  query,
}: {
  query: Awaited<PageProps["searchParams"]>;
}) {
  const [result, users] = await Promise.all([
    getAuditLogs({
      page: query.page ? Number(query.page) : 1,
      pageSize: 50,
      search: query.search,
      category: query.category,
      action: query.action,
      actorId: query.actorId,
      dateFrom: query.dateFrom ? new Date(query.dateFrom) : undefined,
      dateTo: query.dateTo ? new Date(query.dateTo) : undefined,
    }),
    listAuditActorOptions(),
  ]);

  return (
    <AuditLogPageClient
      logs={result.logs}
      total={result.total}
      page={result.page}
      pageSize={result.pageSize}
      users={users}
      search={query.search ?? ""}
      category={query.category}
      action={query.action}
      actorId={query.actorId}
      dateFrom={query.dateFrom}
      dateTo={query.dateTo}
    />
  );
}

export default async function AuditLogPage({ searchParams }: PageProps) {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/dashboard");
  }

  const query = await searchParams;

  return (
    <PageContent>
      <Suspense fallback={<ContentLoadingSkeleton rows={8} label="Loading audit log" />}>
        <AuditLogContent query={query} />
      </Suspense>
    </PageContent>
  );
}
