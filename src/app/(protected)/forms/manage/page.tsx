import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { listForms, listPublishedFormsForTemplates } from "@/lib/services/form.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { ManageFormsClient } from "@/components/forms/manage-forms-client";

export default async function ManageFormsPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  const forms = await listForms();
  const publishedForms = await listPublishedFormsForTemplates();

  return (
    <PageContent>
      <AppHeader description="Create, edit, and publish form templates" />
      <ManageFormsClient
        publishedForms={publishedForms}
        forms={forms.map((form) => {
          const latestVersion = form.versions[0];
          return {
            id: form.id,
            name: form.name,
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
