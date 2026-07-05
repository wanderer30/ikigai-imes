import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { Plus } from "lucide-react";
import { getFormById } from "@/lib/services/form.service";
import { listSubmissions } from "@/lib/services/submission.service";
import { requireAuth } from "@/lib/session";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { RecordsTable } from "@/components/records/records-table";
import { ButtonLink } from "@/components/ui/button-link";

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
  query,
}: {
  formId: string;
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

  const isPublished = form.status === "PUBLISHED";

  return (
    <PageContent>
      <AppHeader
        title={`${form.name} — Records`}
        description="Search, filter, and manage form submissions"
        actions={
          isPublished ? (
            <ButtonLink
              href={`/forms/${formId}/fill`}
              className="bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus className="mr-2 h-4 w-4" />
              New Entry
            </ButtonLink>
          ) : undefined
        }
      />
      <Suspense fallback={<div className="text-gray-500 dark:text-gray-400">Loading records...</div>}>
        <RecordsContent formId={formId} query={query} />
      </Suspense>
    </PageContent>
  );
}
