import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth, isDeveloper } from "@/lib/session";
import { listForms } from "@/lib/services/form.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { ManageFormsClient } from "@/components/forms/manage-forms-client";

export default async function ManageFormsPage() {
  const session = await requireAuth();
  if (
    session.user.role !== UserRole.ADMIN ||
    !isDeveloper(session.user.role as UserRole, session.user.username)
  ) {
    redirect("/forms/assembly");
  }

  const forms = await listForms();

  return (
    <PageContent>
      <AppHeader description="Create, edit, and publish form templates" />
      <ManageFormsClient
        forms={forms.map((form) => {
          const latestVersion = form.versions[0];
          return {
            id: form.id,
            name: form.name,
            department: form.department,
            status: form.status,
            createdAt: form.createdAt,
            creator: form.creator,
            versionCount: form._count.versions,
            fieldCount: latestVersion?._count.fields ?? 0,
            submissionCount: latestVersion?._count.submissions ?? 0,
          };
        })}
      />
    </PageContent>
  );
}
