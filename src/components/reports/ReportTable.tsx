"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type {
  FormActivityRow,
  SubmissionSummaryRow,
  UserActivityRow,
  WorkflowCaseRow,
} from "@/lib/services/reports.service";
import { submissionStatusLabels } from "@/lib/constants";
import { formatSubmissionDate, shortRecordId } from "@/lib/utils/dates";
import { SubmissionStatusBadge } from "@/components/records/SubmissionStatusBadge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ReportType } from "@/lib/validation/reports.schema";

type ReportTableProps = {
  reportType: ReportType;
  submissionsSummary?: {
    rows: SubmissionSummaryRow[];
    summary: { total: number; done: number; pending: number; needsRevision: number };
  };
  formActivity?: { rows: FormActivityRow[] };
  userActivity?: { rows: UserActivityRow[] };
  workflowCase?: { rows: WorkflowCaseRow[] };
};

export function ReportTable({
  reportType,
  submissionsSummary,
  formActivity,
  userActivity,
  workflowCase,
}: ReportTableProps) {
  if (reportType === "submissions-summary" && submissionsSummary) {
    const { rows, summary } = submissionsSummary;
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Record ID</TableHead>
            <TableHead>Form Name</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Submitted By</TableHead>
            <TableHead>Date Submitted</TableHead>
            <TableHead>Last Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="font-mono text-xs">{shortRecordId(row.id)}</TableCell>
              <TableCell>{row.formName}</TableCell>
              <TableCell>
                <SubmissionStatusBadge status={row.status} />
              </TableCell>
              <TableCell>{row.submittedBy}</TableCell>
              <TableCell>{formatSubmissionDate(row.createdAt)}</TableCell>
              <TableCell>{formatSubmissionDate(row.updatedAt)}</TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-muted/50 font-medium">
            <TableCell colSpan={2}>Summary</TableCell>
            <TableCell colSpan={4}>
              Total: {summary.total} · Done: {summary.done} · Pending: {summary.pending}{" "}
              · Needs Revision: {summary.needsRevision}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );
  }

  if (reportType === "form-activity" && formActivity) {
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Form Name</TableHead>
            <TableHead>Version</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Done</TableHead>
            <TableHead>Pending</TableHead>
            <TableHead>Needs Revision</TableHead>
            <TableHead>Avg. Completion</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {formActivity.rows.map((row) => (
            <TableRow key={`${row.formId}-${row.versionNumber}`}>
              <TableCell>{row.formName}</TableCell>
              <TableCell>v{row.versionNumber}</TableCell>
              <TableCell>{row.total}</TableCell>
              <TableCell>{row.done}</TableCell>
              <TableCell>{row.pending}</TableCell>
              <TableCell>{row.needsRevision}</TableCell>
              <TableCell>
                {row.avgCompletionHours !== null
                  ? `${row.avgCompletionHours}h`
                  : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }

  if (reportType === "user-activity" && userActivity) {
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Full Name</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Total Submissions</TableHead>
            <TableHead>Done</TableHead>
            <TableHead>Pending</TableHead>
            <TableHead>Last Active</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {userActivity.rows.map((row) => (
            <TableRow key={row.userId}>
              <TableCell>{row.fullName}</TableCell>
              <TableCell>{row.role}</TableCell>
              <TableCell>{row.total}</TableCell>
              <TableCell>{row.done}</TableCell>
              <TableCell>{row.pending}</TableCell>
              <TableCell>
                {row.lastActive ? formatSubmissionDate(row.lastActive) : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }

  if (reportType === "workflow-case" && workflowCase) {
    return <WorkflowCaseTable rows={workflowCase.rows} />;
  }

  return (
    <p className="py-8 text-center text-sm text-muted-foreground">
      Generate a report to see results here.
    </p>
  );
}

function WorkflowCaseTable({ rows }: { rows: WorkflowCaseRow[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8" />
          <TableHead>Workflow Name</TableHead>
          <TableHead>Total Cases</TableHead>
          <TableHead>Completed</TableHead>
          <TableHead>In Progress</TableHead>
          <TableHead>Avg. Steps Completed</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <Fragment key={row.workflowId}>
            <TableRow
              key={row.workflowId}
              className="cursor-pointer"
              onClick={() => toggle(row.workflowId)}
            >
              <TableCell>
                {expanded.has(row.workflowId) ? (
                  <ChevronDown className="size-4" />
                ) : (
                  <ChevronRight className="size-4" />
                )}
              </TableCell>
              <TableCell className="font-medium">{row.workflowName}</TableCell>
              <TableCell>{row.totalCases}</TableCell>
              <TableCell>{row.completedCases}</TableCell>
              <TableCell>{row.inProgressCases}</TableCell>
              <TableCell>{row.avgStepsCompleted}</TableCell>
            </TableRow>
            {expanded.has(row.workflowId)
              ? row.cases.map((c) => (
                  <TableRow key={c.id} className="bg-muted/30">
                    <TableCell />
                    <TableCell colSpan={2} className="text-sm">
                      {c.name ?? c.id.slice(0, 8)}
                    </TableCell>
                    <TableCell>{c.status}</TableCell>
                    <TableCell>
                      {c.stepsCompleted}/{c.totalSteps} steps
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {c.startedBy} · {formatSubmissionDate(c.createdAt)}
                    </TableCell>
                  </TableRow>
                ))
              : null}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}
