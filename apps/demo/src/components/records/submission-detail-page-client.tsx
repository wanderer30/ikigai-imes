"use client";

import { UserRole, SubmissionStatus } from "@prisma/client";
import { Printer } from "lucide-react";
import { canEditSubmission } from "@/lib/submission-access";
import type { SubmissionDetail } from "@/lib/services/submission.service";
import { BackLink, PageCard, PageContent } from "@/components/layout/app-header";
import { SubmissionDetail as SubmissionDetailView } from "@/components/records/SubmissionDetail";
import { SubmissionStatusMenu } from "@/components/records/SubmissionStatusMenu";
import { ButtonLink } from "@/components/ui/button-link";
import { Button } from "@/components/ui/button";

type SubmissionDetailPageClientProps = {
  detail: SubmissionDetail;
  isAdmin: boolean;
  currentUserId: string;
};

export function SubmissionDetailPageClient({
  detail,
  isAdmin,
  currentUserId,
}: SubmissionDetailPageClientProps) {
  const editable = canEditSubmission(
    { createdBy: detail.createdBy, status: detail.status },
    currentUserId,
    isAdmin ? UserRole.ADMIN : UserRole.STANDARD_USER,
  );

  return (
    <PageContent>
      <BackLink href="/records" className="no-print">
        Back to Records
      </BackLink>

      <div className="no-print mb-4 flex flex-wrap items-start justify-end gap-2">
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
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.print()}
        >
          <Printer className="mr-2 size-4" />
          Print
        </Button>
      </div>

      <PageCard className="max-w-4xl">
        <SubmissionDetailView detail={detail} />
      </PageCard>
    </PageContent>
  );
}
