import { FieldType, FormStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  createFormSchema,
  updateFormSchema,
  type CreateFormInput,
  type UpdateFormInput,
} from "@/lib/validation/form.schema";

export async function listForms() {
  return db.form.findMany({
    orderBy: { updatedAt: "desc" },
    include: {
      creator: { select: { fullName: true } },
      versions: {
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: { _count: { select: { submissions: true, fields: true } } },
      },
      _count: { select: { versions: true } },
    },
  });
}

export async function getFormById(formId: string) {
  return db.form.findUnique({
    where: { id: formId },
    include: {
      creator: { select: { fullName: true } },
      versions: {
        orderBy: { versionNumber: "desc" },
        include: {
          fields: {
            orderBy: { order: "asc" },
            include: {
              options: { orderBy: { order: "asc" } },
              validationRules: true,
            },
          },
          _count: { select: { submissions: true } },
        },
      },
    },
  });
}

export async function getPublishedFormVersion(formId: string) {
  const form = await db.form.findUnique({
    where: { id: formId, status: FormStatus.PUBLISHED },
    include: {
      versions: {
        where: { publishedAt: { not: null } },
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: {
          fields: {
            orderBy: { order: "asc" },
            include: {
              options: { orderBy: { order: "asc" } },
              validationRules: true,
            },
          },
        },
      },
    },
  });

  if (!form || form.versions.length === 0) return null;
  return { form, version: form.versions[0] };
}

export async function getFormVersionById(versionId: string) {
  return db.formVersion.findUnique({
    where: { id: versionId },
    include: {
      form: true,
      fields: {
        orderBy: { order: "asc" },
        include: {
          options: { orderBy: { order: "asc" } },
          validationRules: true,
        },
      },
    },
  });
}

export async function createForm(input: CreateFormInput, userId: string) {
  const data = createFormSchema.parse(input);

  return db.form.create({
    data: {
      name: data.name,
      description: data.description ?? null,
      createdBy: userId,
      status: FormStatus.DRAFT,
      versions: {
        create: {
          versionNumber: 1,
        },
      },
    },
    include: {
      versions: true,
    },
  });
}

export async function saveFormDraft(
  formId: string,
  input: UpdateFormInput,
) {
  const data = updateFormSchema.parse(input);

  const form = await db.form.findUnique({
    where: { id: formId },
    include: {
      versions: {
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: { _count: { select: { submissions: true } } },
      },
    },
  });

  if (!form) throw new Error("Form not found");
  if (form.status === FormStatus.PUBLISHED) {
    throw new Error("Published forms cannot be edited directly. Create a new version.");
  }

  const draftVersion = form.versions[0];
  if (!draftVersion) throw new Error("No draft version found");
  if (draftVersion._count.submissions > 0) {
    throw new Error("This version has submissions and cannot be modified");
  }

  await db.$transaction(async (tx) => {
    await tx.form.update({
      where: { id: formId },
      data: {
        name: data.name,
        description: data.description ?? null,
        updatedAt: new Date(),
      },
    });

    await tx.formField.deleteMany({ where: { formVersionId: draftVersion.id } });

    for (const field of data.fields) {
      const needsOptions =
        field.fieldType === FieldType.DROPDOWN ||
        field.fieldType === FieldType.CHECKBOX;

      const createdField = await tx.formField.create({
        data: {
          formVersionId: draftVersion.id,
          label: field.label,
          fieldType: field.fieldType,
          order: field.order,
          isRequired: field.isRequired,
          options: needsOptions
            ? {
                create: field.options.map((opt, idx) => ({
                  value: opt.value,
                  label: opt.label,
                  order: opt.order ?? idx,
                })),
              }
            : undefined,
          validationRules: field.validation
            ? {
                create: {
                  minValue: field.validation.minValue ?? null,
                  maxValue: field.validation.maxValue ?? null,
                  regexPattern: field.validation.regexPattern ?? null,
                  errorMessage: field.validation.errorMessage ?? null,
                },
              }
            : undefined,
        },
      });

      void createdField;
    }
  });

  return getFormById(formId);
}

export async function publishForm(formId: string, userId: string) {
  const form = await db.form.findUnique({
    where: { id: formId },
    include: {
      versions: {
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: {
          fields: true,
          _count: { select: { submissions: true } },
        },
      },
    },
  });

  if (!form) throw new Error("Form not found");

  const draftVersion = form.versions[0];
  if (!draftVersion) throw new Error("No version to publish");
  if (draftVersion.fields.length === 0) {
    throw new Error("Cannot publish a form with no fields");
  }
  if (draftVersion.publishedAt) {
    throw new Error("Latest version is already published");
  }

  await db.$transaction(async (tx) => {
    await tx.formVersion.update({
      where: { id: draftVersion.id },
      data: { publishedAt: new Date() },
    });

    await tx.form.update({
      where: { id: formId },
      data: { status: FormStatus.PUBLISHED, updatedAt: new Date() },
    });

    await tx.formVersion.create({
      data: {
        formId,
        versionNumber: draftVersion.versionNumber + 1,
      },
    });
  });

  void userId;
  return getFormById(formId);
}

export async function deleteForm(formId: string) {
  const form = await db.form.findUnique({
    where: { id: formId },
    include: {
      versions: {
        include: { _count: { select: { submissions: true } } },
      },
    },
  });

  if (!form) throw new Error("Form not found");

  const hasSubmissions = form.versions.some((v) => v._count.submissions > 0);
  if (hasSubmissions) {
    throw new Error("Cannot delete a form that has submissions");
  }

  return db.form.delete({ where: { id: formId } });
}
