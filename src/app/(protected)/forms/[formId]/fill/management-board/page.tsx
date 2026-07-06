import { notFound, redirect } from "next/navigation";
import { getPublishedFormVersion } from "@/lib/services/form.service";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { ManagementBoardForm } from "@/components/forms/management-board/ManagementBoardForm";

type PageProps = {
  params: Promise<{ formId: string }>;
};

export default async function ManagementBoardFillPage({ params }: PageProps) {
  const { formId } = await params;
  const result = await getPublishedFormVersion(formId);
  if (!result) notFound();

  const { form, version } = result;

  if (form.name !== MANAGEMENT_BOARD_FORM_NAME) {
    redirect(`/forms/${formId}/fill`);
  }

  return (
    <ManagementBoardForm
      formId={form.id}
      formVersionId={version.id}
      fields={version.fields.map((f) => ({
        id: f.id,
        label: f.label,
      }))}
    />
  );
}
