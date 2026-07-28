import { FieldType } from "@prisma/client";
import { create } from "zustand";
import type { FormDepartment } from "@/lib/constants/form-departments";
import { normalizeFormDepartment } from "@/lib/constants/form-departments";
import type { FormFieldInput, FormSectionInput } from "@/lib/validation/form.schema";

export type BuilderField = FormFieldInput & { clientId: string };

export type BuilderSection = {
  clientId: string;
  title: string;
  order: number;
  columns: 1 | 2 | 3 | 4;
  fields: BuilderField[];
};

type FormBuilderState = {
  name: string;
  description: string;
  department: FormDepartment;
  sections: BuilderSection[];
  setName: (name: string) => void;
  setDescription: (description: string) => void;
  setDepartment: (department: FormDepartment) => void;
  setSections: (sections: BuilderSection[]) => void;
  addSection: () => void;
  removeSection: (sectionId: string) => void;
  updateSectionTitle: (sectionId: string, title: string) => void;
  updateSectionColumns: (sectionId: string, columns: 1 | 2 | 3 | 4) => void;
  moveSectionUp: (sectionId: string) => void;
  moveSectionDown: (sectionId: string) => void;
  addField: (sectionId: string, fieldType?: FieldType, label?: string) => void;
  removeField: (sectionId: string, fieldId: string) => void;
  updateField: (sectionId: string, fieldId: string, updates: Partial<BuilderField>) => void;
  moveFieldUp: (sectionId: string, fieldId: string) => void;
  moveFieldDown: (sectionId: string, fieldId: string) => void;
  moveFieldToSection: (fieldId: string, fromSectionId: string, toSectionId: string) => void;
  loadFromForm: (data: {
    name: string;
    description: string | null;
    department?: string | null;
    sections: FormSectionInput[];
  }) => void;
  reset: () => void;
  toPayload: () => {
    name: string;
    description: string | null;
    department: FormDepartment;
    sections: FormSectionInput[];
  };
};

function isClientGeneratedId(id: string, prefix: string) {
  return new RegExp(`^${prefix}-\\d+$`).test(id);
}

let sectionCounter = 0;
let fieldCounter = 0;

function createEmptyField(order: number): BuilderField {
  fieldCounter += 1;
  return {
    clientId: `field-${fieldCounter}`,
    label: "",
    fieldType: FieldType.TEXT,
    order,
    isRequired: false,
    columnSpan: 1,
    options: [],
    validation: null,
  };
}

function createDefaultSection(order: number): BuilderSection {
  sectionCounter += 1;
  return {
    clientId: `section-${sectionCounter}`,
    title: order === 0 ? "Fields" : `Section ${order + 1}`,
    order,
    columns: 1,
    fields: [createEmptyField(0)],
  };
}

function reindexSections(sections: BuilderSection[]): BuilderSection[] {
  return sections.map((section, sectionIdx) => ({
    ...section,
    order: sectionIdx,
    fields: section.fields.map((field, fieldIdx) => ({
      ...field,
      order: fieldIdx,
    })),
  }));
}

function findSection(sections: BuilderSection[], sectionId: string) {
  return sections.find((s) => s.clientId === sectionId);
}

export const useFormBuilderStore = create<FormBuilderState>((set, get) => ({
  name: "",
  description: "",
  department: "General",
  sections: [createDefaultSection(0)],

  setName: (name) => set({ name }),
  setDescription: (description) => set({ description }),
  setDepartment: (department) => set({ department }),

  setSections: (sections) => set({ sections: reindexSections(sections) }),

  addSection: () =>
    set((state) => ({
      sections: reindexSections([
        ...state.sections,
        createDefaultSection(state.sections.length),
      ]),
    })),

  removeSection: (sectionId) =>
    set((state) => {
      if (state.sections.length <= 1) return state;
      const filtered = state.sections.filter((s) => s.clientId !== sectionId);
      return { sections: reindexSections(filtered) };
    }),

  updateSectionTitle: (sectionId, title) =>
    set((state) => ({
      sections: state.sections.map((s) =>
        s.clientId === sectionId ? { ...s, title } : s,
      ),
    })),

  updateSectionColumns: (sectionId, columns) =>
    set((state) => ({
      sections: state.sections.map((s) =>
        s.clientId === sectionId
          ? {
              ...s,
              columns,
              fields: s.fields.map((f) => ({
                ...f,
                columnSpan: Math.min(f.columnSpan, columns),
              })),
            }
          : s,
      ),
    })),

  moveSectionUp: (sectionId) =>
    set((state) => {
      const idx = state.sections.findIndex((s) => s.clientId === sectionId);
      if (idx <= 0) return state;
      const next = [...state.sections];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return { sections: reindexSections(next) };
    }),

  moveSectionDown: (sectionId) =>
    set((state) => {
      const idx = state.sections.findIndex((s) => s.clientId === sectionId);
      if (idx === -1 || idx >= state.sections.length - 1) return state;
      const next = [...state.sections];
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
      return { sections: reindexSections(next) };
    }),

  addField: (sectionId, fieldType = FieldType.TEXT, label = "") =>
    set((state) => ({
      sections: state.sections.map((s) => {
        if (s.clientId !== sectionId) return s;
        const newField = createEmptyField(s.fields.length);
        newField.fieldType = fieldType;
        if (label) newField.label = label;
        return { ...s, fields: [...s.fields, newField] };
      }),
    })),

  removeField: (sectionId, fieldId) =>
    set((state) => ({
      sections: state.sections.map((s) => {
        if (s.clientId !== sectionId) return s;
        const filtered = s.fields.filter((f) => f.clientId !== fieldId);
        return {
          ...s,
          fields:
            filtered.length > 0
              ? filtered.map((f, i) => ({ ...f, order: i }))
              : [createEmptyField(0)],
        };
      }),
    })),

  updateField: (sectionId, fieldId, updates) =>
    set((state) => ({
      sections: state.sections.map((s) =>
        s.clientId === sectionId
          ? {
              ...s,
              fields: s.fields.map((f) =>
                f.clientId === fieldId ? { ...f, ...updates } : f,
              ),
            }
          : s,
      ),
    })),

  moveFieldUp: (sectionId, fieldId) =>
    set((state) => ({
      sections: state.sections.map((s) => {
        if (s.clientId !== sectionId) return s;
        const idx = s.fields.findIndex((f) => f.clientId === fieldId);
        if (idx <= 0) return s;
        const fields = [...s.fields];
        [fields[idx - 1], fields[idx]] = [fields[idx], fields[idx - 1]];
        return { ...s, fields: fields.map((f, i) => ({ ...f, order: i })) };
      }),
    })),

  moveFieldDown: (sectionId, fieldId) =>
    set((state) => ({
      sections: state.sections.map((s) => {
        if (s.clientId !== sectionId) return s;
        const idx = s.fields.findIndex((f) => f.clientId === fieldId);
        if (idx === -1 || idx >= s.fields.length - 1) return s;
        const fields = [...s.fields];
        [fields[idx], fields[idx + 1]] = [fields[idx + 1], fields[idx]];
        return { ...s, fields: fields.map((f, i) => ({ ...f, order: i })) };
      }),
    })),

  moveFieldToSection: (fieldId, fromSectionId, toSectionId) => {
    if (fromSectionId === toSectionId) return;
    set((state) => {
      const fromSection = findSection(state.sections, fromSectionId);
      const field = fromSection?.fields.find((f) => f.clientId === fieldId);
      if (!field) return state;

      return {
        sections: reindexSections(
          state.sections.map((s) => {
            if (s.clientId === fromSectionId) {
              const filtered = s.fields.filter((f) => f.clientId !== fieldId);
              return {
                ...s,
                fields:
                  filtered.length > 0
                    ? filtered.map((f, i) => ({ ...f, order: i }))
                    : [createEmptyField(0)],
              };
            }
            if (s.clientId === toSectionId) {
              return {
                ...s,
                fields: [...s.fields, { ...field, order: s.fields.length }],
              };
            }
            return s;
          }),
        ),
      };
    });
  },

  loadFromForm: (data) => {
    sectionCounter = 0;
    fieldCounter = 0;

    const sections: BuilderSection[] =
      data.sections.length > 0
        ? data.sections.map((section) => {
            sectionCounter += 1;
            return {
              clientId: section.id ?? `section-${sectionCounter}`,
              title: section.title,
              order: section.order,
              columns: section.columns,
              fields:
                section.fields.length > 0
                  ? section.fields.map((f) => {
                      fieldCounter += 1;
                      return {
                        ...f,
                        clientId: f.id ?? `field-${fieldCounter}`,
                        columnSpan: f.columnSpan ?? 1,
                        options: f.options ?? [],
                        validation: f.validation ?? null,
                      };
                    })
                  : [createEmptyField(0)],
            };
          })
        : [createDefaultSection(0)];

    set({
      name: data.name,
      description: data.description ?? "",
      department: normalizeFormDepartment(data.department),
      sections: reindexSections(sections),
    });
  },

  reset: () => {
    sectionCounter = 0;
    fieldCounter = 0;
    set({
      name: "",
      description: "",
      department: "General",
      sections: [createDefaultSection(0)],
    });
  },

  toPayload: () => {
    const state = get();
    return {
      name: state.name,
      description: state.description || null,
      department: state.department,
      sections: reindexSections(state.sections).map((section) => ({
        id: isClientGeneratedId(section.clientId, "section") ? undefined : section.clientId,
        title: section.title,
        order: section.order,
        columns: section.columns,
        fields: section.fields.map((field) => {
          const { clientId, ...rest } = field;
          void clientId;
          return {
            ...rest,
            id: isClientGeneratedId(field.clientId, "field") ? undefined : field.id,
          };
        }),
      })),
    };
  },
}));
