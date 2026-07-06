import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { NewWorkflowClient } from "@/components/workflows/NewWorkflowClient";

export default async function NewWorkflowPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/dashboard");
  }

  return <NewWorkflowClient />;
}
