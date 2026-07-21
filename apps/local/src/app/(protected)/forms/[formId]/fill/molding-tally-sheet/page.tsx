import { notFound, redirect } from "next/navigation";
import { getPublishedFormFieldsForFill } from "@/lib/services/form.service";
import { MOLDING_TALLY_SHEET_NAME } from "@/lib/constants/molding-tally-sheet";
import { MoldingTallySheetForm } from "@/components/forms/molding-tally-sheet/MoldingTallySheetForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function MoldingTallySheetFillPage({ params }: PageProps) {
  const { formId } = await params;
  const result = await getPublishedFormFieldsForFill(formId);
  if (!result) notFound();

  if (result.form.name !== MOLDING_TALLY_SHEET_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  return (
    <MoldingTallySheetForm
      formId={result.form.id}
      formVersionId={result.formVersionId}
      fields={result.fields}
    />
  );
}
