import { FieldType, FormStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  FILL_FORMS_DEPARTMENT_ORDER,
  normalizeFormDepartment,
  sortFillFormsForDepartment,
  type FormDepartment,
} from "@/lib/constants/form-departments";
import {
  createFormSchema,
  updateFormSchema,
  type CreateFormInput,
  type FormSectionInput,
  type UpdateFormInput,
} from "@/lib/validation/form.schema";
import { groupVersionIntoSections } from "@/lib/services/form-sections";
import {
  getFormTemplateById,
  templateToFormSections,
} from "@/lib/templates/form-templates";

const versionInclude = {
  sections: { orderBy: { order: "asc" as const } },
  fields: {
    orderBy: { order: "asc" as const },
    include: {
      options: { orderBy: { order: "asc" as const } },
      validationRules: true,
    },
  },
  _count: { select: { submissions: true } },
};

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

/** Published forms for the Fill Forms page with latest version + field refs. */
export type FillFormListItem = {
  id: string;
  name: string;
  description: string | null;
  department: string;
  latestVersion: {
    id: string;
    versionNumber: number;
  };
  fields: { id: string; label: string }[];
};

function mapFormsToFillListItems(
  forms: Array<{
    id: string;
    name: string;
    description: string | null;
    department: string;
    versions: Array<{
      id: string;
      versionNumber: number;
      fields: { id: string; label: string }[];
    }>;
  }>,
): FillFormListItem[] {
  return forms
    .filter((form) => form.versions.length > 0)
    .map((form) => {
      const version = form.versions[0]!;
      return {
        id: form.id,
        name: form.name,
        description: form.description,
        department: form.department,
        latestVersion: {
          id: version.id,
          versionNumber: version.versionNumber,
        },
        fields: version.fields,
      };
    });
}

const publishedFormFillSelect = {
  id: true,
  name: true,
  description: true,
  department: true,
  versions: {
    where: { publishedAt: { not: null } },
    orderBy: { versionNumber: "desc" as const },
    take: 1,
    select: {
      id: true,
      versionNumber: true,
      fields: {
        orderBy: { order: "asc" as const },
        select: { id: true, label: true },
      },
    },
  },
} as const;

export async function listPublishedFormsForFill(): Promise<FillFormListItem[]> {
  const forms = await db.form.findMany({
    where: { status: FormStatus.PUBLISHED },
    orderBy: { name: "asc" },
    select: publishedFormFillSelect,
  });

  return mapFormsToFillListItems(forms);
}

/** Published forms for a single department fill page. */
export async function getPublishedFormsByDepartment(
  department: FormDepartment,
): Promise<FillFormListItem[]> {
  const departmentFilter =
    department === "General"
      ? { NOT: { department: { in: ["Molding", "Assembly"] } } }
      : { department };

  const forms = await db.form.findMany({
    where: {
      status: FormStatus.PUBLISHED,
      ...departmentFilter,
    },
    orderBy: { name: "asc" },
    select: publishedFormFillSelect,
  });

  return sortFillFormsForDepartment(mapFormsToFillListItems(forms), department);
}

/** Departments that have at least one published form version (for sidebar sub-nav). */
export async function getPublishedFormDepartments(): Promise<FormDepartment[]> {
  const forms = await db.form.findMany({
    where: { status: FormStatus.PUBLISHED },
    select: {
      department: true,
      versions: {
        where: { publishedAt: { not: null } },
        take: 1,
        select: { id: true },
      },
    },
  });

  const available = new Set<FormDepartment>();
  for (const form of forms) {
    if (form.versions.length === 0) continue;
    available.add(normalizeFormDepartment(form.department));
  }

  return FILL_FORMS_DEPARTMENT_ORDER.filter((department) => available.has(department));
}

/** Dedicated fill pages only need field id + label. */
export async function getPublishedFormFieldsForFill(formId: string) {
  const form = await db.form.findUnique({
    where: { id: formId, status: FormStatus.PUBLISHED },
    select: {
      id: true,
      name: true,
      versions: {
        where: { publishedAt: { not: null } },
        orderBy: { versionNumber: "desc" },
        take: 1,
        select: {
          id: true,
          fields: {
            orderBy: { order: "asc" },
            select: { id: true, label: true },
          },
        },
      },
    },
  });

  if (!form || form.versions.length === 0) return null;

  const version = form.versions[0];
  return {
    form: { id: form.id, name: form.name },
    formVersionId: version.id,
    fields: version.fields,
  };
}

export async function getFormById(formId: string) {
  return db.form.findUnique({
    where: { id: formId },
    include: {
      creator: { select: { fullName: true } },
      versions: {
        orderBy: { versionNumber: "desc" },
        include: versionInclude,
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
        include: versionInclude,
      },
    },
  });

  if (!form || form.versions.length === 0) return null;
  const version = form.versions[0];
  return {
    form,
    version,
    sections: groupVersionIntoSections(version),
  };
}

export async function getFormVersionById(versionId: string) {
  const version = await db.formVersion.findUnique({
    where: { id: versionId },
    include: {
      form: true,
      ...versionInclude,
    },
  });

  if (!version) return null;

  return {
    ...version,
    sectionsGrouped: groupVersionIntoSections(version),
  };
}

export async function persistSectionsAndFields(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  formVersionId: string,
  sections: FormSectionInput[],
) {
  await tx.formField.deleteMany({ where: { formVersionId } });
  await tx.formSection.deleteMany({ where: { formVersionId } });

  let globalFieldOrder = 0;

  for (const section of sections) {
    const createdSection = await tx.formSection.create({
      data: {
        formVersionId,
        title: section.title,
        order: section.order,
        columns: section.columns,
      },
    });

    for (const field of section.fields) {
      const needsOptions =
        field.fieldType === FieldType.DROPDOWN ||
        field.fieldType === FieldType.CHECKBOX;

      await tx.formField.create({
        data: {
          formVersionId,
          sectionId: createdSection.id,
          sectionTitle: section.title,
          label: field.label,
          fieldType: field.fieldType,
          order: globalFieldOrder,
          isRequired: field.isRequired,
          columnSpan: field.columnSpan ?? 1,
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

      globalFieldOrder += 1;
    }
  }
}

export async function createForm(input: CreateFormInput, userId: string) {
  const data = createFormSchema.parse(input);

  return db.form.create({
    data: {
      name: data.name,
      description: data.description ?? null,
      department: data.department ?? "General",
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

export async function saveFormDraft(formId: string, input: UpdateFormInput) {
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

  const totalFields = data.sections.reduce((sum, s) => sum + s.fields.length, 0);
  if (totalFields === 0) {
    throw new Error("Form must have at least one field");
  }

  await db.$transaction(async (tx) => {
    await tx.form.update({
      where: { id: formId },
      data: {
        name: data.name,
        description: data.description ?? null,
        department: data.department ?? "General",
        updatedAt: new Date(),
      },
    });

    await persistSectionsAndFields(tx, draftVersion.id, data.sections);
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
          ...versionInclude,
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

  const sectionsToCopy = stripSectionIdsForCopy(
    groupVersionIntoSections(draftVersion),
  );

  await db.$transaction(async (tx) => {
    await tx.formVersion.update({
      where: { id: draftVersion.id },
      data: { publishedAt: new Date() },
    });

    await tx.form.update({
      where: { id: formId },
      data: { status: FormStatus.PUBLISHED, updatedAt: new Date() },
    });

    const newVersion = await tx.formVersion.create({
      data: {
        formId,
        versionNumber: draftVersion.versionNumber + 1,
      },
    });

    await persistSectionsAndFields(tx, newVersion.id, sectionsToCopy);
  });

  void userId;
  return getFormById(formId);
}

export type PublishedFormTemplate = {
  id: string;
  name: string;
  sectionCount: number;
  fieldCount: number;
};

export async function listPublishedFormsForTemplates(): Promise<PublishedFormTemplate[]> {
  const forms = await db.form.findMany({
    where: { status: FormStatus.PUBLISHED },
    orderBy: { name: "asc" },
    include: {
      versions: {
        where: { publishedAt: { not: null } },
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: versionInclude,
      },
    },
  });

  return forms
    .filter((form) => form.versions.length > 0)
    .map((form) => {
      const version = form.versions[0];
      const grouped = groupVersionIntoSections(version);
      return {
        id: form.id,
        name: form.name,
        sectionCount: grouped.length,
        fieldCount: version.fields.length,
      };
    });
}

function stripSectionIdsForCopy(sections: FormSectionInput[]): FormSectionInput[] {
  return sections.map((section, sectionIdx) => ({
    title: section.title,
    order: sectionIdx,
    columns: section.columns,
    fields: section.fields.map((field, fieldIdx) => ({
      label: field.label,
      fieldType: field.fieldType,
      order: fieldIdx,
      isRequired: field.isRequired,
      columnSpan: field.columnSpan,
      options: field.options.map((opt, idx) => ({
        value: opt.value,
        label: opt.label,
        order: opt.order ?? idx,
      })),
      validation: field.validation
        ? {
            minValue: field.validation.minValue ?? null,
            maxValue: field.validation.maxValue ?? null,
            regexPattern: field.validation.regexPattern ?? null,
            errorMessage: field.validation.errorMessage ?? null,
          }
        : null,
    })),
  }));
}

export async function createFormFromTemplate(
  userId: string,
  options: {
    templateId?: string;
    sourceFormId?: string;
    formName?: string;
  },
): Promise<{ formId: string }> {
  let formName: string;
  let sections: FormSectionInput[];
  let department = "General";

  if (options.sourceFormId) {
    const published = await getPublishedFormVersion(options.sourceFormId);
    if (!published) {
      throw new Error("Published form not found");
    }

    formName = options.formName ?? `Copy of ${published.form.name}`;
    department = published.form.department ?? "General";
    sections = stripSectionIdsForCopy(groupVersionIntoSections(published.version));
  } else {
    const template = getFormTemplateById(options.templateId ?? "blank");
    if (!template) {
      throw new Error("Template not found");
    }

    formName = options.formName ?? template.name;
    sections = templateToFormSections(template);
  }

  const form = await db.form.create({
    data: {
      name: formName,
      description: null,
      department,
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

  const draftVersion = form.versions[0];
  if (!draftVersion) {
    throw new Error("Failed to create form version");
  }

  if (sections.length > 0) {
    await db.$transaction(async (tx) => {
      await persistSectionsAndFields(tx, draftVersion.id, sections);
    });
  }

  return { formId: form.id };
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
