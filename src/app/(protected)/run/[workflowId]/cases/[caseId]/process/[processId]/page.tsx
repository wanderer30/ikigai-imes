import { notFound } from "next/navigation";
import { getProcessInstanceForFill } from "@/lib/services/case.service";
import { getPublishedFormVersion } from "@/lib/services/form.service";
import {
  getPrefillValues,
  getPreviousSubmissionSummaries,
} from "@/lib/services/prefill.service";
import { requireAuth } from "@/lib/session";
import { ProcessFillClient } from "@/components/workflows/ProcessFillClient";

type PageProps = {
  params: Promise<{ workflowId: string; caseId: string; processId: string }>;
};

export default async function ProcessFillPage({ params }: PageProps) {
  const session = await requireAuth();
  const { workflowId, caseId, processId } = await params;

  let instance;
  try {
    instance = await getProcessInstanceForFill(
      caseId,
      processId,
      session.user.id,
      session.user.role,
    );
  } catch {
    notFound();
  }

  if (instance.case.workflowId !== workflowId) notFound();

  const formId = instance.process.formId;
  const published = await getPublishedFormVersion(formId);
  if (!published) notFound();

  const [prefillValues, previousSummaries] = await Promise.all([
    getPrefillValues(caseId, published.version.id),
    getPreviousSubmissionSummaries(caseId),
  ]);

  return (
    <ProcessFillClient
      workflowId={workflowId}
      caseId={caseId}
      processId={processId}
      processName={instance.process.name}
      workflowName={instance.case.workflow.name}
      formVersionId={published.version.id}
      sections={published.sections}
      prefillValues={prefillValues}
      previousSummaries={previousSummaries}
    />
  );
}
