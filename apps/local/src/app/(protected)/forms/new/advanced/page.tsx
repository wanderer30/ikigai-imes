import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth, isDeveloper } from "@/lib/session";
import { listPublishedFormsForTemplates } from "@/lib/services/form.service";
import { AdvancedFormPageClient } from "@/components/forms/advanced-form-page-client";

export default async function AdvancedNewFormPage() {
  const session = await requireAuth();
  if (
    session.user.role !== UserRole.ADMIN ||
    !isDeveloper(session.user.role as UserRole, session.user.username)
  ) {
    redirect("/forms/assembly");
  }

  const publishedForms = await listPublishedFormsForTemplates();

  return <AdvancedFormPageClient publishedForms={publishedForms} />;
}
