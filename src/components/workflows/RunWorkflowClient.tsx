"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCircle2, Circle, Lock, PlayCircle } from "lucide-react";
import { SubmissionStatus } from "@prisma/client";
import { toast } from "sonner";
import { startCaseAction } from "@/lib/actions/case.actions";
import { formatSubmissionDate } from "@/lib/utils/dates";
import { SubmissionStatusBadge } from "@/components/records/SubmissionStatusBadge";
import { ButtonLink } from "@/components/ui/button-link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type WorkflowCard = {
  id: string;
  name: string;
  description: string | null;
  processCount: number;
  lastRunAt: Date | null;
};

type RunWorkflowsClientProps = {
  workflows: WorkflowCard[];
  isAdmin?: boolean;
};

export function RunWorkflowsClient({ workflows, isAdmin }: RunWorkflowsClientProps) {
  const router = useRouter();
  const [starting, setStarting] = useState<string | null>(null);

  async function handleStart(workflowId: string) {
    setStarting(workflowId);
    const result = await startCaseAction(workflowId);
    setStarting(null);
    if (!result.success || !result.data) {
      toast.error(result.error ?? "Failed to start");
      return;
    }
    router.push(`/run/${workflowId}/cases/${result.data.id}`);
  }

  if (workflows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <PlayCircle className="size-12 text-muted-foreground/40" />
        <div className="max-w-md space-y-2">
          <p className="font-medium text-foreground">No workflows to start yet</p>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? "Create a process flow, add form steps, then return here to start a job."
              : "An admin needs to set up and activate a process flow before you can start a job here."}
          </p>
        </div>
        {isAdmin ? (
          <ButtonLink href="/workflows" size="sm">
            Go to Process Flow
          </ButtonLink>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {workflows.map((wf) => (
        <div
          key={wf.id}
          className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900"
        >
          <div className="mb-3 flex items-start gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <PlayCircle className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-foreground">{wf.name}</h3>
              {wf.description ? (
                <p className="mt-0.5 text-sm text-muted-foreground line-clamp-2">
                  {wf.description}
                </p>
              ) : null}
            </div>
          </div>
          <p className="mb-4 text-xs text-muted-foreground">
            {wf.processCount === 0 ? (
              <span className="text-amber-600 dark:text-amber-400">
                No steps configured yet
              </span>
            ) : (
              <>
                {wf.processCount} step{wf.processCount === 1 ? "" : "s"}
                {wf.lastRunAt
                  ? ` · Last run: ${formatSubmissionDate(wf.lastRunAt)}`
                  : ""}
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => handleStart(wf.id)}
              disabled={starting === wf.id || wf.processCount === 0}
            >
              {starting === wf.id ? "Starting..." : "Start New Run"}
            </Button>
            <ButtonLink href={`/run/${wf.id}`} variant="outline" size="sm">
              View My Cases
            </ButtonLink>
          </div>
        </div>
      ))}
    </div>
  );
}

type CaseStep = {
  processId: string;
  processName: string;
  formName: string;
  order: number;
  instanceStatus: string;
  submissionId: string | null;
  submissionStatus: SubmissionStatus | null;
  unlocked: boolean;
  isCurrent: boolean;
};

export function CaseProgressClient({
  workflowId,
  caseId,
  caseName,
  caseStatus,
  steps,
}: {
  workflowId: string;
  caseId: string;
  caseName: string | null;
  caseStatus: string;
  steps: CaseStep[];
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm text-muted-foreground">Case</p>
          <h2 className="font-heading text-lg font-semibold">
            {caseName ?? "Workflow run"}
          </h2>
        </div>
        <span
          className={cn(
            "rounded-md px-2 py-0.5 text-xs font-medium",
            caseStatus === "COMPLETED"
              ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400"
              : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400",
          )}
        >
          {caseStatus.replace("_", " ")}
        </span>
      </div>

      <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
        {steps.map((step) => {
          const done =
            step.instanceStatus === "DONE" &&
            step.submissionStatus === SubmissionStatus.DONE;

          return (
            <li
              key={step.processId}
              className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                {done ? (
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-600" />
                ) : step.isCurrent ? (
                  <Circle className="mt-0.5 size-5 shrink-0 fill-primary text-primary" />
                ) : (
                  <Lock className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                )}
                <div>
                  <p className="font-medium text-foreground">
                    Step {step.order}: {step.processName}
                  </p>
                  <p className="text-sm text-muted-foreground">{step.formName}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:shrink-0">
                {step.submissionStatus ? (
                  <SubmissionStatusBadge status={step.submissionStatus} />
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {done ? "Done" : step.unlocked ? "Ready" : "Locked"}
                  </span>
                )}
                {done && step.submissionId ? (
                  <ButtonLink
                    href={`/records/${step.submissionId}`}
                    variant="outline"
                    size="sm"
                  >
                    View
                  </ButtonLink>
                ) : step.unlocked && !done ? (
                  <ButtonLink
                    href={`/run/${workflowId}/cases/${caseId}/process/${step.processId}`}
                    size="sm"
                  >
                    Fill Form
                  </ButtonLink>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
