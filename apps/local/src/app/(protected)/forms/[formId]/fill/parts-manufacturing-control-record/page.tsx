import { notFound, redirect } from "next/navigation";
import { getPublishedFormFieldsForFill } from "@/lib/services/form.service";
import { PMCR_FORM_NAME } from "@/lib/constants/parts-manufacturing-control-record";
import { PMCRForm } from "@/components/forms/parts-manufacturing-control-record/PMCRForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function PMCRFillPage({ params }: PageProps) {
  const { formId } = await params;
  const result = await getPublishedFormFieldsForFill(formId);
  if (!result) notFound();

  if (result.form.name !== PMCR_FORM_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  return (
    <PMCRForm
      formId={result.form.id}
      formVersionId={result.formVersionId}
      fields={result.fields}
    />
  );
}
