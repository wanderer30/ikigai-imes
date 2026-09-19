import { Suspense } from "react";
import { SubmissionStatus, UserRole } from "@prisma/client";
import {
  getSubmissions,
  listPublishedFormOptions,
} from "@/lib/services/submission.service";
import { requireAuth } from "@/lib/session";
import { PageContent } from "@/components/layout/app-header";
import { ContentLoadingSkeleton } from "@/components/layout/page-loading";
import { RecordsPageClient } from "@/components/records/records-page-client";

type PageProps = {
  searchParams: Promise<{
    page?: string;
    search?: string;
    status?: string;
    formId?: string;
    dateFrom?: string;
    dateTo?: string;
    productionDayKey?: string;
    lifecycleStatus?: string;
  }>;
};

async function RecordsContent({
  query,
  userId,
  isAdmin,
}: {
  query: Awaited<PageProps["searchParams"]>;
  userId: string;
  isAdmin: boolean;
}) {
  const [result, forms] = await Promise.all([
    getSubmissions({
      page: query.page ? Number(query.page) : 1,
      pageSize: 20,
      search: query.search,
      status: query.status as SubmissionStatus | undefined,
      formId: query.formId,
      dateFrom: query.dateFrom ? new Date(query.dateFrom) : undefined,
      dateTo: query.dateTo ? new Date(query.dateTo) : undefined,
      productionDayKey: query.productionDayKey,
      lifecycleStatus: query.lifecycleStatus as "ACTIVE" | "ARCHIVED" | undefined,
      userId: isAdmin ? undefined : userId,
      sortBy: "createdAt",
      sortOrder: "desc",
    }),
    listPublishedFormOptions(),
  ]);

  return (
    <RecordsPageClient
      submissions={result.submissions}
      total={result.total}
      page={result.page}
      pageSize={result.pageSize}
      forms={forms}
      basePath="/records"
      isAdmin={isAdmin}
      currentUserId={userId}
      search={query.search ?? ""}
      status={query.status}
      dateFrom={query.dateFrom}
      dateTo={query.dateTo}
      productionDayKey={query.productionDayKey}
      lifecycleStatus={query.lifecycleStatus}
      description="Historical and current production records — filter by production day or Active/Archived"
    />
  );
}

export default async function RecordsPage({ searchParams }: PageProps) {
  const session = await requireAuth();
  const query = await searchParams;
  const isAdmin = session.user.role === UserRole.ADMIN;

  return (
    <PageContent>
      <Suspense fallback={<ContentLoadingSkeleton rows={8} label="Loading records" />}>
        <RecordsContent
          query={query}
          userId={session.user.id}
          isAdmin={isAdmin}
        />
      </Suspense>
    </PageContent>
  );
}
