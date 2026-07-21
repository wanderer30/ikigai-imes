import { notFound } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getSubmissionDetail } from "@/lib/services/submission.service";
import { requireAuth } from "@/lib/session";
import { SubmissionDetailPageClient } from "@/components/records/submission-detail-page-client";

type PageProps = {
  params: Promise<{ submissionId: string }>;
};

export default async function SubmissionDetailPage({ params }: PageProps) {
  const session = await requireAuth();
  const { submissionId } = await params;

  try {
    const detail = await getSubmissionDetail(
      submissionId,
      session.user.id,
      session.user.role,
    );

    return (
      <SubmissionDetailPageClient
        detail={detail}
        isAdmin={session.user.role === UserRole.ADMIN}
        currentUserId={session.user.id}
      />
    );
  } catch {
    notFound();
  }
}
