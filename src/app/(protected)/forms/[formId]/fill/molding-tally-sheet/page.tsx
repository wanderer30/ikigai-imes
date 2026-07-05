import { notFound, redirect } from "next/navigation";
import { getPublishedFormVersion } from "@/lib/services/form.service";
import { MOLDING_TALLY_SHEET_NAME } from "@/lib/constants/molding-tally-sheet";
import { MoldingTallySheetForm } from "@/components/forms/molding-tally-sheet/MoldingTallySheetForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function MoldingTallySheetFillPage({ params }: PageProps) {
  const { formId } = await params;
  const result = await getPublishedFormVersion(formId);
  if (!result) notFound();

  const { form, version } = result;

  if (form.name !== MOLDING_TALLY_SHEET_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  return (
    <MoldingTallySheetForm
      formId={form.id}
      formVersionId={version.id}
      fields={version.fields.map((f) => ({
        id: f.id,
        label: f.label,
      }))}
    />
  );
}
