import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { Plus } from "lucide-react";
import { requireAuth } from "@/lib/session";
import { listForms } from "@/lib/services/form.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";
import { ManageFormsClient } from "@/components/forms/manage-forms-client";

export default async function ManageFormsPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  const forms = await listForms();

  return (
    <PageContent>
      <AppHeader
        title="Manage Forms"
        description="Create, edit, and publish form templates"
        actions={
          <ButtonLink href="/forms/new" className="bg-blue-600 text-white hover:bg-blue-700">
            <Plus className="mr-2 h-4 w-4" />
            New Form
          </ButtonLink>
        }
      />
      <ManageFormsClient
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
