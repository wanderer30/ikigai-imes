import { SubmissionStatus, type Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { ReportFiltersInput } from "@/lib/validation/reports.schema";

function buildSubmissionWhere(
  filters: ReportFiltersInput,
): Prisma.FormSubmissionWhereInput {
  const where: Prisma.FormSubmissionWhereInput = {};

  if (filters.formId) {
    where.formVersion = { formId: filters.formId };
  }

  if (filters.userId) {
    where.createdBy = filters.userId;
  }

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.dateFrom || filters.dateTo) {
    where.createdAt = {
      ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
      ...(filters.dateTo
        ? {
            lte: new Date(
              filters.dateTo.getFullYear(),
              filters.dateTo.getMonth(),
              filters.dateTo.getDate(),
              23,
              59,
              59,
              999,
            ),
          }
        : {}),
    };
  }

  return where;
}

export type SubmissionSummaryRow = {
  id: string;
  formName: string;
  status: SubmissionStatus;
  submittedBy: string;
  createdAt: Date;
  updatedAt: Date;
};

export type SubmissionsSummaryResult = {
  rows: SubmissionSummaryRow[];
  summary: {
    total: number;
    done: number;
    pending: number;
    needsRevision: number;
  };
  chartData: { date: string; count: number }[];
};

export async function getSubmissionsSummary(
  filters: ReportFiltersInput,
): Promise<SubmissionsSummaryResult> {
  const where = buildSubmissionWhere(filters);

  const rows = await db.formSubmission.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      creator: { select: { fullName: true } },
      formVersion: { select: { form: { select: { name: true } } } },
    },
  });

  const summary = {
    total: rows.length,
    done: rows.filter((r) => r.status === SubmissionStatus.DONE).length,
    pending: rows.filter((r) => r.status === SubmissionStatus.PENDING).length,
    needsRevision: rows.filter((r) => r.status === SubmissionStatus.NEEDS_REVISION)
      .length,
  };

  const dayCounts = new Map<string, number>();
  for (const row of rows) {
    const key = row.createdAt.toISOString().slice(0, 10);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
  }

  const chartData = Array.from(dayCounts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({
      date: new Date(date).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      }),
      count,
    }));

  return {
    rows: rows.map((r) => ({
      id: r.id,
      formName: r.formVersion.form.name,
      status: r.status,
      submittedBy: r.creator.fullName,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
    summary,
    chartData,
  };
}

export type FormActivityRow = {
  formId: string;
  formName: string;
  versionNumber: number;
  total: number;
  done: number;
  pending: number;
  needsRevision: number;
  avgCompletionHours: number | null;
};

export type FormActivityResult = {
  rows: FormActivityRow[];
  chartData: { formName: string; count: number }[];
};

export async function getFormActivityReport(
  filters: ReportFiltersInput,
): Promise<FormActivityResult> {
  const where = buildSubmissionWhere(filters);

  const submissions = await db.formSubmission.findMany({
    where,
    include: {
      formVersion: {
        select: { formId: true, versionNumber: true, form: { select: { name: true } } },
      },
    },
  });

  const grouped = new Map<
    string,
    {
      formId: string;
      formName: string;
      versionNumber: number;
      subs: typeof submissions;
    }
  >();

  for (const sub of submissions) {
    const key = `${sub.formVersion.formId}-${sub.formVersion.versionNumber}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        formId: sub.formVersion.formId,
        formName: sub.formVersion.form.name,
        versionNumber: sub.formVersion.versionNumber,
        subs: [],
      });
    }
    grouped.get(key)!.subs.push(sub);
  }

  const rows: FormActivityRow[] = Array.from(grouped.values()).map((g) => {
    const doneSubs = g.subs.filter((s) => s.status === SubmissionStatus.DONE);
    let avgCompletionHours: number | null = null;
    if (doneSubs.length > 0) {
      const totalMs = doneSubs.reduce(
        (sum, s) => sum + (s.updatedAt.getTime() - s.createdAt.getTime()),
        0,
      );
      avgCompletionHours =
        Math.round((totalMs / doneSubs.length / 3600000) * 10) / 10;
    }

    return {
      formId: g.formId,
      formName: g.formName,
      versionNumber: g.versionNumber,
      total: g.subs.length,
      done: doneSubs.length,
      pending: g.subs.filter((s) => s.status === SubmissionStatus.PENDING).length,
      needsRevision: g.subs.filter((s) => s.status === SubmissionStatus.NEEDS_REVISION)
        .length,
      avgCompletionHours,
    };
  });

  rows.sort((a, b) => b.total - a.total);

  return {
    rows,
    chartData: rows.map((r) => ({
      formName: r.formName.length > 20 ? `${r.formName.slice(0, 18)}…` : r.formName,
      count: r.total,
    })),
  };
}

export type UserActivityRow = {
  userId: string;
  fullName: string;
  role: string;
  total: number;
  done: number;
  pending: number;
  lastActive: Date | null;
};

export type UserActivityResult = {
  rows: UserActivityRow[];
  chartData: { name: string; count: number }[];
};

export async function getUserActivityReport(
  filters: ReportFiltersInput,
): Promise<UserActivityResult> {
  const where = buildSubmissionWhere(filters);

  const submissions = await db.formSubmission.findMany({
    where,
    include: { creator: { select: { id: true, fullName: true, role: true } } },
  });

  const grouped = new Map<string, typeof submissions>();
  for (const sub of submissions) {
    const list = grouped.get(sub.createdBy) ?? [];
    list.push(sub);
    grouped.set(sub.createdBy, list);
  }

  const rows: UserActivityRow[] = Array.from(grouped.entries()).map(
    ([userId, subs]) => ({
      userId,
      fullName: subs[0].creator.fullName,
      role: subs[0].creator.role,
      total: subs.length,
      done: subs.filter((s) => s.status === SubmissionStatus.DONE).length,
      pending: subs.filter((s) => s.status === SubmissionStatus.PENDING).length,
      lastActive: subs.reduce<Date | null>((latest, s) => {
        if (!latest || s.updatedAt > latest) return s.updatedAt;
        return latest;
      }, null),
    }),
  );

  rows.sort((a, b) => b.total - a.total);

  const chartData = rows.slice(0, 10).map((r) => ({
    name: r.fullName.split(" ")[0],
    count: r.total,
  }));

  return { rows, chartData };
}

export type WorkflowCaseDetail = {
  id: string;
  name: string | null;
  status: string;
  startedBy: string;
  stepsCompleted: number;
  totalSteps: number;
  createdAt: Date;
};

export type WorkflowCaseRow = {
  workflowId: string;
  workflowName: string;
  totalCases: number;
  completedCases: number;
  inProgressCases: number;
  avgStepsCompleted: number;
  cases: WorkflowCaseDetail[];
};

export type WorkflowCaseResult = {
  rows: WorkflowCaseRow[];
};

export async function getWorkflowCaseReport(
  filters: ReportFiltersInput,
): Promise<WorkflowCaseResult> {
  const caseWhere: Prisma.CaseWhereInput = {};

  if (filters.dateFrom || filters.dateTo) {
    caseWhere.createdAt = {
      ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
      ...(filters.dateTo
        ? {
            lte: new Date(
              filters.dateTo.getFullYear(),
              filters.dateTo.getMonth(),
              filters.dateTo.getDate(),
              23,
              59,
              59,
              999,
            ),
          }
        : {}),
    };
  }

  const workflows = await db.workflow.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { processes: true } },
      cases: {
        where: caseWhere,
        include: {
          starter: { select: { fullName: true } },
          instances: { select: { status: true } },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  const rows: WorkflowCaseRow[] = workflows
    .filter((w) => w.cases.length > 0 || !filters.dateFrom)
    .map((w) => {
      const totalSteps = w._count.processes;
      const caseDetails: WorkflowCaseDetail[] = w.cases.map((c) => {
        const stepsCompleted = c.instances.filter((i) => i.status === "DONE").length;
        return {
          id: c.id,
          name: c.name,
          status: c.status,
          startedBy: c.starter.fullName,
          stepsCompleted,
          totalSteps,
          createdAt: c.createdAt,
        };
      });

      const avgStepsCompleted =
        caseDetails.length > 0
          ? Math.round(
              (caseDetails.reduce((s, c) => s + c.stepsCompleted, 0) /
                caseDetails.length) *
                10,
            ) / 10
          : 0;

      return {
        workflowId: w.id,
        workflowName: w.name,
        totalCases: w.cases.length,
        completedCases: w.cases.filter((c) => c.status === "COMPLETED").length,
        inProgressCases: w.cases.filter((c) => c.status === "IN_PROGRESS").length,
        avgStepsCompleted,
        cases: caseDetails,
      };
    });

  return { rows };
}

export function submissionsSummaryToCsv(rows: SubmissionSummaryRow[]): string {
  const header = [
    "Record ID",
    "Form Name",
    "Status",
    "Submitted By",
    "Date Submitted",
    "Last Updated",
  ];
  const lines = rows.map((r) =>
    [
      r.id,
      `"${r.formName.replace(/"/g, '""')}"`,
      r.status,
      `"${r.submittedBy.replace(/"/g, '""')}"`,
      r.createdAt.toISOString(),
      r.updatedAt.toISOString(),
    ].join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export function formActivityToCsv(rows: FormActivityRow[]): string {
  const header = [
    "Form Name",
    "Version",
    "Total Submissions",
    "Done",
    "Pending",
    "Needs Revision",
    "Avg Completion Hours",
  ];
  const lines = rows.map((r) =>
    [
      `"${r.formName.replace(/"/g, '""')}"`,
      r.versionNumber,
      r.total,
      r.done,
      r.pending,
      r.needsRevision,
      r.avgCompletionHours ?? "",
    ].join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export function userActivityToCsv(rows: UserActivityRow[]): string {
  const header = ["Full Name", "Role", "Total Submissions", "Done", "Pending", "Last Active"];
  const lines = rows.map((r) =>
    [
      `"${r.fullName.replace(/"/g, '""')}"`,
      r.role,
      r.total,
      r.done,
      r.pending,
      r.lastActive?.toISOString() ?? "",
    ].join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export function workflowCaseToCsv(rows: WorkflowCaseRow[]): string {
  const header = [
    "Workflow Name",
    "Total Cases",
    "Completed",
    "In Progress",
    "Avg Steps Completed",
    "Case ID",
    "Case Name",
    "Case Status",
    "Started By",
    "Steps Completed",
    "Total Steps",
    "Created At",
  ];
  const lines: string[] = [];
  for (const w of rows) {
    for (const c of w.cases) {
      lines.push(
        [
          `"${w.workflowName.replace(/"/g, '""')}"`,
          w.totalCases,
          w.completedCases,
          w.inProgressCases,
          w.avgStepsCompleted,
          c.id,
          `"${(c.name ?? "").replace(/"/g, '""')}"`,
          c.status,
          `"${c.startedBy.replace(/"/g, '""')}"`,
          c.stepsCompleted,
          c.totalSteps,
          c.createdAt.toISOString(),
        ].join(","),
      );
    }
    if (w.cases.length === 0) {
      lines.push(
        [
          `"${w.workflowName.replace(/"/g, '""')}"`,
          w.totalCases,
          w.completedCases,
          w.inProgressCases,
          w.avgStepsCompleted,
          "",
          "",
          "",
          "",
          "",
          "",
          "",
        ].join(","),
      );
    }
  }
  return [header.join(","), ...lines].join("\n");
}
