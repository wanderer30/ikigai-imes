import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { getFormById } from "@/lib/services/form.service";
import {
  getSubmissions,
  listPublishedFormOptions,
} from "@/lib/services/submission.service";
import { requireAuth } from "@/lib/session";
import { PageContent } from "@/components/layout/app-header";
import { RecordsPageClient } from "@/components/records/records-page-client";

type PageProps = {
  params: Promise<{ formId: string }>;
  searchParams: Promise<{
    page?: string;
    search?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
};

async function FormRecordsContent({
  formId,
  formName,
  query,
  userId,
  isAdmin,
}: {
  formId: string;
  formName: string;
  query: Awaited<PageProps["searchParams"]>;
  userId: string;
  isAdmin: boolean;
}) {
  const [result, forms] = await Promise.all([
    getSubmissions({
      page: query.page ? Number(query.page) : 1,
      pageSize: 20,
      formId,
      search: query.search,
      status: query.status as SubmissionStatus | undefined,
      dateFrom: query.dateFrom ? new Date(query.dateFrom) : undefined,
      dateTo: query.dateTo ? new Date(query.dateTo) : undefined,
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
      basePath={`/forms/${formId}/records`}
      fixedFormId={formId}
      isAdmin={isAdmin}
      currentUserId={userId}
      search={query.search ?? ""}
      status={query.status}
      dateFrom={query.dateFrom}
      dateTo={query.dateTo}
      breadcrumb={
        <nav className="text-sm text-muted-foreground">
          <Link href="/forms/manage" className="hover:text-foreground">
            Manage Forms
          </Link>
          <span className="mx-2">›</span>
          <Link href={`/forms/${formId}`} className="hover:text-foreground">
            {formName}
          </Link>
          <span className="mx-2">›</span>
          <span className="text-foreground">Records</span>
        </nav>
      }
      description={`Submissions for ${formName}`}
    />
  );
}

export default async function FormRecordsPage({ params, searchParams }: PageProps) {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/records");
  }

  const { formId } = await params;
  const query = await searchParams;

  const form = await getFormById(formId);
  if (!form) notFound();

  return (
    <PageContent>
      <Suspense
        fallback={
          <div className="text-slate-500 dark:text-slate-400">Loading records...</div>
        }
      >
        <FormRecordsContent
          formId={formId}
          formName={form.name}
          query={query}
          userId={session.user.id}
          isAdmin
        />
      </Suspense>
    </PageContent>
  );
}
