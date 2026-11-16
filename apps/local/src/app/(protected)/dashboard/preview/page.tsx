import { notFound } from "next/navigation";
import { PageContent } from "@/components/layout/app-header";
import { AssemblyDashboardView } from "@/components/dashboard/AssemblyDashboardView";
import {
  SAMPLE_NOW,
  buildSampleDashboardStats,
  parseSampleLineCount,
} from "@/lib/dashboard/assembly-board-fixtures";

export const dynamic = "force-dynamic";

/**
 * Development-only visual check of the assembly board with SAMPLE fixtures
 * (`?lines=0..13`, default 3). No database access and no live polling.
 */
export default async function DashboardPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ lines?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();

  const { lines } = await searchParams;
  const stats = buildSampleDashboardStats(parseSampleLineCount(lines));

  return (
    <PageContent fill>
      <AssemblyDashboardView stats={stats} isAdmin fixedNow={SAMPLE_NOW} sample />
    </PageContent>
  );
}
