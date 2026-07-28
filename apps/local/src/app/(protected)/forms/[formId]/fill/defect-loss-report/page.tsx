import { notFound, redirect } from "next/navigation";
import { getPublishedFormFieldsForFill } from "@/lib/services/form.service";
import { getDefectLossReportPrefillValues } from "@/lib/services/defect-loss-report.service";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { requireAuth } from "@/lib/session";
import { DefectLossReportForm } from "@/components/forms/defect-loss-report/DefectLossReportForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function DefectLossReportFillPage({ params }: PageProps) {
  const { formId } = await params;
  const session = await requireAuth();
  const result = await getPublishedFormFieldsForFill(formId);
  if (!result) notFound();

  if (result.form.name !== DEFECT_LOSS_REPORT_FORM_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  const prefillValues = await getDefectLossReportPrefillValues(session.user.id);

  return (
    <DefectLossReportForm
      formId={result.form.id}
      formVersionId={result.formVersionId}
      fields={result.fields}
      prefillValues={prefillValues}
    />
  );
}
