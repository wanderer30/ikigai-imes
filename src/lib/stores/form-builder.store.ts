import { FieldType } from "@prisma/client";
import { create } from "zustand";
import type { FormFieldInput } from "@/lib/validation/form.schema";

export type BuilderField = FormFieldInput & { clientId: string };

type FormBuilderState = {
  name: string;
  description: string;
  fields: BuilderField[];
  setName: (name: string) => void;
  setDescription: (description: string) => void;
  setFields: (fields: BuilderField[]) => void;
  addField: () => void;
  updateField: (clientId: string, updates: Partial<BuilderField>) => void;
  removeField: (clientId: string) => void;
  moveField: (clientId: string, direction: "up" | "down") => void;
  loadFromForm: (data: {
    name: string;
    description: string | null;
    fields: FormFieldInput[];
  }) => void;
  reset: () => void;
  toPayload: () => {
    name: string;
    description: string | null;
    fields: FormFieldInput[];
  };
};

let fieldCounter = 0;

function createEmptyField(order: number): BuilderField {
  fieldCounter += 1;
  return {
    clientId: `field-${fieldCounter}`,
    label: "",
    fieldType: FieldType.TEXT,
    order,
    isRequired: false,
    options: [],
    validation: null,
  };
}

function reindexFields(fields: BuilderField[]): BuilderField[] {
  return fields.map((f, idx) => ({ ...f, order: idx }));
}

export const useFormBuilderStore = create<FormBuilderState>((set, get) => ({
  name: "",
  description: "",
  fields: [createEmptyField(0)],

  setName: (name) => set({ name }),
  setDescription: (description) => set({ description }),

  setFields: (fields) => set({ fields: reindexFields(fields) }),

  addField: () =>
    set((state) => ({
      fields: reindexFields([
        ...state.fields,
        createEmptyField(state.fields.length),
      ]),
    })),

  updateField: (clientId, updates) =>
    set((state) => ({
      fields: state.fields.map((f) =>
        f.clientId === clientId ? { ...f, ...updates } : f,
      ),
    })),

  removeField: (clientId) =>
    set((state) => {
      const filtered = state.fields.filter((f) => f.clientId !== clientId);
      return {
        fields:
          filtered.length > 0 ? reindexFields(filtered) : [createEmptyField(0)],
      };
    }),

  moveField: (clientId, direction) =>
    set((state) => {
      const idx = state.fields.findIndex((f) => f.clientId === clientId);
      if (idx === -1) return state;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= state.fields.length) return state;

      const next = [...state.fields];
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      return { fields: reindexFields(next) };
    }),

  loadFromForm: (data) => {
    fieldCounter = 0;
    const fields: BuilderField[] =
      data.fields.length > 0
        ? data.fields.map((f) => {
            fieldCounter += 1;
            return {
              ...f,
              clientId: f.id ?? `field-${fieldCounter}`,
              options: f.options ?? [],
              validation: f.validation ?? null,
            };
          })
        : [createEmptyField(0)];

    set({
      name: data.name,
      description: data.description ?? "",
      fields,
    });
  },

  reset: () => {
    fieldCounter = 0;
    set({
      name: "",
      description: "",
      fields: [createEmptyField(0)],
    });
  },

  toPayload: () => {
    const state = get();
    return {
      name: state.name,
      description: state.description || null,
      fields: state.fields.map((field) => {
        const { clientId, ...rest } = field;
        void clientId;
        return rest;
      }),
    };
  },
}));
