import { notFound, redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/session";
import { WorkflowSettingsClient } from "@/components/workflows/WorkflowSettingsClient";

type PageProps = {
  params: Promise<{ workflowId: string }>;
};

export default async function WorkflowSettingsPage({ params }: PageProps) {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/dashboard");
  }

  const { workflowId } = await params;
  const workflow = await db.workflow.findUnique({ where: { id: workflowId } });
  if (!workflow) notFound();

  return (
    <WorkflowSettingsClient
      workflowId={workflow.id}
      name={workflow.name}
      description={workflow.description}
      status={workflow.status}
    />
  );
}
