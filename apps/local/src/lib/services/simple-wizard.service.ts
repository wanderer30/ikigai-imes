import { FieldType, FormStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { persistSectionsAndFields } from "@/lib/services/form.service";
import type { FormSectionInput } from "@/lib/validation/form.schema";

export type SimpleWizardFieldInput = {
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  options: string[];
};

export type CreateSimpleWizardInput = {
  formName: string;
  description: string;
  department: "Molding" | "Assembly" | "General";
  filledBy: "operators" | "supervisors" | "both";
  fields: SimpleWizardFieldInput[];
  signoffs: string[];
  status: "DRAFT" | "PUBLISHED";
};

const FILLED_BY_LABELS: Record<CreateSimpleWizardInput["filledBy"], string> = {
  operators: "Operators (floor workers)",
  supervisors: "Supervisors / Technicians",
  both: "Operators and Supervisors",
};

function buildDescription(description: string, filledBy: CreateSimpleWizardInput["filledBy"]) {
  const meta = `Filled by: ${FILLED_BY_LABELS[filledBy]}`;
  const trimmed = description.trim();
  return trimmed ? `${trimmed}\n\n${meta}` : meta;
}

function buildSections(data: CreateSimpleWizardInput): FormSectionInput[] {
  const sections: FormSectionInput[] = [
    {
      title: "General",
      order: 0,
      columns: 2,
      fields: data.fields.map((field, index) => ({
        label: field.label,
        fieldType: field.fieldType,
        order: index,
        isRequired: field.isRequired,
        columnSpan: 1,
        options: field.options.map((opt, optIndex) => ({
          value: opt,
          label: opt,
          order: optIndex,
        })),
        validation: null,
      })),
    },
  ];

  if (data.signoffs.length > 0) {
    const signoffColumns = Math.min(4, Math.max(1, data.signoffs.length)) as
      | 1
      | 2
      | 3
      | 4;

    sections.push({
      title: "Sign-off",
      order: 1,
      columns: signoffColumns,
      fields: data.signoffs.map((label, index) => ({
        label,
        fieldType: FieldType.TEXT,
        order: index,
        isRequired: false,
        columnSpan: 1,
        options: [],
        validation: null,
      })),
    });
  }

  return sections;
}

export async function createFormFromSimpleWizard(
  userId: string,
  data: CreateSimpleWizardInput,
): Promise<{ formId: string }> {
  if (!data.formName.trim()) {
    throw new Error("Form name is required");
  }
  if (data.fields.length === 0) {
    throw new Error("At least one field is required");
  }
  if (data.fields.some((f) => !f.label.trim())) {
    throw new Error("All fields must have a name");
  }

  const status =
    data.status === "PUBLISHED" ? FormStatus.PUBLISHED : FormStatus.DRAFT;
  const sections = buildSections(data);

  const form = await db.form.create({
    data: {
      name: data.formName.trim(),
      description: buildDescription(data.description, data.filledBy),
      department: data.department,
      status,
      createdBy: userId,
      versions: {
        create: {
          versionNumber: 1,
          publishedAt: status === FormStatus.PUBLISHED ? new Date() : null,
        },
      },
    },
    include: { versions: true },
  });

  const version = form.versions[0];
  if (!version) {
    throw new Error("Failed to create form version");
  }

  await db.$transaction(async (tx) => {
    await persistSectionsAndFields(tx, version.id, sections);
  });

  return { formId: form.id };
}
