import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { getActiveWorkflows } from "@/lib/services/case.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { RunWorkflowsClient } from "@/components/workflows/RunWorkflowClient";

export default async function RunWorkflowsPage() {
  const session = await requireAuth();
  const workflows = await getActiveWorkflows();

  return (
    <PageContent>
      <AppHeader description="Start or resume a multi-step job" />
      <RunWorkflowsClient
        isAdmin={session.user.role === UserRole.ADMIN}
        workflows={workflows.map((w) => ({
          id: w.id,
          name: w.name,
          description: w.description,
          processCount: w._count.processes,
          lastRunAt: w.cases[0]?.createdAt ?? null,
        }))}
      />
    </PageContent>
  );
}
