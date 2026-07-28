import { notFound, redirect } from "next/navigation";
import { getPublishedFormFieldsForFill } from "@/lib/services/form.service";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { PCRAssemblyForm } from "@/components/forms/production-control-record-assembly/PCRAssemblyForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function PCRAssemblyFillPage({ params }: PageProps) {
  const { formId } = await params;
  const result = await getPublishedFormFieldsForFill(formId);
  if (!result) notFound();

  if (result.form.name !== PCR_ASSEMBLY_FORM_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  return (
    <PCRAssemblyForm
      formId={result.form.id}
      formVersionId={result.formVersionId}
      fields={result.fields}
    />
  );
}
