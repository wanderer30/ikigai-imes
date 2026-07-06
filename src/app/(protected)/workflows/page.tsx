import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getWorkflows } from "@/lib/services/workflow.service";
import { requireAuth } from "@/lib/session";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";
import { WorkflowsTable } from "@/components/workflows/WorkflowsTable";

export default async function WorkflowsPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/dashboard");
  }

  const workflows = await getWorkflows();

  return (
    <PageContent>
      <AppHeader
        description="Link forms together in sequential workflows"
        actions={
          <ButtonLink href="/workflows/new" size="sm">
            + New Workflow
          </ButtonLink>
        }
      />
      <WorkflowsTable
        workflows={workflows.map((w) => ({
          id: w.id,
          name: w.name,
          status: w.status,
          processCount: w._count.processes,
          creatorName: w.creator.fullName,
          createdAt: w.createdAt,
        }))}
      />
    </PageContent>
  );
}
