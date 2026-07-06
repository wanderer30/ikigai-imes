import { notFound } from "next/navigation";
import { getCaseDetail } from "@/lib/services/case.service";
import { requireAuth } from "@/lib/session";
import { BackLink, PageContent } from "@/components/layout/app-header";
import { CaseProgressClient } from "@/components/workflows/RunWorkflowClient";

type PageProps = {
  params: Promise<{ workflowId: string; caseId: string }>;
};

export default async function CaseViewPage({ params }: PageProps) {
  const session = await requireAuth();
  const { workflowId, caseId } = await params;

  let detail;
  try {
    detail = await getCaseDetail(caseId, session.user.id, session.user.role);
  } catch {
    notFound();
  }

  if (!detail || detail.workflowId !== workflowId) notFound();

  return (
    <PageContent>
      <BackLink href={`/run/${workflowId}`}>Back to workflow</BackLink>
      <div className="mt-4">
        <CaseProgressClient
          workflowId={workflowId}
          caseId={caseId}
          caseName={detail.name}
          caseStatus={detail.status}
          steps={detail.steps}
        />
      </div>
    </PageContent>
  );
}
