import { notFound, redirect } from "next/navigation";
import { getPublishedFormFieldsForFill } from "@/lib/services/form.service";
import { listActiveWorkerNames } from "@/lib/services/user.service";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { ManagementBoardForm } from "@/components/forms/management-board/ManagementBoardForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function ManagementBoardFillPage({ params }: PageProps) {
  const { formId } = await params;
  const [result, workerNames] = await Promise.all([
    getPublishedFormFieldsForFill(formId),
    listActiveWorkerNames(),
  ]);
  if (!result) notFound();

  if (result.form.name !== MANAGEMENT_BOARD_FORM_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  return (
    <ManagementBoardForm
      formId={result.form.id}
      formVersionId={result.formVersionId}
      fields={result.fields}
      workerNames={workerNames}
    />
  );
}
