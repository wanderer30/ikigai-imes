import { FieldType, SubmissionStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  createSubmissionSchema,
  submissionQuerySchema,
  updateSubmissionSchema,
  type CreateSubmissionInput,
  type SubmissionQueryInput,
  type UpdateSubmissionInput,
} from "@/lib/validation/submission.schema";

function serializeValue(value: string | number | boolean | null): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export async function listSubmissions(
  formId: string,
  query: SubmissionQueryInput,
) {
  const params = submissionQuerySchema.parse(query);

  const publishedVersion = await db.formVersion.findFirst({
    where: { formId, publishedAt: { not: null } },
    orderBy: { versionNumber: "desc" },
  });

  if (!publishedVersion) {
    return { items: [], total: 0, page: params.page, pageSize: params.pageSize };
  }

  const where = {
    formVersionId: publishedVersion.id,
    ...(params.status ? { status: params.status } : {}),
    ...(params.search
      ? {
          OR: [
            { creator: { fullName: { contains: params.search } } },
            { creator: { username: { contains: params.search } } },
            {
              values: {
                some: { value: { contains: params.search } },
              },
            },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.formSubmission.findMany({
      where,
      orderBy: { [params.sortBy]: params.sortOrder },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        creator: { select: { fullName: true, username: true } },
        updater: { select: { fullName: true } },
        values: {
          include: {
            field: { select: { id: true, label: true, fieldType: true, order: true } },
          },
        },
      },
    }),
    db.formSubmission.count({ where }),
  ]);

  return { items, total, page: params.page, pageSize: params.pageSize };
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

export async function updateSubmission(
  submissionId: string,
  input: UpdateSubmissionInput,
  userId: string,
) {
  const data = updateSubmissionSchema.parse(input);

  const submission = await db.formSubmission.findUnique({
    where: { id: submissionId },
    include: {
      formVersion: { include: { fields: true } },
    },
  });

  if (!submission) throw new Error("Submission not found");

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
        status: data.status,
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
