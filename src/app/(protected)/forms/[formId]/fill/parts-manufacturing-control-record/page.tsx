import { notFound, redirect } from "next/navigation";
import { getPublishedFormVersion } from "@/lib/services/form.service";
import { PMCR_FORM_NAME } from "@/lib/constants/parts-manufacturing-control-record";
import { PMCRForm } from "@/components/forms/parts-manufacturing-control-record/PMCRForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function PMCRFillPage({ params }: PageProps) {
  const { formId } = await params;
  const result = await getPublishedFormVersion(formId);
  if (!result) notFound();

  const { form, version } = result;

  if (form.name !== PMCR_FORM_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  return (
    <PMCRForm
      formId={form.id}
      formVersionId={version.id}
      fields={version.fields.map((f) => ({
        id: f.id,
        label: f.label,
      }))}
    />
  );
}
