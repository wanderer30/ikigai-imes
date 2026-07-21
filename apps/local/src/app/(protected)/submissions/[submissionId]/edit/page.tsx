import { redirect } from "next/navigation";

type PageProps = {
  params: Promise<{ submissionId: string }>;
};

export default async function LegacyEditSubmissionPage({ params }: PageProps) {
  const { submissionId } = await params;
  redirect(`/records/${submissionId}/edit`);
}
