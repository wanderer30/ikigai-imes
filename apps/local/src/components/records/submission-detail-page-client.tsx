"use client";

import { UserRole } from "@prisma/client";
import { Printer } from "lucide-react";
import { canEditSubmission } from "@/lib/submission-access";
import type { SubmissionDetail } from "@/lib/services/submission.service";
import { isAssemblyDedicatedForm } from "@/lib/types/dedicated-form-edit";
import { BackLink, PageCard, PageContent } from "@/components/layout/app-header";
import { SubmissionDetail as SubmissionDetailView } from "@/components/records/SubmissionDetail";
import { SubmissionStatusMenu } from "@/components/records/SubmissionStatusMenu";
import { SubmissionStatusBadge } from "@/components/records/SubmissionStatusBadge";
import { DedicatedFormRenderer } from "@/components/forms/DedicatedFormRenderer";
import { ButtonLink } from "@/components/ui/button-link";
import { Button } from "@/components/ui/button";

type PaperViewField = { id: string; label: string };

type SubmissionDetailPageClientProps = {
  detail: SubmissionDetail;
  isAdmin: boolean;
  currentUserId: string;
  paperView?: {
    formId: string;
    formVersionId: string;
    formName: string;
    fields: PaperViewField[];
    initialValuesByLabel: Record<string, string>;
  } | null;
};

export function SubmissionDetailPageClient({
  detail,
  isAdmin,
  currentUserId,
  paperView = null,
}: SubmissionDetailPageClientProps) {
  const editable = canEditSubmission(
    { createdBy: detail.createdBy, status: detail.status },
    currentUserId,
    isAdmin ? UserRole.ADMIN : UserRole.STANDARD_USER,
  );

  const usePaperView = Boolean(
    paperView && isAssemblyDedicatedForm(paperView.formName),
  );

  return (
    <PageContent>
      <BackLink href="/records" className="no-print">
        Back to Records
      </BackLink>

      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SubmissionStatusBadge status={detail.status} />
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {detail.formName}
          </span>
        </div>
        <div className="flex flex-wrap items-start justify-end gap-2">
          {editable ? (
            <ButtonLink href={`/records/${detail.id}/edit`} size="sm">
              Edit
            </ButtonLink>
          ) : null}
          {isAdmin ? (
            <SubmissionStatusMenu
              submissionId={detail.id}
              currentStatus={detail.status}
              variant="button"
            />
          ) : null}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-2 size-4" />
            Print
          </Button>
        </div>
      </div>

      {usePaperView && paperView ? (
        <div className="submission-detail-print mx-auto max-w-[1400px]">
          <DedicatedFormRenderer
            formId={paperView.formId}
            formName={paperView.formName}
            formVersionId={paperView.formVersionId}
            fields={paperView.fields}
            mode="view"
            submissionId={detail.id}
            initialStatus={detail.status}
            initialValuesByLabel={paperView.initialValuesByLabel}
          />
        </div>
      ) : (
        <PageCard className="max-w-4xl">
          <SubmissionDetailView detail={detail} />
        </PageCard>
      )}
    </PageContent>
  );
}
