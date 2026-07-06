"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { startCaseAction } from "@/lib/actions/case.actions";
import { formatSubmissionDate } from "@/lib/utils/dates";
import { AppHeader } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";
import { Button } from "@/components/ui/button";

type CaseRow = {
  id: string;
  name: string | null;
  status: string;
  createdAt: Date;
  starterName: string;
};

type RunWorkflowDetailClientProps = {
  workflowId: string;
  workflowName: string;
  description: string | null;
  isAdmin: boolean;
  cases: CaseRow[];
};

export function RunWorkflowDetailClient({
  workflowId,
  workflowName,
  description,
  isAdmin,
  cases,
}: RunWorkflowDetailClientProps) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);

  async function handleStart() {
    setStarting(true);
    const result = await startCaseAction(workflowId);
    setStarting(false);
    if (!result.success || !result.data) {
      toast.error(result.error ?? "Failed to start case");
      return;
    }
    router.push(`/run/${workflowId}/cases/${result.data.id}`);
  }

  return (
    <div className="space-y-4">
      <AppHeader
        description={description ?? workflowName}
        actions={
          <Button size="sm" onClick={handleStart} disabled={starting}>
            {starting ? "Starting..." : "Start New Case"}
          </Button>
        }
      />
      <div className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">
          {isAdmin ? "All cases" : "My cases"}
        </h2>
        {cases.length === 0 ? (
          <p className="text-sm text-muted-foreground">No cases yet for this workflow.</p>
        ) : (
          <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
            {cases.map((c) => (
              <li key={c.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <Link
                    href={`/run/${workflowId}/cases/${c.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {c.name ?? `Case ${c.id.slice(0, 8)}`}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {c.status} · {formatSubmissionDate(c.createdAt)}
                    {isAdmin ? ` · ${c.starterName}` : ""}
                  </p>
                </div>
                <ButtonLink
                  href={`/run/${workflowId}/cases/${c.id}`}
                  variant="outline"
                  size="sm"
                >
                  Open
                </ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
