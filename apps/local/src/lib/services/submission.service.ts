import { FieldType, SubmissionStatus, UserRole, type Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { canEditSubmission, canViewSubmission } from "@/lib/submission-access";
import { groupVersionIntoSections } from "@/lib/services/form-sections";
import {
  createSubmissionSchema,
  submissionFiltersSchema,
  updateSubmissionSchema,
  type CreateSubmissionInput,
  type SubmissionFiltersInput,
  type SubmissionQueryInput,
  type UpdateSubmissionInput,
} from "@/lib/validation/submission.schema";

function serializeValue(value: string | number | boolean | null): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export type SubmissionListRow = {
  id: string;
  status: SubmissionStatus;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  formId: string;
  formName: string;
  creator: { id: string; fullName: string; username: string };
  updater: { fullName: string };
};

export type SubmissionDetailSection = {
  title: string;
  fields: { label: string; value: string }[];
};

export type SubmissionDetail = {
  id: string;
  status: SubmissionStatus;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  formId: string;
  formName: string;
  formVersionId: string;
  creator: { fullName: string; username: string };
  updater: { fullName: string };
  sections: SubmissionDetailSection[];
};

function buildSubmissionWhere(
  filters: SubmissionFiltersInput & { userId?: string },
): Prisma.FormSubmissionWhereInput {
  const where: Prisma.FormSubmissionWhereInput = {};

  if (filters.userId) {
    where.createdBy = filters.userId;
  }

  if (filters.formId) {
    where.formVersion = { formId: filters.formId };
  }

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.productionDayKey) {
    where.productionDayKey = filters.productionDayKey;
  }

  if (filters.lifecycleStatus) {
    where.lifecycleStatus = filters.lifecycleStatus;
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

  if (filters.search?.trim()) {
    const search = filters.search.trim();
    where.OR = [
      { formVersion: { form: { name: { contains: search } } } },
      { creator: { fullName: { contains: search } } },
      { creator: { username: { contains: search } } },
    ];
  }

  return where;
}

export async function getSubmissions(
  filters: SubmissionFiltersInput & { userId?: string },
): Promise<{ submissions: SubmissionListRow[]; total: number; page: number; pageSize: number }> {
  const params = submissionFiltersSchema.parse(filters);
  const where = buildSubmissionWhere({ ...params, userId: filters.userId });

  const [rows, total] = await Promise.all([
    db.formSubmission.findMany({
      where,
      orderBy: { [params.sortBy]: params.sortOrder },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        creator: { select: { id: true, fullName: true, username: true } },
        updater: { select: { fullName: true } },
        formVersion: {
          select: {
            formId: true,
            form: { select: { name: true } },
          },
        },
      },
    }),
    db.formSubmission.count({ where }),
  ]);

  return {
    submissions: rows.map((row) => ({
      id: row.id,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.createdBy,
      formId: row.formVersion.formId,
      formName: row.formVersion.form.name,
      creator: row.creator,
      updater: row.updater,
    })),
    total,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function getSubmissionsForExport(
  filters: Omit<SubmissionFiltersInput, "page" | "pageSize"> & { userId?: string },
): Promise<SubmissionListRow[]> {
  const where = buildSubmissionWhere({
    ...submissionFiltersSchema.parse({ ...filters, page: 1, pageSize: 20 }),
    userId: filters.userId,
  });

  const rows = await db.formSubmission.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      creator: { select: { id: true, fullName: true, username: true } },
      updater: { select: { fullName: true } },
      formVersion: {
        select: {
          formId: true,
          form: { select: { name: true } },
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: row.createdBy,
    formId: row.formVersion.formId,
    formName: row.formVersion.form.name,
    creator: row.creator,
    updater: row.updater,
  }));
}

export async function listPublishedFormOptions() {
  return db.form.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function listSubmissions(formId: string, query: SubmissionQueryInput) {
  return getSubmissions({ ...query, formId });
}

export async function getSubmissionById(submissionId: string) {
  return db.formSubmission.findUnique({
    where: { id: submissionId },
    include: {
      formVersion: {
        include: {
          form: true,
          sections: { orderBy: { order: "asc" } },
          fields: {
            orderBy: { order: "asc" },
            include: {
              options: { orderBy: { order: "asc" } },
              validationRules: true,
            },
          },
        },
      },
      creator: { select: { fullName: true, username: true } },
      updater: { select: { fullName: true } },
      values: true,
    },
  });
}

export async function getSubmissionDetail(
  submissionId: string,
  requestingUserId: string,
  requestingUserRole: UserRole,
): Promise<SubmissionDetail> {
  const submission = await getSubmissionById(submissionId);
  if (!submission) {
    throw new Error("Submission not found");
  }

  if (!canViewSubmission(submission, requestingUserId, requestingUserRole)) {
    throw new Error("You do not have permission to view this submission");
  }

  const valueMap = new Map(submission.values.map((v) => [v.fieldId, v.value]));
  const grouped = groupVersionIntoSections(submission.formVersion);

  const sections: SubmissionDetailSection[] = grouped.map((section) => ({
    title: section.title,
    fields: section.fields.map((field) => {
      const raw = field.id ? valueMap.get(field.id) : undefined;
      let display = raw?.trim() ? raw : "—";
      if (field.fieldType === FieldType.CHECKBOX && raw !== undefined) {
        display = raw === "true" ? "Yes" : raw === "false" ? "No" : "—";
      }
      return { label: field.label, value: display };
    }),
  }));

  return {
    id: submission.id,
    status: submission.status,
    createdAt: submission.createdAt,
    updatedAt: submission.updatedAt,
    createdBy: submission.createdBy,
    formId: submission.formVersion.formId,
    formName: submission.formVersion.form.name,
    formVersionId: submission.formVersionId,
    creator: submission.creator,
    updater: submission.updater,
    sections,
  };
}

export async function updateSubmissionStatus(
  submissionId: string,
  status: SubmissionStatus,
  updatedById: string,
  requestingUserRole: UserRole,
) {
  if (requestingUserRole !== UserRole.ADMIN) {
    throw new Error("Only administrators can change submission status");
  }

  const submission = await db.formSubmission.findUnique({
    where: { id: submissionId },
  });
  if (!submission) throw new Error("Submission not found");

  await db.formSubmission.update({
    where: { id: submissionId },
    data: {
      status,
      updatedBy: updatedById,
      updatedAt: new Date(),
    },
  });
}

export async function updateSubmissionValues(
  submissionId: string,
  values: Record<string, string>,
  updatedById: string,
  requestingUserId: string,
  requestingUserRole: UserRole,
) {
  const submission = await db.formSubmission.findUnique({
    where: { id: submissionId },
    include: { formVersion: { include: { fields: true } } },
  });
  if (!submission) throw new Error("Submission not found");

  if (!canEditSubmission(submission, requestingUserId, requestingUserRole)) {
    throw new Error("You do not have permission to edit this submission");
  }

  const fieldIds = new Set(submission.formVersion.fields.map((f) => f.id));

  await db.$transaction(async (tx) => {
    await tx.formSubmission.update({
      where: { id: submissionId },
      data: {
        updatedBy: updatedById,
        updatedAt: new Date(),
      },
    });

    for (const [fieldId, value] of Object.entries(values)) {
      if (!fieldIds.has(fieldId)) continue;
      await tx.submissionValue.upsert({
        where: { submissionId_fieldId: { submissionId, fieldId } },
        create: { submissionId, fieldId, value },
        update: { value, updatedAt: new Date() },
      });
    }
  });
}

export async function createSubmission(
  input: CreateSubmissionInput,
  userId: string,
) {
  const data = createSubmissionSchema.parse(input);

  const version = await db.formVersion.findUnique({
    where: { id: data.formVersionId },
    include: { fields: true },
  });

  if (!version || !version.publishedAt) {
    throw new Error("Form version is not published");
  }

  const fieldMap = new Map(version.fields.map((f) => [f.id, f]));

  for (const field of version.fields) {
    if (!field.isRequired) continue;
    const submitted = data.values.find((v) => v.fieldId === field.id);
    const val = submitted?.value;
    const isEmpty =
      val === null ||
      val === undefined ||
      val === "" ||
      (field.fieldType === FieldType.CHECKBOX && val === false);
    if (isEmpty) {
      throw new Error(`Field "${field.label}" is required`);
    }
  }

  return db.formSubmission.create({
    data: {
      formVersionId: data.formVersionId,
      status: SubmissionStatus.PENDING,
      createdBy: userId,
      updatedBy: userId,
      values: {
        create: data.values
          .filter((v) => fieldMap.has(v.fieldId))
          .map((v) => ({
            fieldId: v.fieldId,
            value: serializeValue(v.value),
          })),
      },
    },
    include: {
      values: true,
    },
  });
}

export async function deleteSubmission(submissionId: string) {
  const submission = await db.formSubmission.findUnique({
    where: { id: submissionId },
  });
  if (!submission) throw new Error("Submission not found");

  await db.formSubmission.delete({ where: { id: submissionId } });
}

export async function updateSubmission(
  submissionId: string,
  input: UpdateSubmissionInput,
  userId: string,
  userRole: UserRole = UserRole.ADMIN,
) {
  const data = updateSubmissionSchema.parse(input);

  const submission = await db.formSubmission.findUnique({
    where: { id: submissionId },
    include: {
      formVersion: { include: { fields: true } },
    },
  });

  if (!submission) throw new Error("Submission not found");

  if (!canEditSubmission(submission, userId, userRole)) {
    throw new Error("You do not have permission to edit this submission");
  }

  if (data.expectedUpdatedAt) {
    const expectedMs = new Date(data.expectedUpdatedAt).getTime();
    if (
      Number.isNaN(expectedMs) ||
      submission.updatedAt.getTime() !== expectedMs
    ) {
      throw new Error(
        "This board was updated elsewhere (for example by a production counter). Refresh the page and try again.",
      );
    }
  }

  const fieldMap = new Map(
    submission.formVersion.fields.map((f) => [f.id, f]),
  );

  for (const field of submission.formVersion.fields) {
    if (!field.isRequired) continue;
    const submitted = data.values.find((v) => v.fieldId === field.id);
    const val = submitted?.value;
    const isEmpty =
      val === null ||
      val === undefined ||
      val === "" ||
      (field.fieldType === FieldType.CHECKBOX && val === false);
    if (isEmpty) {
      throw new Error(`Field "${field.label}" is required`);
    }
  }

  await db.$transaction(async (tx) => {
    await tx.formSubmission.update({
      where: { id: submissionId },
      data: {
        status: userRole === UserRole.ADMIN ? data.status : submission.status,
        updatedBy: userId,
        updatedAt: new Date(),
      },
    });

    for (const val of data.values) {
      if (!fieldMap.has(val.fieldId)) continue;
      await tx.submissionValue.upsert({
        where: {
          submissionId_fieldId: {
            submissionId,
            fieldId: val.fieldId,
          },
        },
        create: {
          submissionId,
          fieldId: val.fieldId,
          value: serializeValue(val.value),
        },
        update: {
          value: serializeValue(val.value),
          updatedAt: new Date(),
        },
      });
    }
  });

  return getSubmissionById(submissionId);
}

export function parseSubmissionValue(
  fieldType: FieldType,
  raw: string,
): string | number | boolean | null {
  if (raw === "" || raw === null || raw === undefined) return null;

  switch (fieldType) {
    case FieldType.NUMBER:
      return Number(raw);
    case FieldType.CHECKBOX:
      return raw === "true";
    default:
      return raw;
  }
}

export function submissionsToCsv(rows: SubmissionListRow[]): string {
  const header = [
    "Record ID",
    "Form Name",
    "Status",
    "Submitted By",
    "Date Submitted",
    "Last Updated",
  ];
  const lines = rows.map((row) =>
    [
      row.id,
      `"${row.formName.replace(/"/g, '""')}"`,
      row.status,
      `"${row.creator.fullName.replace(/"/g, '""')}"`,
      row.createdAt.toISOString(),
      row.updatedAt.toISOString(),
    ].join(","),
  );
  return [header.join(","), ...lines].join("\n");
}
