import { notFound } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getCasesForWorkflow } from "@/lib/services/case.service";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/session";
import { PageContent } from "@/components/layout/app-header";
import { RunWorkflowDetailClient } from "@/components/workflows/RunWorkflowDetailClient";

type PageProps = {
  params: Promise<{ workflowId: string }>;
};

export default async function RunWorkflowPage({ params }: PageProps) {
  const session = await requireAuth();
  const { workflowId } = await params;

  const workflow = await db.workflow.findUnique({
    where: { id: workflowId, status: "ACTIVE" },
  });
  if (!workflow) notFound();

  const cases = await getCasesForWorkflow(
    workflowId,
    session.user.id,
    session.user.role,
  );

  return (
    <PageContent>
      <RunWorkflowDetailClient
        workflowId={workflowId}
        workflowName={workflow.name}
        description={workflow.description}
        isAdmin={session.user.role === UserRole.ADMIN}
        cases={cases.map((c) => ({
          id: c.id,
          name: c.name,
          status: c.status,
          createdAt: c.createdAt,
          starterName: c.starter.fullName,
        }))}
      />
    </PageContent>
  );
}
