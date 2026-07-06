import { notFound, redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  getWorkflowWithProcesses,
  listPublishedFormsForPalette,
} from "@/lib/services/workflow.service";
import { requireAuth } from "@/lib/session";
import { PageContent } from "@/components/layout/app-header";
import { FlowEditor } from "@/components/workflows/FlowEditor";

type PageProps = {
  params: Promise<{ workflowId: string }>;
};

export default async function WorkflowEditorPage({ params }: PageProps) {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/dashboard");
  }

  const { workflowId } = await params;
  const [workflow, publishedForms] = await Promise.all([
    getWorkflowWithProcesses(workflowId),
    listPublishedFormsForPalette(),
  ]);

  if (!workflow) notFound();

  return (
    <PageContent>
      <div className="max-w-none">
        <FlowEditor
        workflowId={workflow.id}
        workflowName={workflow.name}
        processes={workflow.processes.map((p) => ({
          id: p.id,
          name: p.name,
          formId: p.formId,
          order: p.order,
          isInitial: p.isInitial,
          positionX: p.positionX,
          positionY: p.positionY,
          fieldCount: p.form.versions[0]?._count.fields ?? 0,
        }))}
        edges={workflow.edges.map((e) => ({
          id: e.id,
          sourceId: e.sourceId,
          targetId: e.targetId,
        }))}
        publishedForms={publishedForms}
        />
      </div>
    </PageContent>
  );
}
