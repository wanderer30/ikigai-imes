import { notFound, redirect } from "next/navigation";
import { getPublishedFormFieldsForFill } from "@/lib/services/form.service";
import { getPCRAssemblyPrefillFromManagementBoard } from "@/lib/services/pcr-assembly-prefill.service";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { listActiveWorkerNames } from "@/lib/services/user.service";
import { DEFAULT_NURSE_NAMES } from "@/lib/constants/nurses";
import { requireAuth } from "@/lib/session";
import { PCRAssemblyForm } from "@/components/forms/production-control-record-assembly/PCRAssemblyForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function PCRAssemblyFillPage({ params }: PageProps) {
  const { formId } = await params;
  const session = await requireAuth();
  const result = await getPublishedFormFieldsForFill(formId);
  if (!result) notFound();

  if (result.form.name !== PCR_ASSEMBLY_FORM_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  const [shiftPrefill, workerNames] = await Promise.all([
    getPCRAssemblyPrefillFromManagementBoard(session.user.id),
    listActiveWorkerNames(),
  ]);
  const nurseNames = [...new Set([...DEFAULT_NURSE_NAMES, ...workerNames])];

  return (
    <PCRAssemblyForm
      formId={result.form.id}
      formVersionId={result.formVersionId}
      fields={result.fields}
      shiftPrefill={shiftPrefill}
      workerNames={workerNames}
      nurseNames={nurseNames}
    />
  );
}
