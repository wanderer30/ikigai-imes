import { notFound, redirect } from "next/navigation";
import { FormStatus, UserRole } from "@prisma/client";
import { requireAuth, isDeveloper } from "@/lib/session";
import { getFormById } from "@/lib/services/form.service";
import { groupVersionIntoSections } from "@/lib/services/form-sections";
import { FormBuilderPageClient } from "@/components/forms/form-builder-page-client";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export const dynamic = "force-dynamic";

export default async function FormBuilderPage({ params }: PageProps) {
  const session = await requireAuth();
  if (
    session.user.role !== UserRole.ADMIN ||
    !isDeveloper(session.user.role as UserRole, session.user.username)
  ) {
    redirect("/forms/assembly");
  }

  const { formId } = await params;
  const form = await getFormById(formId);
  if (!form) notFound();

  const draftVersion =
    form.versions.find((v) => !v.publishedAt) ?? form.versions[0];
  const hasUnpublishedDraft = Boolean(
    draftVersion && draftVersion.publishedAt === null,
  );

  const sections = draftVersion ? groupVersionIntoSections(draftVersion) : [];

  return (
    <FormBuilderPageClient
      formId={form.id}
      formStatus={form.status}
      hasUnpublishedDraft={hasUnpublishedDraft}
      hasPublishedVersion={form.versions.some((v) => v.publishedAt !== null)}
      draftHasSubmissions={(draftVersion?._count.submissions ?? 0) > 0}
      initialData={{
        name: form.name,
        description: form.description,
        department: form.department,
        sections,
      }}
    />
  );
}
