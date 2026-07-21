import { FormStatus, SubmissionStatus, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { submissionStatusLabels } from "@/lib/constants";

export type ActivityItem = {
  id: string;
  type: "submission" | "status_change" | "form_published";
  timestamp: Date;
  userName: string;
  userRole: UserRole;
  formName?: string;
  submissionId?: string;
  status?: SubmissionStatus;
  submissionShortId?: string;
};

export type RecentSubmission = {
  id: string;
  formName: string;
  status: SubmissionStatus;
  createdAt: Date;
};

function getLast7DayBuckets(): { date: string; label: string }[] {
  const buckets: { date: string; label: string }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    buckets.push({
      date: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString(undefined, { weekday: "short" }),
    });
  }
  return buckets;
}

function aggregateByDay(
  submissions: { createdAt: Date }[],
  buckets: { date: string; label: string }[],
) {
  const counts = new Map(buckets.map((b) => [b.date, 0]));
  for (const sub of submissions) {
    const key = new Date(sub.createdAt).toISOString().slice(0, 10);
    if (counts.has(key)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return buckets.map((b) => ({
    date: b.label,
    count: counts.get(b.date) ?? 0,
  }));
}

function statusBreakdown(
  groups: { status: SubmissionStatus; _count: { id: number } }[],
) {
  return groups.map((g) => ({
    status: submissionStatusLabels[g.status],
    count: g._count.id,
    rawStatus: g.status,
  }));
}

async function buildRecentActivity(limit = 10): Promise<ActivityItem[]> {
  const [submissions, publishedVersions] = await Promise.all([
    db.formSubmission.findMany({
      orderBy: { updatedAt: "desc" },
      take: 30,
      include: {
        creator: { select: { fullName: true, role: true } },
        updater: { select: { fullName: true, role: true } },
        formVersion: {
          select: { form: { select: { name: true } } },
        },
      },
    }),
    db.formVersion.findMany({
      where: { publishedAt: { not: null } },
      orderBy: { publishedAt: "desc" },
      take: 10,
      include: {
        form: {
          select: { name: true, creator: { select: { fullName: true, role: true } } },
        },
      },
    }),
  ]);

  const items: ActivityItem[] = [];

  for (const sub of submissions) {
    const formName = sub.formVersion?.form?.name ?? "Unknown form";
    const createdMs = sub.createdAt.getTime();
    const updatedMs = sub.updatedAt.getTime();
    const creatorName = sub.creator?.fullName ?? "Unknown user";
    const creatorRole = sub.creator?.role ?? UserRole.STANDARD_USER;

    items.push({
      id: `sub-${sub.id}`,
      type: "submission",
      timestamp: sub.createdAt,
      userName: creatorName,
      userRole: creatorRole,
      formName,
      submissionId: sub.id,
      submissionShortId: sub.id.slice(0, 8),
    });

    if (updatedMs - createdMs > 60_000) {
      items.push({
        id: `status-${sub.id}-${updatedMs}`,
        type: "status_change",
        timestamp: sub.updatedAt,
        userName: sub.updater?.fullName ?? creatorName,
        userRole: sub.updater?.role ?? creatorRole,
        formName,
        submissionId: sub.id,
        status: sub.status,
        submissionShortId: sub.id.slice(0, 8),
      });
    }
  }

  for (const version of publishedVersions) {
    if (!version.publishedAt) continue;
    items.push({
      id: `publish-${version.id}`,
      type: "form_published",
      timestamp: version.publishedAt,
      userName: version.form?.creator?.fullName ?? "Unknown user",
      userRole: version.form?.creator?.role ?? UserRole.ADMIN,
      formName: version.form?.name ?? "Unknown form",
    });
  }

  items.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  return items.slice(0, limit);
}

export async function getAdminDashboardStats() {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const buckets = getLast7DayBuckets();

  const [
    totalSubmissions,
    statusGroups,
    publishedFormsCount,
    recentSubmissions,
    formVersionGroups,
    userGroups,
    recentActivity,
  ] = await Promise.all([
    db.formSubmission.count(),
    db.formSubmission.groupBy({
      by: ["status"],
      _count: { id: true },
    }),
    db.form.count({ where: { status: FormStatus.PUBLISHED } }),
    db.formSubmission.findMany({
      where: { createdAt: { gte: sevenDaysAgo } },
      select: { createdAt: true },
    }),
    db.formSubmission.groupBy({
      by: ["formVersionId"],
      _count: { id: true },
    }),
    db.formSubmission.groupBy({
      by: ["createdBy"],
      _count: { id: true },
      orderBy: { _count: { id: "desc" } },
      take: 5,
    }),
    buildRecentActivity(10),
  ]);

  const doneCount =
    statusGroups.find((g) => g.status === SubmissionStatus.DONE)?._count.id ?? 0;
  const pendingCount =
    statusGroups.find((g) => g.status === SubmissionStatus.PENDING)?._count.id ?? 0;
  const needsRevisionCount =
    statusGroups.find((g) => g.status === SubmissionStatus.NEEDS_REVISION)?._count
      .id ?? 0;

  const versionIds = formVersionGroups.map((g) => g.formVersionId);
  const versions = await db.formVersion.findMany({
    where: { id: { in: versionIds } },
    select: { id: true, form: { select: { name: true } } },
  });
  const versionFormMap = new Map(versions.map((v) => [v.id, v.form.name]));

  const formCounts = new Map<string, number>();
  for (const group of formVersionGroups) {
    const name = versionFormMap.get(group.formVersionId) ?? "Unknown";
    formCounts.set(name, (formCounts.get(name) ?? 0) + group._count.id);
  }

  const submissionsByForm = Array.from(formCounts.entries())
    .map(([formName, count]) => ({ formName, count }))
    .sort((a, b) => b.count - a.count);

  const userIds = userGroups.map((g) => g.createdBy);
  const users = await db.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, fullName: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u.fullName]));

  const mostActiveUsers = userGroups.map((g) => ({
    fullName: userMap.get(g.createdBy) ?? "Unknown",
    count: g._count.id,
  }));

  return {
    totalSubmissions,
    doneCount,
    pendingCount,
    needsRevisionCount,
    publishedFormsCount,
    donePercent:
      totalSubmissions > 0
        ? ((doneCount / totalSubmissions) * 100).toFixed(1)
        : "0",
    pendingPercent:
      totalSubmissions > 0
        ? ((pendingCount / totalSubmissions) * 100).toFixed(1)
        : "0",
    submissionsOverTime: aggregateByDay(recentSubmissions, buckets),
    submissionsByStatus: statusBreakdown(statusGroups),
    submissionsByForm,
    mostActiveUsers,
    recentActivity,
    lastUpdated: new Date(),
  };
}

export async function getUserDashboardStats(userId: string) {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const buckets = getLast7DayBuckets();
  const userWhere = { createdBy: userId };

  const [totalMySubmissions, statusGroups, weekSubmissions, myRecentSubmissions] =
    await Promise.all([
      db.formSubmission.count({ where: userWhere }),
      db.formSubmission.groupBy({
        by: ["status"],
        where: userWhere,
        _count: { id: true },
      }),
      db.formSubmission.findMany({
        where: { ...userWhere, createdAt: { gte: sevenDaysAgo } },
        select: { createdAt: true },
      }),
      db.formSubmission.findMany({
        where: userWhere,
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          formVersion: { select: { form: { select: { name: true } } } },
        },
      }),
    ]);

  const myDoneCount =
    statusGroups.find((g) => g.status === SubmissionStatus.DONE)?._count.id ?? 0;
  const myPendingCount =
    statusGroups.find((g) => g.status === SubmissionStatus.PENDING)?._count.id ?? 0;
  const myNeedsRevisionCount =
    statusGroups.find((g) => g.status === SubmissionStatus.NEEDS_REVISION)?._count
      .id ?? 0;

  return {
    totalMySubmissions,
    myDoneCount,
    myPendingCount,
    myNeedsRevisionCount,
    mySubmissionsOverTime: aggregateByDay(weekSubmissions, buckets),
    myStatusBreakdown: statusBreakdown(statusGroups),
    myRecentSubmissions: myRecentSubmissions.map(
      (s): RecentSubmission => ({
        id: s.id,
        formName: s.formVersion.form.name,
        status: s.status,
        createdAt: s.createdAt,
      }),
    ),
    lastUpdated: new Date(),
  };
}
