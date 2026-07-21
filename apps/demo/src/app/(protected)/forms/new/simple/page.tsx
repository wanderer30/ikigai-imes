import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { SimpleFormWizard } from "@/components/forms/simple-builder/SimpleFormWizard";

export default async function SimpleNewFormPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  return <SimpleFormWizard />;
}
