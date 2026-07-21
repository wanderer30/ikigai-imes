import { notFound, redirect } from "next/navigation";
import { getPublishedFormVersion } from "@/lib/services/form.service";
import { getDedicatedFillPath } from "@/lib/constants/form-routing";
import { FillFormClient } from "@/components/forms/fill-form-client";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function FillFormPage({ params }: PageProps) {
  const { formId } = await params;
  const result = await getPublishedFormVersion(formId);
  if (!result) notFound();

  const { form, version, sections } = result;

  const dedicatedPath = getDedicatedFillPath(form.name, formId);
  if (dedicatedPath) {
    redirect(dedicatedPath);
  }

  return (
    <FillFormClient
      formId={form.id}
      formName={form.name}
      formVersionId={version.id}
      sections={sections}
    />
  );
}
