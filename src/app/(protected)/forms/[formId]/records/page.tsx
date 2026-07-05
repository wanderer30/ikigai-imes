import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { getFormById } from "@/lib/services/form.service";
import { listSubmissions } from "@/lib/services/submission.service";
import { requireAuth } from "@/lib/session";
import {
  MOLDING_TALLY_SHEET_NAME,
  getMoldingFillPath,
} from "@/lib/constants/molding-tally-sheet";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { RecordsTable } from "@/components/records/records-table";

type PageProps = {
  params: Promise<{ formId: string }>;
  searchParams: Promise<{
    page?: string;
    pageSize?: string;
    search?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
  }>;
};

async function RecordsContent({
  formId,
  fillHref,
  query,
}: {
  formId: string;
  fillHref?: string;
  query: PageProps["searchParams"] extends Promise<infer T> ? T : never;
}) {
  const result = await listSubmissions(formId, {
    page: query.page ? Number(query.page) : 1,
    pageSize: query.pageSize ? Number(query.pageSize) : 10,
    search: query.search,
    status: query.status as SubmissionStatus | undefined,
    sortBy: (query.sortBy as "createdAt" | "updatedAt" | "status") ?? "createdAt",
    sortOrder: (query.sortOrder as "asc" | "desc") ?? "desc",
  });

  return (
    <RecordsTable
      formId={formId}
      fillHref={fillHref}
      submissions={result.items}
      total={result.total}
      page={result.page}
      pageSize={result.pageSize}
      search={query.search ?? ""}
      status={query.status as SubmissionStatus | undefined}
      sortBy={query.sortBy ?? "createdAt"}
      sortOrder={(query.sortOrder as "asc" | "desc") ?? "desc"}
    />
  );
}

export default async function FormRecordsPage({ params, searchParams }: PageProps) {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  const { formId } = await params;
  const query = await searchParams;

  const form = await getFormById(formId);
  if (!form) notFound();

  const fillHref =
    form.status === "PUBLISHED"
      ? form.name === MOLDING_TALLY_SHEET_NAME
        ? getMoldingFillPath(formId)
        : `/forms/${formId}/fill`
      : undefined;

  return (
    <PageContent>
      <AppHeader description="Search, filter, and manage form submissions" />
      <Suspense fallback={<div className="text-slate-500 dark:text-slate-400">Loading records...</div>}>
        <RecordsContent formId={formId} fillHref={fillHref} query={query} />
      </Suspense>
    </PageContent>
  );
}
