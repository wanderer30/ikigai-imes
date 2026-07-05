import { notFound } from "next/navigation";
import { getPublishedFormVersion } from "@/lib/services/form.service";
import { FillFormClient } from "@/components/forms/fill-form-client";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function FillFormPage({ params }: PageProps) {
  const { formId } = await params;
  const result = await getPublishedFormVersion(formId);
  if (!result) notFound();

  const { form, version } = result;

  return (
    <FillFormClient
      formId={form.id}
      formName={form.name}
      formVersionId={version.id}
      fields={version.fields.map((f) => ({
        id: f.id,
        label: f.label,
        fieldType: f.fieldType,
        isRequired: f.isRequired,
        options: f.options.map((o) => ({ value: o.value, label: o.label })),
        validationRules: f.validationRules,
      }))}
    />
  );
}
