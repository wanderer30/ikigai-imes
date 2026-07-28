import { FieldType } from "@prisma/client";
import { z } from "zod";
import { FORM_DEPARTMENTS } from "@/lib/constants/form-departments";

export const formDepartmentSchema = z.enum(FORM_DEPARTMENTS);

export const fieldOptionSchema = z.object({
  id: z.string().optional(),
  value: z.string().min(1, "Option value is required"),
  label: z.string().min(1, "Option label is required"),
  order: z.number().int().min(0).default(0),
});

export const fieldValidationSchema = z.object({
  id: z.string().optional(),
  minValue: z.number().optional().nullable(),
  maxValue: z.number().optional().nullable(),
  regexPattern: z.string().max(500).optional().nullable(),
  errorMessage: z.string().max(500).optional().nullable(),
});

export const formFieldSchema = z.object({
  id: z.string().optional(),
  label: z.string().min(1, "Label is required").max(200),
  fieldType: z.nativeEnum(FieldType),
  order: z.number().int().min(0),
  isRequired: z.boolean().default(false),
  columnSpan: z.number().int().min(1).max(4).default(1),
  options: z.array(fieldOptionSchema).default([]),
  validation: fieldValidationSchema.optional().nullable(),
});

export const formSectionSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1, "Section title is required").max(200),
  order: z.number().int().min(0),
  columns: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).default(1),
  fields: z.array(formFieldSchema).min(1, "Each section must have at least one field"),
});

export const createFormSchema = z.object({
  name: z.string().min(1, "Form name is required").max(200),
  description: z.string().max(1000).optional().nullable(),
  department: formDepartmentSchema.optional(),
});

export const updateFormSchema = createFormSchema.extend({
  sections: z.array(formSectionSchema).min(1, "At least one section is required"),
});

export type FormFieldInput = z.infer<typeof formFieldSchema>;
export type FormSectionInput = z.infer<typeof formSectionSchema>;
export type CreateFormInput = z.infer<typeof createFormSchema>;
export type UpdateFormInput = z.infer<typeof updateFormSchema>;
