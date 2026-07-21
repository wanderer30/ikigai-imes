import type { FormFieldInput, FormSectionInput } from "@/lib/validation/form.schema";

export type FormSectionWithFields = {
  id: string;
  title: string;
  order: number;
  columns: 1 | 2 | 3 | 4;
  fields: FormFieldInput[];
};

type VersionWithRelations = {
  id: string;
  sections?: {
    id: string;
    title: string;
    order: number;
    columns: number;
  }[];
  fields: {
    id: string;
    label: string;
    fieldType: import("@prisma/client").FieldType;
    order: number;
    isRequired: boolean;
    columnSpan: number;
    sectionId: string | null;
    sectionTitle: string | null;
    options: { id: string; value: string; label: string; order: number }[];
    validationRules: {
      id: string;
      minValue: number | null;
      maxValue: number | null;
      regexPattern: string | null;
      errorMessage: string | null;
    }[];
  }[];
};

function mapFieldToInput(
  field: VersionWithRelations["fields"][number],
): FormFieldInput {
  return {
    id: field.id,
    label: field.label,
    fieldType: field.fieldType,
    order: field.order,
    isRequired: field.isRequired,
    columnSpan: field.columnSpan,
    options: field.options.map((o) => ({
      id: o.id,
      value: o.value,
      label: o.label,
      order: o.order,
    })),
    validation: field.validationRules[0]
      ? {
          id: field.validationRules[0].id,
          minValue: field.validationRules[0].minValue,
          maxValue: field.validationRules[0].maxValue,
          regexPattern: field.validationRules[0].regexPattern,
          errorMessage: field.validationRules[0].errorMessage,
        }
      : null,
  };
}

/** Group DB fields into sections; falls back to a virtual "General" section. */
export function groupVersionIntoSections(
  version: VersionWithRelations,
): FormSectionWithFields[] {
  const fields = [...version.fields].sort((a, b) => a.order - b.order);

  if (version.sections && version.sections.length > 0) {
    return [...version.sections]
      .sort((a, b) => a.order - b.order)
      .map((section) => ({
        id: section.id,
        title: section.title,
        order: section.order,
        columns: Math.min(4, Math.max(1, section.columns)) as 1 | 2 | 3 | 4,
        fields: fields
          .filter((f) => f.sectionId === section.id)
          .sort((a, b) => a.order - b.order)
          .map(mapFieldToInput),
      }));
  }

  if (fields.length === 0) {
    return [];
  }

  return [
    {
      id: "virtual-general",
      title: "General",
      order: 0,
      columns: 1,
      fields: fields.map(mapFieldToInput),
    },
  ];
}

export function flattenSectionFields(sections: FormSectionInput[]): FormFieldInput[] {
  return sections.flatMap((section) => section.fields);
}

export function getSectionGridClass(columns: 1 | 2 | 3 | 4): string {
  switch (columns) {
    case 1:
      return "grid-cols-1";
    case 2:
      return "grid-cols-1 md:grid-cols-2";
    case 3:
      return "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";
    case 4:
      return "grid-cols-1 md:grid-cols-2 xl:grid-cols-4";
    default:
      return "grid-cols-1";
  }
}

export function getFieldSpanClass(columnSpan: number, sectionColumns: number): string {
  const span = Math.min(columnSpan, sectionColumns);
  if (span >= sectionColumns || span >= 4) return "col-span-1 md:col-span-full";
  if (span === 3) return "col-span-1 md:col-span-2 lg:col-span-3";
  if (span === 2) return "col-span-1 md:col-span-2";
  return "col-span-1";
}
